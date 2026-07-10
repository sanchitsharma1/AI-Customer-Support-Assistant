from pydantic import BaseModel, Field
from typing import Optional


class CompanyBase(BaseModel):
    name: str = Field(min_length=1, max_length=100)

class CompanyCreate(CompanyBase):
    pass

class CompanyResponse(CompanyBase):
    id: int
    user_id: int
    guideline_status: str
    guideline_filename: Optional[str] = None
    file_hash: Optional[str] = None
    
    model_config = {"from_attributes": True}


class CompanyStatusEvent(BaseModel):
    company_id: int
    guideline_status: str
    guideline_filename: Optional[str] = None
    file_hash: Optional[str] = None
