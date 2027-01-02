# VPS Deployment Guide — Enterprise AI Integration & Intelligence Platform

## Target Environment
- **Host / OS:** `87.232.72.30` (Ubuntu 24.04.3, 5 vCPU, 5.9 GB RAM)
- **Deploy Path:** `/opt/data-analysis`
- **Service User:** `data-analysis-deploy`
- **Backend Port:** `127.0.0.1:8001` (`uvicorn`, `--workers 1`)
- **Primary Domain:** `https://ai-data-intelligence.iwerkinfosolutions.com`
- **Query Workbench Proxy Domain:** `https://workbench.iwerkinfosolutions.com` (upstream: `https://chat-excel.onrender.com`)

## Files in `deploy/`
- `data-analysis.service` — `systemd` unit running FastAPI on `127.0.0.1:8001` (`--workers 1`)
- `nginx-data-analysis.conf` — Serves Portal (`/`), Data Discovery SPA (`/discovery/`), and proxies `/api/` to `127.0.0.1:8001`
- `nginx-workbench.conf` — Reverse proxy for `workbench.iwerkinfosolutions.com` with framing-header rewrite and WebSocket support
- `production.env.example` — Production environment template (SQLite path, CORS, RBAC, webhook guard)

## Route Layout
| Public URL | Served By | Target |
| :--- | :--- | :--- |
| `/` | Nginx static | `/opt/data-analysis/portal/` |
| `/discovery/` | Nginx static SPA | `/opt/data-analysis/frontend/dist/` |
| `/api/` | Nginx reverse proxy | `http://127.0.0.1:8001` |
| `workbench.iwerkinfosolutions.com/` | Nginx reverse proxy | `https://chat-excel.onrender.com` |

## 1. DNS & Firewall Prerequisites
Before issuing TLS certificates with Certbot:
- Add BigRock `A` records pointing both domains to `87.232.72.30`:
  - `ai-data-intelligence` (`ai-data-intelligence.iwerkinfosolutions.com`)
  - `workbench` (`workbench.iwerkinfosolutions.com`)
- Ensure TCP ports `80` and `443` are publicly open on the VPS firewall/security group.

## 2. Application Setup & Frontend Production Build
Ensure the repository is cloned/pulled at `/opt/data-analysis`, create the SQLite data directory, and set ownership to `data-analysis-deploy`:

```bash
sudo mkdir -p /opt/data-analysis/data
sudo chown -R data-analysis-deploy:data-analysis-deploy /opt/data-analysis

# Backend virtual environment
sudo -u data-analysis-deploy bash -c "
  cd /opt/data-analysis/backend &&
  python3 -m venv .venv &&
  .venv/bin/pip install --upgrade pip &&
  .venv/bin/pip install -r requirements.txt
"

# Frontend production build with /discovery/ sub-path
sudo -u data-analysis-deploy bash -c "
  cd /opt/data-analysis/frontend &&
  npm ci &&
  VITE_BASE_PATH=/discovery/ npm run build
"