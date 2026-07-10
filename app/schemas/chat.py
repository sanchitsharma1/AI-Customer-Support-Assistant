from pydantic import BaseModel, Field
from datetime import datetime
from typing import List, Optional


class SourceCitation(BaseModel):
    index: int
    excerpt: str
    file: Optional[str] = None
    page: Optional[int] = None
    chunk_index: Optional[int] = None


class ChatSessionCreate(BaseModel):
    title: str = "New Chat"
    reuse_empty: bool = False


class ChatSessionResponse(BaseModel):
    id: int
    company_id: int
    company_name: Optional[str] = None
    user_id: int
    title: str
    created_at: datetime

    model_config = {"from_attributes": True}


class ChatMessageBase(BaseModel):
    content: str
    role: str


class ChatMessageCreate(BaseModel):
    content: str = Field(min_length=1, max_length=10000)


class ChatMessageResponse(ChatMessageBase):
    id: int
    session_id: int
    sources: Optional[List[SourceCitation]] = None
    created_at: datetime

    model_config = {"from_attributes": True}


class ChatCompletionResponse(BaseModel):
    user_message: ChatMessageResponse
    assistant_message: ChatMessageResponse