import asyncio
import json
import os
import hashlib
from typing import List

from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, BackgroundTasks
from fastapi.responses import FileResponse, StreamingResponse
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.models.company import Company
from app.schemas.company import CompanyCreate, CompanyResponse
from app.api.dependencies import get_current_user
from app.models.user import User
from app.core.config import settings
from app.services.document_service import process_document
from app.services.rag_service import has_embeddings_for_hash, delete_embeddings_by_hash
from app.services.company_events import company_event_broker, publish_guideline_status

router = APIRouter()

SSE_KEEPALIVE_SECONDS = 25

@router.post("/", response_model=CompanyResponse)
def create_company(
    company_in: CompanyCreate, 
    db: Session = Depends(get_db), 
    current_user: User = Depends(get_current_user)
):
    company = db.query(Company).filter(Company.name == company_in.name, Company.user_id == current_user.id).first()
    if company:
        raise HTTPException(status_code=400, detail="Company already exists for this user")
    
    new_company = Company(name=company_in.name, user_id=current_user.id)
    db.add(new_company)
    db.commit()
    db.refresh(new_company)
    return new_company

@router.get("/", response_model=List[CompanyResponse])
def get_companies(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    companies = db.query(Company).filter(Company.user_id == current_user.id).all()
    return companies


@router.get("/status-stream")
async def company_status_stream(current_user: User = Depends(get_current_user)):
    """SSE stream — pushes guideline status updates for the authenticated user's companies."""

    async def event_stream():
        queue = await company_event_broker.subscribe(current_user.id)
        try:
            yield ": connected\n\n"
            while True:
                try:
                    data = await asyncio.wait_for(queue.get(), timeout=SSE_KEEPALIVE_SECONDS)
                    yield f"data: {json.dumps(data)}\n\n"
                except asyncio.TimeoutError:
                    yield ": keepalive\n\n"
        except asyncio.CancelledError:
            pass
        finally:
            await company_event_broker.unsubscribe(current_user.id, queue)

    return StreamingResponse(
        event_stream(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


@router.post("/{company_id}/guidelines", response_model=CompanyResponse)
def upload_guideline(
    company_id: int,
    background_tasks: BackgroundTasks,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    company = db.query(Company).filter(Company.id == company_id, Company.user_id == current_user.id).first()
    if not company:
        raise HTTPException(status_code=404, detail="Company not found")
        
    if not file.filename.endswith(('.txt', '.md', '.pdf')):
        raise HTTPException(status_code=400, detail="Invalid file format. Please upload a TXT, MD, or PDF.")

    os.makedirs(settings.UPLOAD_DIRECTORY, exist_ok=True)

    content = file.file.read()
    if len(content) > settings.MAX_UPLOAD_SIZE_BYTES:
        max_mb = settings.MAX_UPLOAD_SIZE_BYTES // (1024 * 1024)
        raise HTTPException(status_code=400, detail=f"File too large. Maximum size is {max_mb} MB.")

    file_hash = hashlib.sha256(content).hexdigest()
    old_file_hash = company.file_hash

    file_ext = os.path.splitext(file.filename)[1]
    file_path = os.path.join(settings.UPLOAD_DIRECTORY, f"{file_hash}{file_ext}")

    if not os.path.exists(file_path):
        with open(file_path, "wb") as f:
            f.write(content)

    if old_file_hash and old_file_hash != file_hash:
        delete_embeddings_by_hash(old_file_hash)

    company.guideline_filename = file.filename
    company.file_hash = file_hash

    if has_embeddings_for_hash(file_hash):
        company.guideline_status = "Ready"
    else:
        company.guideline_status = "Processing"
        background_tasks.add_task(process_document, company.id, file_path, file_hash)

    db.commit()
    db.refresh(company)

    publish_guideline_status(
        user_id=current_user.id,
        company_id=company.id,
        guideline_status=company.guideline_status,
        guideline_filename=company.guideline_filename,
        file_hash=company.file_hash,
    )

    return company

@router.get("/{company_id}/guidelines/download")
def download_guideline(
    company_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    company = db.query(Company).filter(Company.id == company_id, Company.user_id == current_user.id).first()
    if not company:
        raise HTTPException(status_code=404, detail="Company not found")
        
    if not company.file_hash or not company.guideline_filename:
        raise HTTPException(status_code=404, detail="Guideline not found for this company")
        
    file_ext = os.path.splitext(company.guideline_filename)[1]
    file_path = os.path.join(settings.UPLOAD_DIRECTORY, f"{company.file_hash}{file_ext}")
    
    if not os.path.exists(file_path):
        raise HTTPException(status_code=404, detail="File missing on disk")
        
    return FileResponse(file_path, filename=company.guideline_filename)
