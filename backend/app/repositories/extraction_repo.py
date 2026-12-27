from datetime import datetime
from typing import Any

from sqlalchemy import and_, or_, select, text
from sqlalchemy.orm import Session

from app.db.base import utcnow
from app.db.models import Asset, AssetExtraction


def _build_fts_query(raw_query: str) -> str:
    tokens = [tok.strip() for tok in raw_query.strip().split() if tok.strip()]
    if not tokens:
        return ""
    safe_tokens = ['"' + tok.replace('"', '""') + '"*' for tok in tokens]
    return " ".join(safe_tokens)


class ExtractionRepository:
    def __init__(self, db: Session) -> None:
        self.db = db

    def ensure_fts_table(self) -> None:
        self.db.execute(
            text(
                """
                CREATE VIRTUAL TABLE IF NOT EXISTS asset_fts USING fts5(
                    asset_id UNINDEXED,
                    source_id UNINDEXED,
                    name,
                    relative_path,
                    content_text,
                    tokenize='unicode61'
                )
                """
            )
        )
        self.db.execute(
            text(
                """
                CREATE TRIGGER IF NOT EXISTS trg_assets_delete_fts
                AFTER DELETE ON assets
                BEGIN
                    DELETE FROM asset_fts WHERE asset_id = OLD.id;
                END
                """
            )
        )

    def get_by_asset_id(self, asset_id: str) -> AssetExtraction | None:
        stmt = select(AssetExtraction).where(AssetExtraction.asset_id == asset_id)
        return self.db.execute(stmt).scalar_one_or_none()

    def list_extractable_assets(
        self,
        source_id: str,
        *,
        force_reextract: bool = False,
        max_files: int | None = None,
    ) -> list[Asset]:
        stmt = (
            select(Asset)
            .outerjoin(AssetExtraction, AssetExtraction.asset_id == Asset.id)
            .where(
                Asset.source_id == source_id,
                Asset.discovery_status == "discovered",
                Asset.is_supported.is_(True),
            )
        )
        if not force_reextract:
            stmt = stmt.where(
                or_(
                    AssetExtraction.id.is_(None),
                    AssetExtraction.status != "extracted",
                    AssetExtraction.extracted_fingerprint != Asset.fingerprint,
                )
            )
        stmt = stmt.order_by(Asset.name.asc())
        if max_files is not None:
            stmt = stmt.limit(max_files)
        return list(self.db.execute(stmt).scalars().all())

    def upsert_extraction(
        self,
        asset: Asset,
        *,
        status: str,
        extractor_name: str,
        content_text: str | None = None,
        content_preview: str | None = None,
        char_count: int = 0,
        word_count: int = 0,
        page_count: int | None = None,
        tabular_summary_json: dict[str, Any] | None = None,
        error_message: str | None = None,
    ) -> AssetExtraction:
        self.ensure_fts_table()
        now = utcnow()
        existing = self.get_by_asset_id(asset.id)
        if existing is None:
            record = AssetExtraction(
                asset_id=asset.id,
                source_id=asset.source_id,
                status=status,
                extractor_name=extractor_name,
                content_text=content_text,
                content_preview=content_preview,
                char_count=char_count,
                word_count=word_count,
                page_count=page_count,
                tabular_summary_json=tabular_summary_json,
                error_message=error_message,
                extracted_fingerprint=asset.fingerprint,
                extracted_at=now,
                updated_at=now,
            )
            self.db.add(record)
        else:
            existing.status = status
            existing.extractor_name = extractor_name
            existing.content_text = content_text
            existing.content_preview = content_preview
            existing.char_count = char_count
            existing.word_count = word_count
            existing.page_count = page_count
            existing.tabular_summary_json = tabular_summary_json
            existing.error_message = error_message
            existing.extracted_fingerprint = asset.fingerprint
            existing.extracted_at = now
            existing.updated_at = now
            record = existing

        self.db.flush()

        self.db.execute(
            text("DELETE FROM asset_fts WHERE asset_id = :asset_id"),
            {"asset_id": asset.id},
        )
        if status == "extracted" and (content_text or asset.name):
            self.db.execute(
                text(
                    """
                    INSERT INTO asset_fts (asset_id, source_id, name, relative_path, content_text)
                    VALUES (:asset_id, :source_id, :name, :relative_path, :content_text)
                    """
                ),
                {
                    "asset_id": asset.id,
                    "source_id": asset.source_id,
                    "name": asset.name,
                    "relative_path": asset.relative_path,
                    "content_text": content_text or "",
                },
            )
        return record

    def search_content(
        self,
        query: str,
        *,
        source_id: str | None = None,
        category: str | None = None,
        page: int = 1,
        page_size: int = 25,
    ) -> tuple[list[dict[str, Any]], int]:
        fts_query = _build_fts_query(query)
        if not fts_query:
            return [], 0

        self.ensure_fts_table()

        where_clauses = ["asset_fts MATCH :fts_query", "a.discovery_status = 'discovered'"]
        params: dict[str, Any] = {
            "fts_query": fts_query,
            "limit": page_size,
            "offset": (page - 1) * page_size,
        }
        if source_id:
            where_clauses.append("a.source_id = :source_id")
            params["source_id"] = source_id
        if category:
            where_clauses.append("a.category = :category")
            params["category"] = category

        where_sql = " AND ".join(where_clauses)

        count_sql = text(
            f"""
            SELECT COUNT(*)
            FROM asset_fts
            JOIN assets a ON a.id = asset_fts.asset_id
            WHERE {where_sql}
            """
        )
        total = int(self.db.execute(count_sql, params).scalar_one() or 0)
        if total == 0:
            return [], 0

        search_sql = text(
            f"""
            SELECT
                a.id AS asset_id,
                a.source_id AS source_id,
                ds.name AS source_name,
                a.name AS name,
                a.relative_path AS relative_path,
                a.canonical_path AS canonical_path,
                a.category AS category,
                a.extension AS extension,
                a.triage_status AS triage_status,
                snippet(asset_fts, -1, '[', ']', '...', 18) AS snippet,
                bm25(asset_fts) AS rank,
                COALESCE(ae.char_count, 0) AS char_count,
                COALESCE(ae.word_count, 0) AS word_count,
                ae.extracted_at AS extracted_at
            FROM asset_fts
            JOIN assets a ON a.id = asset_fts.asset_id
            JOIN data_sources ds ON ds.id = a.source_id
            LEFT JOIN asset_extractions ae ON ae.asset_id = a.id
            WHERE {where_sql}
            ORDER BY bm25(asset_fts) ASC, a.name ASC
            LIMIT :limit OFFSET :offset
            """
        )
        rows = self.db.execute(search_sql, params).mappings().all()
        hits: list[dict[str, Any]] = []
        for row in rows:
            extracted_at = row["extracted_at"]
            if isinstance(extracted_at, str):
                try:
                    extracted_at = datetime.fromisoformat(extracted_at)
                except ValueError:
                    extracted_at = None
            hits.append(
                {
                    "asset_id": row["asset_id"],
                    "source_id": row["source_id"],
                    "source_name": row["source_name"],
                    "name": row["name"],
                    "relative_path": row["relative_path"],
                    "canonical_path": row["canonical_path"],
                    "category": row["category"],
                    "extension": row["extension"],
                    "triage_status": row["triage_status"],
                    "snippet": row["snippet"] or "",
                    "rank": float(row["rank"]) if row["rank"] is not None else 0.0,
                    "char_count": int(row["char_count"] or 0),
                    "word_count": int(row["word_count"] or 0),
                    "extracted_at": extracted_at,
                }
            )
        return hits, total