from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict

PROJECT_ROOT = Path(__file__).resolve().parents[3]
DEFAULT_DB_PATH = PROJECT_ROOT / "data" / "scanner_metadata.db"


class Settings(BaseSettings):
    """Application settings loaded from defaults or SCANNER_* environment variables."""

    app_name: str = "Enterprise Data Recovery & Scanning Engine"
    app_version: str = "0.1.0"
    api_v1_prefix: str = "/api/v1"
    database_url: str = f"sqlite:///{DEFAULT_DB_PATH.as_posix()}"
    scan_batch_size: int = 200
    log_level: str = "INFO"
    cors_origins: list[str] = [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:8000",
        "http://127.0.0.1:8000",
    ]

    model_config = SettingsConfigDict(
        env_prefix="SCANNER_",
        env_file=".env",
        extra="ignore",
    )


settings = Settings()