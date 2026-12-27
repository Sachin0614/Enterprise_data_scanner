import csv
from datetime import datetime, timezone
import html
import io
from typing import Any

from sqlalchemy.orm import Session

from app.repositories.recovery_audit_repo import RecoveryAuditRepository
from app.services.compliance_service import ComplianceService


class ReportExportService:
    def __init__(self, db: Session) -> None:
        self.db = db
        self.compliance = ComplianceService(db)
        self.audit_repo = RecoveryAuditRepository(db)

    def build_report_payload(self, *, source_id: str | None = None) -> dict[str, Any]:
        dashboard = self.compliance.get_risk_dashboard(source_id=source_id)
        findings_page = self.compliance.list_findings(
            source_id=source_id,
            page=1,
            page_size=500,
        )
        audit_logs, audit_total = self.audit_repo.list_logs(
            source_id=source_id,
            page=1,
            page_size=200,
        )
        return {
            "generated_at": datetime.now(timezone.utc).isoformat(),
            "scope_source_id": source_id or "all",
            "executive_risk": dashboard.model_dump(mode="json"),
            "findings_total": findings_page.total,
            "findings": [item.model_dump(mode="json") for item in findings_page.items],
            "audit_logs_total": audit_total,
            "audit_logs": [
                {
                    "id": log.id,
                    "source_id": log.source_id,
                    "asset_id": log.asset_id,
                    "action_type": log.action_type,
                    "dry_run": log.dry_run,
                    "status": log.status,
                    "hash_verified": log.hash_verified,
                    "expected_sha256": log.expected_sha256,
                    "actual_sha256": log.actual_sha256,
                    "bytes_transferred": log.bytes_transferred,
                    "target_path": log.target_path,
                    "message": log.message,
                    "executed_at": log.executed_at.isoformat(),
                }
                for log in audit_logs
            ],
        }

    def export_csv(
        self,
        *,
        source_id: str | None = None,
        section: str = "findings",
    ) -> str:
        payload = self.build_report_payload(source_id=source_id)
        buf = io.StringIO()
        writer = csv.writer(buf)

        if section == "audit":
            writer.writerow(
                [
                    "executed_at",
                    "mode",
                    "action_type",
                    "status",
                    "hash_verified",
                    "bytes_transferred",
                    "target_path",
                    "expected_sha256",
                    "actual_sha256",
                    "message",
                ]
            )
            for row in payload["audit_logs"]:
                writer.writerow(
                    [
                        row["executed_at"],
                        "DRY" if row["dry_run"] else "LIVE",
                        row["action_type"],
                        row["status"],
                        row["hash_verified"],
                        row["bytes_transferred"],
                        row["target_path"],
                        row["expected_sha256"] or "",
                        row["actual_sha256"] or "",
                        row["message"] or "",
                    ]
                )
        else:
            writer.writerow(
                [
                    "detected_at",
                    "source_name",
                    "asset_name",
                    "relative_path",
                    "finding_type",
                    "severity",
                    "detector_name",
                    "match_count",
                    "status",
                    "masked_snippet",
                ]
            )
            for f in payload["findings"]:
                writer.writerow(
                    [
                        f["detected_at"],
                        f["source_name"],
                        f["asset_name"],
                        f["relative_path"],
                        f["finding_type"],
                        f["severity"],
                        f["detector_name"],
                        f["match_count"],
                        f["status"],
                        f["masked_snippet"],
                    ]
                )

        return buf.getvalue()

    def export_html(self, *, source_id: str | None = None) -> str:
        data = self.build_report_payload(source_id=source_id)
        risk = data["executive_risk"]
        esc = html.escape

        source_rows = "".join(
            f"<tr><td>{esc(s['source_name'])}</td><td>{s['total_assets']}</td>"
            f"<td>{s['extracted_assets']}</td><td>{s['open_findings']}</td>"
            f"<td><strong>{s['risk_score']}</strong> ({esc(s['risk_tier'].upper())})</td></tr>"
            for s in risk["sources"]
        ) or "<tr><td colspan='5'>No sources registered.</td></tr>"

        finding_rows = "".join(
            f"<tr><td>{esc(f['source_name'])}</td><td>{esc(f['asset_name'])}</td>"
            f"<td>{esc(f['finding_type'])}</td><td><strong>{esc(f['severity'].upper())}</strong></td>"
            f"<td>{f['match_count']}</td><td>{esc(f['status'])}</td>"
            f"<td><code>{esc(f['masked_snippet'])}</code></td></tr>"
            for f in data["findings"][:150]
        ) or "<tr><td colspan='7'>No sensitive findings recorded.</td></tr>"

        audit_rows = "".join(
            f"<tr><td>{esc(a['executed_at'])}</td><td>{'DRY' if a['dry_run'] else 'LIVE'}</td>"
            f"<td>{esc(a['action_type'].upper())}</td><td>{esc(a['status'])}</td>"
            f"<td>{'SHA-256 OK' if a['hash_verified'] else ('FAILED' if a['hash_verified'] is False else '—')}</td>"
            f"<td><code>{esc(a['target_path'])}</code></td></tr>"
            for a in data["audit_logs"][:100]
        ) or "<tr><td colspan='6'>No recovery audit logs recorded.</td></tr>"

        return f"""<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Enterprise Compliance & Recovery Audit Report</title>
  <style>
    body {{ font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; color: #0f172a; margin: 32px; }}
    h1, h2 {{ margin-bottom: 8px; }}
    .meta {{ color: #475569; font-size: 13px; margin-bottom: 24px; }}
    .kpis {{ display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin-bottom: 24px; }}
    .kpi {{ border: 1px solid #cbd5e1; border-radius: 8px; padding: 14px; background: #f8fafc; }}
    .kpi .label {{ font-size: 12px; color: #475569; text-transform: uppercase; }}
    .kpi .val {{ font-size: 24px; font-weight: 700; margin-top: 4px; }}
    table {{ width: 100%; border-collapse: collapse; margin: 12px 0 28px; font-size: 12px; }}
    th, td {{ border: 1px solid #cbd5e1; padding: 8px; text-align: left; vertical-align: top; }}
    th {{ background: #f1f5f9; }}
    code {{ font-family: Consolas, monospace; font-size: 11px; word-break: break-all; }}
    @media print {{ body {{ margin: 12px; }} }}
  </style>
</head>
<body>
  <h1>Enterprise Data Compliance & Recovery Audit Report</h1>
  <div class="meta">Generated (UTC): {esc(data['generated_at'])} &middot; Scope: {esc(data['scope_source_id'])}</div>

  <div class="kpis">
    <div class="kpi"><div class="label">Overall Risk Score</div><div class="val">{risk['overall_risk_score']} / 100 ({esc(risk['overall_risk_tier'].upper())})</div></div>
    <div class="kpi"><div class="label">Assets Indexed / Extracted</div><div class="val">{risk['total_assets']} / {risk['extracted_assets']}</div></div>
    <div class="kpi"><div class="label">Open Sensitive Findings</div><div class="val">{risk['total_open_findings']}</div></div>
    <div class="kpi"><div class="label">Critical / High Findings</div><div class="val">{risk['severity_counts'].get('critical', 0)} / {risk['severity_counts'].get('high', 0)}</div></div>
  </div>

  <h2>Source Risk Breakdown</h2>
  <table>
    <thead><tr><th>Source</th><th>Assets</th><th>Extracted</th><th>Open Findings</th><th>Risk Score</th></tr></thead>
    <tbody>{source_rows}</tbody>
  </table>

  <h2>Sensitive Data Findings (Masked Evidence)</h2>
  <table>
    <thead><tr><th>Source</th><th>Asset</th><th>Type</th><th>Severity</th><th>Matches</th><th>Status</th><th>Masked Snippet</th></tr></thead>
    <tbody>{finding_rows}</tbody>
  </table>

  <h2>Recovery Execution & SHA-256 Audit Proof</h2>
  <table>
    <thead><tr><th>Executed At</th><th>Mode</th><th>Action</th><th>Status</th><th>Integrity</th><th>Target Path</th></tr></thead>
    <tbody>{audit_rows}</tbody>
  </table>
</body>
</html>"""