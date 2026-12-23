# Enterprise Data Scanner

A local-first, read-only enterprise data discovery, extraction, and profiling engine built for Windows workstations. Designed for future integration with the iWerk Enterprise AI Integration Platform.

## Current Status: Phase 1 — Project Foundation & Local Folder Discovery

### Implemented Capabilities
- **Local folder source registration** with read-only path validation
- **Iterative, fault-tolerant recursive folder discovery** using `os.scandir`
- **File type classification** via extension + lightweight magic-byte verification
- **Local SQLite persistence** (WAL mode) managed via Alembic migrations
- **Versioned REST API** (`/api/v1`) with OpenAPI documentation (`/docs`, `/redoc`)
- **Minimal light-mode React + TypeScript enterprise inventory dashboard**
- **Automated unit and integration test suite** (`pytest`)

---

## Technology Stack

| Layer | Technology |
|-------|------------|
| **Backend** | Python 3.11+, FastAPI, SQLAlchemy 2.0, Alembic, Pydantic 2 |
| **Frontend** | React 18, TypeScript, Vite, Tailwind CSS, Lucide React |
| **Database** | SQLite (WAL mode) — local file at `data/scanner_metadata.db` |
| **Testing** | pytest, httpx (async test client) |
| **API Docs** | OpenAPI 3.0 (Swagger UI at `/docs`, ReDoc at `/redoc`) |

---

## Project Structure

```
enterprise-data-scanner/
├── backend/
│   ├── app/
│   │   ├── api/v1/           # REST API routes (sources, scans, assets, health)
│   │   ├── core/             # Config, logging, exceptions
│   │   ├── db/               # SQLAlchemy models, session, repositories
│   │   ├── engine/           # Discovery engine, connectors, classifier, registry
│   │   ├── schemas/          # Pydantic request/response models
│   │   ├── services/         # Business logic (source, scan, asset services)
│   │   └── main.py           # FastAPI app factory
│   ├── alembic/              # Database migrations
│   ├── tests/                # Unit & integration tests
│   ├── requirements.txt      # Python dependencies
│   ├── pyproject.toml        # Project metadata & pytest config
│   └── alembic.ini           # Alembic configuration
├── frontend/
│   ├── src/
│   │   ├── api/              # API client (axios-like wrapper)
│   │   ├── components/       # React components (Sidebar, Tables, Modals, Drawers)
│   │   ├── types/            # TypeScript interfaces
│   │   ├── utils/            # Formatting helpers
│   │   ├── App.tsx           # Root component
│   │   └── main.tsx          # Entry point
│   ├── index.html
│   ├── package.json          # Node dependencies & scripts
│   ├── tsconfig.json         # TypeScript config
│   ├── vite.config.ts        # Vite config (dev server + API proxy)
│   └── tailwind.config.js    # Tailwind CSS config
├── .gitignore
└── README.md
```

---

## Prerequisites

- **Windows 10/11** (PowerShell 5.1+)
- **Python 3.11+** (add to PATH)
- **Node.js 18+** and **npm** (for frontend)
- **Git** (optional, for version control)

---

## Backend Setup & Run

```powershell
# 1. Navigate to backend directory
cd backend

# 2. Create and activate virtual environment
python -m venv .venv
.\.venv\Scripts\Activate.ps1

# 3. Install dependencies
pip install -r requirements.txt

# 4. Run database migrations (creates data/scanner_metadata.db)
alembic upgrade head

# 5. Start the API server (with auto-reload)
uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

**Backend will be available at:**
- API: `http://127.0.0.1:8000`
- Swagger UI: `http://127.0.0.1:8000/docs`
- ReDoc: `http://127.0.0.1:8000/redoc`

---

## Frontend Setup & Run

```powershell
# 1. Navigate to frontend directory
cd frontend

# 2. Install dependencies
npm install

# 3. Start development server
npm run dev
```

**Frontend will be available at:**
- `http://127.0.0.1:5173`

The Vite dev server proxies `/api/*` requests to the backend at `http://127.0.0.1:8000`.

---

## Environment Variables

Backend settings are loaded from `SCANNER_*` environment variables or a `.env` file in the `backend/` directory (see `app/core/config.py`):

| Variable | Default | Description |
|----------|---------|-------------|
| `SCANNER_APP_NAME` | "Enterprise Data Recovery & Scanning Engine" | Application title |
| `SCANNER_APP_VERSION` | "0.1.0" | Application version |
| `SCANNER_API_V1_PREFIX` | "/api/v1" | API version prefix |
| `SCANNER_DATABASE_URL` | `sqlite:///data/scanner_metadata.db` | SQLite database URL |
| `SCANNER_SCAN_BATCH_SIZE` | 200 | Files per scan batch |
| `SCANNER_LOG_LEVEL` | "INFO" | Logging level (DEBUG, INFO, WARNING, ERROR) |
| `SCANNER_CORS_ORIGINS` | `["http://localhost:5173", "http://127.0.0.1:5173", ...]` | Allowed CORS origins |

Example `.env` file:
```env
SCANNER_LOG_LEVEL=DEBUG
SCANNER_DATABASE_URL=sqlite:///./data/custom.db
```

---

## API Documentation

Once the backend is running, interactive API docs are available at:
- **Swagger UI**: `http://127.0.0.1:8000/docs`
- **ReDoc**: `http://127.0.0.1:8000/redoc`

### API Endpoints (v1)

| Endpoint | Description |
|----------|-------------|
| `GET /api/v1/health` | Health check |
| `GET /api/v1/sources` | List registered sources |
| `POST /api/v1/sources` | Register a new local folder source |
| `GET /api/v1/sources/{id}` | Get source details |
| `DELETE /api/v1/sources/{id}` | Delete a source |
| `POST /api/v1/scans` | Start a new scan |
| `GET /api/v1/scans` | List scans |
| `GET /api/v1/scans/{id}` | Get scan details & progress |
| `GET /api/v1/assets` | List discovered assets (with filters) |
| `GET /api/v1/assets/{id}` | Get asset metadata |

---

## Testing

### Backend Tests
```powershell
cd backend
.\.venv\Scripts\Activate.ps1
pytest
```

- Unit tests: `backend/tests/unit/`
- Integration tests: `backend/tests/integration/`

### Frontend Build Check
```powershell
cd frontend
npm run build
```

---

## Local SQLite Storage

- Database file: `data/scanner_metadata.db` (created automatically on first `alembic upgrade head`)
- Uses **WAL mode** for better concurrency
- Stored in project root `data/` directory (gitignored)
- Schema managed via **Alembic migrations** (`backend/alembic/versions/`)
- To reset: delete `data/scanner_metadata.db*` files and re-run `alembic upgrade head`

---

## Important Notes

1. **Read-only by design** — The scanner never writes to or modifies source folders
2. **Windows paths** — Use native Windows paths (e.g., `C:\Users\Name\Documents`) when registering sources
3. **Single-user local tool** — No authentication/authorization in Phase 1
4. **Frontend proxy** — Vite dev server proxies `/api` to backend; ensure backend runs on port 8000
5. **Production build** — Run `npm run build` in frontend; output goes to `frontend/dist/` which the backend can serve automatically when present

---

## License

Internal project — not licensed for external distribution.