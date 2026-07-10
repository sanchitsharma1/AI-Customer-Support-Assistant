import os
import time
import logging

from langchain_community.document_loaders import TextLoader, PyPDFLoader
from langchain_text_splitters import RecursiveCharacterTextSplitter
from app.services.rag_service import get_vector_store, has_embeddings_for_hash
from app.db.session import SessionLocal
from app.models.company import Company
from app.core.logging_config import log_metric
from app.services.company_events import publish_guideline_status

logger = logging.getLogger(__name__)


def _notify_status(company: Company | None) -> None:
    if not company:
        return
    publish_guideline_status(
        user_id=company.user_id,
        company_id=company.id,
        guideline_status=company.guideline_status,
        guideline_filename=company.guideline_filename,
        file_hash=company.file_hash,
    )


def process_document(company_id: int, file_path: str, file_hash: str):
    db = SessionLocal()
    start = time.perf_counter()

    try:
        if has_embeddings_for_hash(file_hash):
            company = db.query(Company).filter(Company.id == company_id).first()
            if company:
                company.guideline_status = "Ready"
                db.commit()
                _notify_status(company)
            log_metric(
                logger,
                "document_processing",
                company_id=company_id,
                file_hash=file_hash[:12],
                status="ready",
                skipped=True,
            )
            return

        if file_path.endswith(".pdf"):
            loader = PyPDFLoader(file_path)
        else:
            loader = TextLoader(file_path, encoding="utf-8")

        documents = loader.load()

        text_splitter = RecursiveCharacterTextSplitter(
            chunk_size=1000,
            chunk_overlap=150,
            length_function=len,
        )
        chunks = text_splitter.split_documents(documents)

        for i, chunk in enumerate(chunks):
            chunk.metadata["file_hash"] = file_hash
            chunk.metadata["chunk_index"] = i
            if chunk.metadata.get("source"):
                chunk.metadata["source"] = os.path.basename(str(chunk.metadata["source"]))

        vector_store = get_vector_store()
        embed_start = time.perf_counter()
        vector_store.add_documents(chunks)
        embed_ms = round((time.perf_counter() - embed_start) * 1000, 1)

        company = db.query(Company).filter(Company.id == company_id).first()
        if company:
            company.guideline_status = "Ready"
            db.commit()
            _notify_status(company)

        total_ms = round((time.perf_counter() - start) * 1000, 1)
        log_metric(
            logger,
            "document_processing",
            company_id=company_id,
            file_hash=file_hash[:12],
            chunks=len(chunks),
            embed_duration_ms=embed_ms,
            total_duration_ms=total_ms,
            status="ready",
        )

    except Exception as e:
        total_ms = round((time.perf_counter() - start) * 1000, 1)
        logger.error(
            f"Document processing failed company_id={company_id} "
            f"duration_ms={total_ms} error={e}",
            exc_info=True,
        )
        company = db.query(Company).filter(Company.id == company_id).first()
        if company:
            company.guideline_status = "Failed"
            db.commit()
            _notify_status(company)
        log_metric(
            logger,
            "document_processing",
            company_id=company_id,
            file_hash=file_hash[:12],
            total_duration_ms=total_ms,
            status="failed",
        )
    finally:
        db.close()