# Standalone Enterprise Data Recovery & Scanning Engine

A local-first, read-only enterprise data discovery, extraction, and profiling engine built for Windows workstations and designed for future integration with the iWerk Enterprise AI Integration Platform.

## Current Status: Phase 1 — Project Foundation & Local Folder Discovery
Implemented capabilities:
- Local folder source registration and read-only path validation
- Iterative, fault-tolerant recursive folder discovery (`os.scandir`)
- File type classification (extension + lightweight magic-byte verification)
- Local SQLite persistence (WAL mode) managed via Alembic migrations
- Versioned REST API (`/api/v1`) with OpenAPI documentation (`/docs`)
- Minimal light-mode React + TypeScript enterprise inventory dashboard
- Automated unit and integration test suite (`pytest`)

## Quick Start (Windows PowerShell)

### 1. Backend
```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
alembic upgrade head
uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload