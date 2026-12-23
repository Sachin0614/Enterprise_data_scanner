from fastapi import APIRouter

from app.api.v1 import assets, health, recovery, scans, sources

api_v1_router = APIRouter()
api_v1_router.include_router(health.router)
api_v1_router.include_router(sources.router)
api_v1_router.include_router(scans.router)
api_v1_router.include_router(assets.router)
api_v1_router.include_router(recovery.router)