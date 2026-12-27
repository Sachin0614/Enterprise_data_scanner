from typing import Any

from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from app.db.base import utcnow
from app.db.models import (
    Asset,
    AssetExtraction,
    DataSource,
    PolicyRule,
    SensitiveFinding,
)
from app.engine.pii_scanner import DetectedFinding


class ComplianceRepository:
    def __init__(self, db: Session) -> None:
        self.db = db

    # --- Policy Rules ---

    def list_rules(self, *, active_only: bool = False) -> list[PolicyRule]:
        stmt = select(PolicyRule)
        if active_only:
            stmt = stmt.where(PolicyRule.is_active.is_(True))
        stmt = stmt.order_by(PolicyRule.created_at.desc())
        return list(self.db.execute(stmt).scalars().all())

    def get_rule(self, rule_id: str) -> PolicyRule | None:
        return self.db.get(PolicyRule, rule_id)

    def get_rule_by_name(self, name: str) -> PolicyRule | None:
        stmt = select(PolicyRule).where(PolicyRule.name == name)
        return self.db.execute(stmt).scalar_one_or_none()

    def create_rule(
        self,
        *,
        name: str,
        rule_type: str,
        pattern: str,
        finding_type: str,
        severity: str,
        auto_triage_status: str | None,
        is_active: bool,
        description: str | None,
    ) -> PolicyRule:
        now = utcnow()
        rule = PolicyRule(
            name=name,
            rule_type=rule_type,
            pattern=pattern,
            finding_type=finding_type,
            severity=severity,
            auto_triage_status=auto_triage_status,
            is_active=is_active,
            description=description,
            created_at=now,
            updated_at=now,
        )
        self.db.add(rule)
        self.db.flush()
        return rule

    def delete_rule(self, rule: PolicyRule) -> None:
        self.db.delete(rule)
        self.db.flush()

    # --- Sensitive Findings ---

    def list_extracted_assets_for_source(
        self,
        source_id: str,
        *,
        max_files: int | None = None,
    ) -> list[tuple[Asset, AssetExtraction]]:
        stmt = (
            select(Asset, AssetExtraction)
            .join(AssetExtraction, AssetExtraction.asset_id == Asset.id)
            .where(
                Asset.source_id == source_id,
                Asset.discovery_status == "discovered",
                AssetExtraction.status == "extracted",
                AssetExtraction.content_text.is_not(None),
            )
            .order_by(Asset.name.asc())
        )
        if max_files is not None:
            stmt = stmt.limit(max_files)
        return list(self.db.execute(stmt).all())

    def replace_open_findings_for_asset(
        self,
        asset: Asset,
        detected: list[DetectedFinding],
    ) -> list[SensitiveFinding]:
        # Preserve false_positive / acknowledged suppressions
        suppressed_stmt = select(
            SensitiveFinding.finding_type, SensitiveFinding.detector_name
        ).where(
            SensitiveFinding.asset_id == asset.id,
            SensitiveFinding.status.in_(["false_positive", "acknowledged"]),
        )
        suppressed_keys = set(self.db.execute(suppressed_stmt).all())

        # Remove stale open findings for this asset before inserting fresh scan results
        self.db.execute(
            delete(SensitiveFinding).where(
                SensitiveFinding.asset_id == asset.id,
                SensitiveFinding.status == "open",
            )
        )

        now = utcnow()
        created: list[SensitiveFinding] = []
        for item in detected:
            if (item.finding_type, item.detector_name) in suppressed_keys:
                continue
            record = SensitiveFinding(
                asset_id=asset.id,
                source_id=asset.source_id,
                rule_id=item.rule_id,
                finding_type=item.finding_type,
                severity=item.severity,
                detector_name=item.detector_name,
                match_count=item.match_count,
                masked_snippet=item.masked_snippet,
                status="open",
                detected_at=now,
                updated_at=now,
            )
            self.db.add(record)
            created.append(record)

        self.db.flush()
        return created

    def list_findings(
        self,
        *,
        source_id: str | None = None,
        asset_id: str | None = None,
        severity: str | None = None,
        finding_type: str | None = None,
        status: str | None = None,
        page: int = 1,
        page_size: int = 50,
    ) -> tuple[list[dict[str, Any]], int]:
        base = (
            select(SensitiveFinding, Asset, DataSource)
            .join(Asset, Asset.id == SensitiveFinding.asset_id)
            .join(DataSource, DataSource.id == SensitiveFinding.source_id)
        )
        count_stmt = select(func.count(SensitiveFinding.id))

        if source_id:
            base = base.where(SensitiveFinding.source_id == source_id)
            count_stmt = count_stmt.where(SensitiveFinding.source_id == source_id)
        if asset_id:
            base = base.where(SensitiveFinding.asset_id == asset_id)
            count_stmt = count_stmt.where(SensitiveFinding.asset_id == asset_id)
        if severity:
            base = base.where(SensitiveFinding.severity == severity)
            count_stmt = count_stmt.where(SensitiveFinding.severity == severity)
        if finding_type:
            base = base.where(SensitiveFinding.finding_type == finding_type)
            count_stmt = count_stmt.where(SensitiveFinding.finding_type == finding_type)
        if status:
            base = base.where(SensitiveFinding.status == status)
            count_stmt = count_stmt.where(SensitiveFinding.status == status)

        total = int(self.db.execute(count_stmt).scalar_one() or 0)
        rows = (
            self.db.execute(
                base.order_by(SensitiveFinding.detected_at.desc())
                .offset((page - 1) * page_size)
                .limit(page_size)
            ).all()
        )

        items: list[dict[str, Any]] = []
        for finding, asset, source in rows:
            items.append(
                {
                    "id": finding.id,
                    "asset_id": finding.asset_id,
                    "asset_name": asset.name,
                    "relative_path": asset.relative_path,
                    "canonical_path": asset.canonical_path,
                    "source_id": finding.source_id,
                    "source_name": source.name,
                    "rule_id": finding.rule_id,
                    "finding_type": finding.finding_type,
                    "severity": finding.severity,
                    "detector_name": finding.detector_name,
                    "match_count": finding.match_count,
                    "masked_snippet": finding.masked_snippet,
                    "status": finding.status,
                    "detected_at": finding.detected_at,
                    "updated_at": finding.updated_at,
                }
            )
        return items, total

    def get_finding_with_context(self, finding_id: str) -> dict[str, Any] | None:
        stmt = (
            select(SensitiveFinding, Asset, DataSource)
            .join(Asset, Asset.id == SensitiveFinding.asset_id)
            .join(DataSource, DataSource.id == SensitiveFinding.source_id)
            .where(SensitiveFinding.id == finding_id)
        )
        row = self.db.execute(stmt).first()
        if row is None:
            return None
        finding, asset, source = row
        return {
            "id": finding.id,
            "asset_id": finding.asset_id,
            "asset_name": asset.name,
            "relative_path": asset.relative_path,
            "canonical_path": asset.canonical_path,
            "source_id": finding.source_id,
            "source_name": source.name,
            "rule_id": finding.rule_id,
            "finding_type": finding.finding_type,
            "severity": finding.severity,
            "detector_name": finding.detector_name,
            "match_count": finding.match_count,
            "masked_snippet": finding.masked_snippet,
            "status": finding.status,
            "detected_at": finding.detected_at,
            "updated_at": finding.updated_at,
        }

    def get_finding(self, finding_id: str) -> SensitiveFinding | None:
        return self.db.get(SensitiveFinding, finding_id)

    # --- Risk Dashboard Data ---

    def fetch_risk_dataset(
        self,
        *,
        source_id: str | None = None,
    ) -> dict[str, Any]:
        src_stmt = select(DataSource).order_by(DataSource.name.asc())
        if source_id:
            src_stmt = src_stmt.where(DataSource.id == source_id)
        sources = list(self.db.execute(src_stmt).scalars().all())

        asset_stmt = select(Asset).where(Asset.discovery_status == "discovered")
        if source_id:
            asset_stmt = asset_stmt.where(Asset.source_id == source_id)
        assets = list(self.db.execute(asset_stmt).scalars().all())

        ext_stmt = select(AssetExtraction.asset_id, AssetExtraction.source_id).where(
            AssetExtraction.status == "extracted"
        )
        if source_id:
            ext_stmt = ext_stmt.where(AssetExtraction.source_id == source_id)
        extracted_rows = list(self.db.execute(ext_stmt).all())

        finding_stmt = select(SensitiveFinding).where(SensitiveFinding.status == "open")
        if source_id:
            finding_stmt = finding_stmt.where(SensitiveFinding.source_id == source_id)
        open_findings = list(self.db.execute(finding_stmt).scalars().all())

        return {
            "sources": sources,
            "assets": assets,
            "extracted_rows": extracted_rows,
            "open_findings": open_findings,
        }