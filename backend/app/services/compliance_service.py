from collections import defaultdict
from pathlib import Path
import re

from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.db.base import utcnow
from app.db.models import Asset, DataSource, RecoveryManifestItem
from app.engine.pii_scanner import scan_text_for_sensitive_data
from app.repositories.compliance_repo import ComplianceRepository
from app.schemas.compliance import (
    AssetRiskSummary,
    ExecutiveRiskDashboardResponse,
    PiiScanRequest,
    PiiScanResponse,
    PolicyRuleCreate,
    PolicyRuleResponse,
    PolicyRuleUpdate,
    QueueQuarantineRequest,
    QueueQuarantineResponse,
    SensitiveFindingPageResponse,
    SensitiveFindingResponse,
    SourceRiskSummary,
)
from app.services.extraction_service import ExtractionService


SEVERITY_WEIGHTS = {
    "critical": 35,
    "high": 20,
    "medium": 10,
    "low": 4,
}


def _risk_tier(score: int) -> str:
    if score <= 0:
        return "none"
    if score < 25:
        return "low"
    if score < 55:
        return "medium"
    if score < 80:
        return "high"
    return "critical"


class ComplianceService:
    def __init__(self, db: Session) -> None:
        self.db = db
        self.repo = ComplianceRepository(db)

    # --- Policy Rules ---

    def list_rules(self, *, active_only: bool = False) -> list[PolicyRuleResponse]:
        rules = self.repo.list_rules(active_only=active_only)
        return [PolicyRuleResponse.model_validate(r) for r in rules]

    def create_rule(self, payload: PolicyRuleCreate) -> PolicyRuleResponse:
        if self.repo.get_rule_by_name(payload.name) is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Policy rule '{payload.name}' already exists.",
            )
        if payload.rule_type == "regex":
            try:
                re.compile(payload.pattern)
            except re.error as exc:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=f"Invalid regex pattern: {exc}",
                ) from exc

        rule = self.repo.create_rule(
            name=payload.name.strip(),
            rule_type=payload.rule_type,
            pattern=payload.pattern,
            finding_type=payload.finding_type.strip(),
            severity=payload.severity,
            auto_triage_status=payload.auto_triage_status,
            is_active=payload.is_active,
            description=payload.description,
        )
        self.db.commit()
        self.db.refresh(rule)
        return PolicyRuleResponse.model_validate(rule)

    def update_rule(self, rule_id: str, payload: PolicyRuleUpdate) -> PolicyRuleResponse:
        rule = self.repo.get_rule(rule_id)
        if rule is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Policy rule '{rule_id}' not found.",
            )

        if payload.pattern is not None:
            if rule.rule_type == "regex":
                try:
                    re.compile(payload.pattern)
                except re.error as exc:
                    raise HTTPException(
                        status_code=status.HTTP_400_BAD_REQUEST,
                        detail=f"Invalid regex pattern: {exc}",
                    ) from exc
            rule.pattern = payload.pattern
        if payload.finding_type is not None:
            rule.finding_type = payload.finding_type.strip()
        if payload.severity is not None:
            rule.severity = payload.severity
        if payload.auto_triage_status is not None:
            rule.auto_triage_status = payload.auto_triage_status or None
        if payload.is_active is not None:
            rule.is_active = payload.is_active
        if payload.description is not None:
            rule.description = payload.description
        rule.updated_at = utcnow()

        self.db.commit()
        self.db.refresh(rule)
        return PolicyRuleResponse.model_validate(rule)

    def delete_rule(self, rule_id: str) -> None:
        rule = self.repo.get_rule(rule_id)
        if rule is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Policy rule '{rule_id}' not found.",
            )
        self.repo.delete_rule(rule)
        self.db.commit()

    # --- PII & Secrets Scan ---

    def scan_source(
        self,
        source_id: str,
        payload: PiiScanRequest | None = None,
    ) -> PiiScanResponse:
        req = payload or PiiScanRequest()
        source = self.db.get(DataSource, source_id)
        if source is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Source '{source_id}' not found.",
            )

        if req.auto_extract_missing:
            ExtractionService(self.db).extract_source(
                source_id,
                force_reextract=False,
                max_files=req.max_files,
            )

        active_rules = self.repo.list_rules(active_only=True)
        rules_by_id = {r.id: r for r in active_rules}
        pairs = self.repo.list_extracted_assets_for_source(
            source_id,
            max_files=req.max_files,
        )

        findings_created = 0
        severity_counts = {"critical": 0, "high": 0, "medium": 0, "low": 0}
        assets_flagged = 0

        for asset, extraction in pairs:
            detected = scan_text_for_sensitive_data(
                extraction.content_text or "",
                custom_rules=active_rules,
            )
            created_records = self.repo.replace_open_findings_for_asset(asset, detected)
            findings_created += len(created_records)

            highest_triage: str | None = None
            has_high_or_critical = False
            for rec in created_records:
                if rec.severity in severity_counts:
                    severity_counts[rec.severity] += 1
                if rec.severity in {"critical", "high"}:
                    has_high_or_critical = True
                if rec.rule_id and rec.rule_id in rules_by_id:
                    rule_triage = rules_by_id[rec.rule_id].auto_triage_status
                    if rule_triage:
                        highest_triage = rule_triage

            if req.auto_flag_high_risk and asset.triage_status != "quarantined":
                target_triage = highest_triage or (
                    "flagged" if has_high_or_critical else None
                )
                if target_triage and asset.triage_status != target_triage:
                    asset.triage_status = target_triage
                    asset.triage_reason = (
                        f"Compliance scan detected {len(created_records)} sensitive finding(s)."
                    )
                    asset.updated_at = utcnow()
                    assets_flagged += 1

        self.db.commit()
        return PiiScanResponse(
            source_id=source_id,
            assets_scanned=len(pairs),
            findings_created=findings_created,
            critical_count=severity_counts["critical"],
            high_count=severity_counts["high"],
            medium_count=severity_counts["medium"],
            low_count=severity_counts["low"],
            assets_flagged=assets_flagged,
        )

    def list_findings(
        self,
        *,
        source_id: str | None = None,
        asset_id: str | None = None,
        severity: str | None = None,
        finding_type: str | None = None,
        status_filter: str | None = None,
        page: int = 1,
        page_size: int = 50,
    ) -> SensitiveFindingPageResponse:
        rows, total = self.repo.list_findings(
            source_id=source_id,
            asset_id=asset_id,
            severity=severity,
            finding_type=finding_type,
            status=status_filter,
            page=page,
            page_size=page_size,
        )
        return SensitiveFindingPageResponse(
            items=[SensitiveFindingResponse(**row) for row in rows],
            total=total,
            page=page,
            page_size=page_size,
        )

    def update_finding_status(
        self, finding_id: str, new_status: str
    ) -> SensitiveFindingResponse:
        finding = self.repo.get_finding(finding_id)
        if finding is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Finding '{finding_id}' not found.",
            )
        finding.status = new_status
        finding.updated_at = utcnow()
        self.db.commit()

        row = self.repo.get_finding_with_context(finding_id)
        if row is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Finding '{finding_id}' not found after update.",
            )
        return SensitiveFindingResponse(**row)

    def queue_asset_quarantine(
        self,
        asset_id: str,
        payload: QueueQuarantineRequest,
    ) -> QueueQuarantineResponse:
        asset = self.db.get(Asset, asset_id)
        if asset is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Asset '{asset_id}' not found.",
            )

        safe_rel = Path(asset.relative_path.lstrip("/\\"))
        target_path = str(Path(payload.quarantine_root) / safe_rel)
        now = utcnow()
        item = RecoveryManifestItem(
            source_id=asset.source_id,
            asset_id=asset.id,
            action_type="quarantine",
            target_path=target_path,
            status="planned",
            notes=payload.notes or "Queued from PII/Compliance Scanner",
            created_at=now,
            updated_at=now,
        )
        self.db.add(item)
        self.db.commit()
        self.db.refresh(item)
        return QueueQuarantineResponse(
            manifest_item_id=item.id,
            asset_id=asset.id,
            target_path=item.target_path,
            status=item.status,
        )

    # --- Executive Risk Dashboard ---

    def get_risk_dashboard(
        self, *, source_id: str | None = None
    ) -> ExecutiveRiskDashboardResponse:
        data = self.repo.fetch_risk_dataset(source_id=source_id)
        sources = data["sources"]
        assets = data["assets"]
        extracted_rows = data["extracted_rows"]
        open_findings = data["open_findings"]

        source_name_by_id = {s.id: s.name for s in sources}
        assets_by_source: dict[str, list[Asset]] = defaultdict(list)
        for asset in assets:
            assets_by_source[asset.source_id].append(asset)

        extracted_by_source: dict[str, int] = defaultdict(int)
        for _aid, sid in extracted_rows:
            extracted_by_source[sid] += 1

        findings_by_asset: dict[str, list] = defaultdict(list)
        findings_by_source: dict[str, list] = defaultdict(list)
        severity_counts = {"critical": 0, "high": 0, "medium": 0, "low": 0}
        finding_type_counts: dict[str, int] = defaultdict(int)

        for f in open_findings:
            findings_by_asset[f.asset_id].append(f)
            findings_by_source[f.source_id].append(f)
            if f.severity in severity_counts:
                severity_counts[f.severity] += 1
            finding_type_counts[f.finding_type] += 1

        asset_summaries: list[AssetRiskSummary] = []
        asset_scores_by_source: dict[str, list[int]] = defaultdict(list)

        for asset in assets:
            af = findings_by_asset.get(asset.id, [])
            score = sum(SEVERITY_WEIGHTS.get(f.severity, 5) for f in af)
            if asset.triage_status in {"flagged", "corrupted"}:
                score += 10
            score = min(100, score)
            asset_scores_by_source[asset.source_id].append(score)

            if score > 0 or af:
                crit = sum(1 for f in af if f.severity == "critical")
                high = sum(1 for f in af if f.severity == "high")
                asset_summaries.append(
                    AssetRiskSummary(
                        asset_id=asset.id,
                        source_id=asset.source_id,
                        source_name=source_name_by_id.get(asset.source_id, "Unknown"),
                        name=asset.name,
                        relative_path=asset.relative_path,
                        triage_status=asset.triage_status,
                        risk_score=score,
                        risk_tier=_risk_tier(score),
                        open_findings=len(af),
                        critical_findings=crit,
                        high_findings=high,
                    )
                )

        asset_summaries.sort(
            key=lambda x: (-x.risk_score, -x.critical_findings, -x.open_findings, x.name)
        )

        source_summaries: list[SourceRiskSummary] = []
        for src in sources:
            sf = findings_by_source.get(src.id, [])
            scores = asset_scores_by_source.get(src.id, [])
            crit = sum(1 for f in sf if f.severity == "critical")
            high = sum(1 for f in sf if f.severity == "high")

            if not sf and not any(s > 0 for s in scores):
                src_score = 0
            else:
                max_asset = max(scores) if scores else 0
                avg_risky = (
                    sum(s for s in scores if s > 0) / max(1, sum(1 for s in scores if s > 0))
                )
                exposure_bonus = min(20, crit * 6 + high * 3)
                src_score = min(100, int(round(max_asset * 0.55 + avg_risky * 0.35 + exposure_bonus)))

            source_summaries.append(
                SourceRiskSummary(
                    source_id=src.id,
                    source_name=src.name,
                    total_assets=len(assets_by_source.get(src.id, [])),
                    extracted_assets=extracted_by_source.get(src.id, 0),
                    open_findings=len(sf),
                    critical_findings=crit,
                    high_findings=high,
                    risk_score=src_score,
                    risk_tier=_risk_tier(src_score),
                )
            )

        source_summaries.sort(key=lambda s: (-s.risk_score, -s.open_findings, s.source_name))

        non_zero_sources = [s.risk_score for s in source_summaries if s.risk_score > 0]
        if not non_zero_sources:
            overall_score = 0
        else:
            overall_score = min(
                100,
                int(round(max(non_zero_sources) * 0.65 + (sum(non_zero_sources) / len(non_zero_sources)) * 0.35)),
            )

        return ExecutiveRiskDashboardResponse(
            overall_risk_score=overall_score,
            overall_risk_tier=_risk_tier(overall_score),
            total_sources=len(sources),
            total_assets=len(assets),
            extracted_assets=len(extracted_rows),
            total_open_findings=len(open_findings),
            severity_counts=severity_counts,
            finding_type_counts=dict(sorted(finding_type_counts.items())),
            sources=source_summaries,
            top_risky_assets=asset_summaries[:15],
        )