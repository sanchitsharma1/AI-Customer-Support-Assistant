import logging
import time

from fastapi import APIRouter, Depends, HTTPException, Response
from sqlalchemy import exists
from sqlalchemy.orm import Session
from typing import List

from app.core.logging_config import log_metric
from app.db.session import get_db
from app.models.chat import ChatMessage, ChatSession
from app.models.company import Company
from app.schemas.chat import ChatMessageCreate, ChatMessageResponse, ChatCompletionResponse, ChatSessionCreate, ChatSessionResponse
from app.api.dependencies import get_current_user
from app.models.user import User
from app.services.rag_service import generate_rag_response

router = APIRouter()
logger = logging.getLogger(__name__)

@router.post("/sessions/{company_id}", response_model=ChatSessionResponse)
def create_chat_session(
    company_id: int,
    session_in: ChatSessionCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    company = db.query(Company).filter(Company.id == company_id, Company.user_id == current_user.id).first()
    if not company:
        raise HTTPException(status_code=404, detail="Company not found")

    if session_in.reuse_empty:
        empty_session = (
            db.query(ChatSession)
            .filter(
                ChatSession.company_id == company_id,
                ChatSession.user_id == current_user.id,
                ~exists().where(ChatMessage.session_id == ChatSession.id),
            )
            .order_by(ChatSession.created_at.desc())
            .first()
        )
        if empty_session:
            return empty_session

    session = ChatSession(
        company_id=company_id,
        user_id=current_user.id,
        title=session_in.title,
    )
    db.add(session)
    db.commit()
    db.refresh(session)
    return session

@router.get("/sessions/{company_id}", response_model=List[ChatSessionResponse])
def get_chat_sessions(
    company_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    company = db.query(Company).filter(Company.id == company_id, Company.user_id == current_user.id).first()
    if not company:
        raise HTTPException(status_code=404, detail="Company not found")
        
    sessions = db.query(ChatSession).filter(
        ChatSession.company_id == company_id,
        ChatSession.user_id == current_user.id
    ).order_by(ChatSession.created_at.desc()).all()
    
    return sessions

@router.get("/history", response_model=List[ChatSessionResponse])
def get_all_chat_history(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    sessions = db.query(ChatSession, Company.name.label("company_name")).join(
        Company, ChatSession.company_id == Company.id
    ).filter(
        ChatSession.user_id == current_user.id
    ).order_by(ChatSession.created_at.desc()).all()
    
    result = []
    for session, company_name in sessions:
        session_dict = {
            "id": session.id,
            "company_id": session.company_id,
            "user_id": session.user_id,
            "title": session.title,
            "created_at": session.created_at,
            "company_name": company_name
        }
        result.append(session_dict)
        
    return result

@router.delete("/session/{session_id}", status_code=204)
def delete_chat_session(
    session_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    session = db.query(ChatSession).filter(
        ChatSession.id == session_id,
        ChatSession.user_id == current_user.id,
    ).first()
    if not session:
        raise HTTPException(status_code=404, detail="Session not found")

    db.query(ChatMessage).filter(ChatMessage.session_id == session_id).delete()
    db.delete(session)
    db.commit()

    log_metric(
        logger,
        "chat_session_deleted",
        session_id=session_id,
        company_id=session.company_id,
        user_id=current_user.id,
    )
    return Response(status_code=204)


@router.get("/session/{session_id}/messages", response_model=List[ChatMessageResponse])
def get_session_messages(
    session_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    session = db.query(ChatSession).filter(ChatSession.id == session_id, ChatSession.user_id == current_user.id).first()
    if not session:
        raise HTTPException(status_code=404, detail="Session not found")
        
    messages = db.query(ChatMessage).filter(
        ChatMessage.session_id == session_id
    ).order_by(ChatMessage.created_at.asc()).all()
    
    return messages

@router.post("/session/{session_id}", response_model=ChatCompletionResponse)
def send_message(
    session_id: int,
    message_in: ChatMessageCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    session = db.query(ChatSession).filter(ChatSession.id == session_id, ChatSession.user_id == current_user.id).first()
    if not session:
        raise HTTPException(status_code=404, detail="Session not found")
        
    company = db.query(Company).filter(Company.id == session.company_id).first()
    if not company or company.guideline_status != "Ready" or not company.file_hash:
        raise HTTPException(status_code=400, detail="Company guidelines are not ready yet")
        
    # Get last 5 messages for memory
    chat_history = db.query(ChatMessage).filter(
        ChatMessage.session_id == session_id
    ).order_by(ChatMessage.created_at.asc()).all()[-5:]
    
    # Save user message
    user_msg = ChatMessage(
        session_id=session_id,
        role="user",
        content=message_in.content
    )
    db.add(user_msg)
    db.commit()
    db.refresh(user_msg)
    
    log_metric(
        logger,
        "chat_message_received",
        session_id=session_id,
        company_id=session.company_id,
        user_id=current_user.id,
        query_chars=len(message_in.content),
        history_messages=len(chat_history),
    )

    rag_start = time.perf_counter()
    try:
        rag_result = generate_rag_response(
            company.file_hash,
            message_in.content,
            chat_history,
            guideline_filename=company.guideline_filename,
            session_id=session_id,
        )
    except Exception:
        db.delete(user_msg)
        db.commit()
        log_metric(
            logger,
            "chat_message_failed",
            session_id=session_id,
            duration_ms=round((time.perf_counter() - rag_start) * 1000, 1),
        )
        raise HTTPException(status_code=500, detail="Failed to generate response from AI")

    # Save AI message
    ai_msg = ChatMessage(
        session_id=session_id,
        role="assistant",
        content=rag_result["content"],
        sources=rag_result["sources"] or None,
    )
    db.add(ai_msg)
    db.commit()
    db.refresh(ai_msg)
    
    # Update session title if it's the first message
    if len(chat_history) == 0:
        session.title = message_in.content[:50] + ("..." if len(message_in.content) > 50 else "")
        db.commit()
    
    log_metric(
        logger,
        "chat_message_completed",
        session_id=session_id,
        company_id=session.company_id,
        sources_cited=len(rag_result.get("sources") or []),
        response_chars=len(rag_result["content"]),
        duration_ms=round((time.perf_counter() - rag_start) * 1000, 1),
    )

    return ChatCompletionResponse(
        user_message=user_msg,
        assistant_message=ai_msg
    )
