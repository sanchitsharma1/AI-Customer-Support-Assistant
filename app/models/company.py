from sqlalchemy import Column, Integer, String, Text, ForeignKey
from app.models.base import Base

class Company(Base):
    __tablename__ = "companies"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"))
    name = Column(String, index=True)
    guideline_status = Column(String, default="Pending") # Pending, Processing, Ready, Failed
    guideline_filename = Column(String, nullable=True)
    file_hash = Column(String, index=True, nullable=True)
