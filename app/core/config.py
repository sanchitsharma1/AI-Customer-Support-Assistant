from pydantic_settings import BaseSettings, SettingsConfigDict

class Settings(BaseSettings):
    SECRET_KEY: str = "development-secret-key-change-in-production"
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 1440
    GEMINI_API_KEY: str = ""
    SQLALCHEMY_DATABASE_URI: str = "sqlite:///./data/sql_app.db"
    CHROMA_PERSIST_DIRECTORY: str = "./data/chroma_db"
    UPLOAD_DIRECTORY: str = "./data/uploaded_docs"
    LOG_DIR: str = "./logs"
    LOG_FILE: str = "app.log"
    LOG_LEVEL: str = "INFO"
    LOG_MAX_BYTES: int = 5_242_880  # 5 MB
    LOG_BACKUP_COUNT: int = 5
    MAX_UPLOAD_SIZE_BYTES: int = 10_485_760  # 10 MB

    model_config = SettingsConfigDict(env_file=".env")

settings = Settings()
