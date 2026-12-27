from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.db.models import Asset, DataSource
from app.engine.extractors import extract_file_content
from app.repositories.extraction_repo import ExtractionRepository
from app.schemas.extraction import (
    AssetExtractionResponse,
    ContentSearchHitResponse,
    ExtractionRunResponse,
)


class ExtractionService:
    def __init__(self, db: Session) -> None:
        self.db = db
        self.repo = ExtractionRepository(db)

    def extract_source(
        self,
        source_id: str,
        *,
        force_reextract: bool = False,
        max_files: int | None = None,
    ) -> ExtractionRunResponse:
        source = self.db.get(DataSource, source_id)
        if source is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Source '{source_id}' not found.",
            )

        assets = self.repo.list_extractable_assets(
            source_id,
            force_reextract=force_reextract,
            max_files=max_files,
        )

        extracted_count = 0
        skipped_count = 0
        failed_count = 0

        for idx, asset in enumerate(assets, start=1):
            result = extract_file_content(asset.canonical_path, asset.extension)
            self.repo.upsert_extraction(
                asset,
                status=result.status,
                extractor_name=result.extractor_name,
                content_text=result.content_text,
                content_preview=result.content_preview,
                char_count=result.char_count,
                word_count=result.word_count,
                page_count=result.page_count,
                tabular_summary_json=result.tabular_summary_json,
                error_message=result.error_message,
            )
            if result.status == "extracted":
                extracted_count += 1
            elif result.status == "skipped":
                skipped_count += 1
            else:
                failed_count += 1

            if idx % 50 == 0:
                self.db.commit()

        self.db.commit()
        return ExtractionRunResponse(
            source_id=source_id,
            processed_count=len(assets),
            extracted_count=extracted_count,
            skipped_count=skipped_count,
            failed_count=failed_count,
        )

    def extract_asset(self, asset_id: str) -> AssetExtractionResponse:
        asset = self.db.get(Asset, asset_id)
        if asset is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Asset '{asset_id}' not found.",
            )

        result = extract_file_content(asset.canonical_path, asset.extension)
        record = self.repo.upsert_extraction(
            asset,
            status=result.status,
            extractor_name=result.extractor_name,
            content_text=result.content_text,
            content_preview=result.content_preview,
            char_count=result.char_count,
            word_count=result.word_count,
            page_count=result.page_count,
            tabular_summary_json=result.tabular_summary_json,
            error_message=result.error_message,
        )
        self.db.commit()
        self.db.refresh(record)
        return AssetExtractionResponse.model_validate(record)

    def get_asset_extraction(self, asset_id: str) -> AssetExtractionResponse | None:
        asset = self.db.get(Asset, asset_id)
        if asset is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Asset '{asset_id}' not found.",
            )
        record = self.repo.get_by_asset_id(asset_id)
        if record is None:
            return None
        return AssetExtractionResponse.model_validate(record)

    def search_content(
        self,
        query: str,
        *,
        source_id: str | None = None,
        category: str | None = None,
        page: int = 1,
        page_size: int = 25,
    ) -> tuple[list[ContentSearchHitResponse], int]:
        rows, total = self.repo.search_content(
            query,
            source_id=source_id,
            category=category,
            page=page,
            page_size=page_size,
        )
        return [ContentSearchHitResponse(**row) for row in rows], total