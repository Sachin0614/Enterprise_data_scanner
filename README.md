# Enterprise Data Scanner

An enterprise file discovery, full-text search, PII/secrets compliance, verified recovery, and network-share integration platform built with **FastAPI**, **SQLAlchemy**, **SQLite (WAL + FTS5)**, and **React + TypeScript + Tailwind CSS**.

## Core Capabilities

| Module | Capabilities |
| --- | --- |
| **Discovery & Triage** | Local folder and SMB/UNC network share registration, ignore/depth/size rules, recursive discovery, metadata indexing, SHA-256 duplicate grouping, and asset triage flags (`healthy`, `flagged`, `corrupted`, `quarantined`). |
| **Content Search** | Automated text and tabular extraction (`.pdf`, `.docx`, `.xlsx`, `.pptx`, `.csv`, plain text) backed by SQLite FTS5 full-text search with highlighted snippets. |
| **Compliance & Policy Engine** | Built-in PII & secrets detectors (Verhoeff-validated Aadhaar, Luhn-validated credit cards, PAN, email, phone, API keys/tokens) with masked evidence snippets & strict neighbor redaction, custom keyword/regex policy rules with auto-triage, and a `0–100` executive risk dashboard. |
| **Safe Recovery & Audit** | Recovery Queue manifest management, dry-run and live execution engine, post-transfer SHA-256 verification, immutable audit logs, and CSV / JSON / Printable HTML compliance report exports. |
| **Operations & Integrations** | Non-blocking background job queue, timeout-guarded SMB/UNC connectivity probing with persisted health telemetry, outbound SIEM/Slack/Teams webhooks with secret headers & automatic event dispatch, optional role-based API-key access control (`admin`, `analyst`, `auditor`), and OpenAPI schema export. |

## Architecture Overview

- **Backend (`backend/app`)**: FastAPI REST API with SQLAlchemy ORM, Alembic migrations, SQLite WAL + FTS5 engine, modular discovery/extraction/compliance/recovery/network-probe engines, and global RBAC middleware.
- **Frontend (`frontend/src`)**: React + TypeScript + Tailwind CSS single-page workspace with unified left-sidebar navigation, independent sidebar/workspace scrolling, global `X-API-Key` fetch interception, and live job status polling.

## Quick Start

### 1. Backend Setup
```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
alembic upgrade head
```

### 2. Frontend Build
```powershell
cd frontend
npm install
npm run build
```

### 3. Run Application
FastAPI serves the compiled React frontend at `http://127.0.0.1:8000` alongside Swagger docs at `/docs` and the OpenAPI schema at `/openapi.json`.
```powershell
cd backend
uvicorn app.main:app --reload
```

## Security & Environment Controls

```powershell
# Optional Role-Based API Key Enforcement (default: false)
$env:EDS_RBAC_ENABLED="true"
$env:EDS_ADMIN_API_KEY="your-admin-key"
$env:EDS_ANALYST_API_KEY="your-analyst-key"
$env:EDS_AUDITOR_API_KEY="your-auditor-key"

# Block private/loopback/link-local webhook targets in production (default: true for local dev)
$env:EDS_ALLOW_PRIVATE_WEBHOOKS="false"
```

### Role Permissions (when `EDS_RBAC_ENABLED=true`)
- **Admin**: Full access across discovery, policy management, background jobs, live recovery execution, webhooks, and reports.
- **Analyst**: Discovery scans, content search, compliance scans, policy rules, and reports (blocked from destructive deletes and live recovery execution).
- **Auditor**: Read-only access across inventory, compliance findings, audit logs, system readiness, and report exports.

## Verification Suite

```powershell
cd backend
pytest -q
```