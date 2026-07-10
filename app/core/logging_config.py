import logging
import os
import sys
from logging.handlers import RotatingFileHandler

from app.core.config import settings

LOG_FORMAT = "%(asctime)s | %(levelname)-7s | %(name)s | %(message)s"
DATE_FORMAT = "%Y-%m-%d %H:%M:%S"

# Third-party loggers that are noisy at INFO level
_QUIET_LOGGERS = (
    "httpx",
    "httpcore",
    "urllib3",
    "chromadb",
    "langchain",
    "langchain_core",
    "langchain_google_genai",
    "google",
    "google_genai",
    "watchfiles",
)


def log_metric(logger: logging.Logger, event: str, **fields) -> None:
    """Emit a structured, grep-friendly metrics line."""
    parts = " ".join(f"{k}={v}" for k, v in fields.items())
    logger.info(f"METRIC event={event} {parts}")


def setup_logging() -> None:
    """Configure console + rotating file logging for the application."""
    log_dir = settings.LOG_DIR
    os.makedirs(log_dir, exist_ok=True)
    log_file = os.path.join(log_dir, settings.LOG_FILE)

    level = getattr(logging, settings.LOG_LEVEL.upper(), logging.INFO)

    formatter = logging.Formatter(LOG_FORMAT, datefmt=DATE_FORMAT)

    console_handler = logging.StreamHandler(sys.stdout)
    console_handler.setFormatter(formatter)
    console_handler.setLevel(level)

    file_handler = RotatingFileHandler(
        log_file,
        maxBytes=settings.LOG_MAX_BYTES,
        backupCount=settings.LOG_BACKUP_COUNT,
        encoding="utf-8",
    )
    file_handler.setFormatter(formatter)
    file_handler.setLevel(level)

    root = logging.getLogger()
    root.setLevel(level)
    root.handlers.clear()
    root.addHandler(console_handler)
    root.addHandler(file_handler)

    for name in _QUIET_LOGGERS:
        logging.getLogger(name).setLevel(logging.WARNING)

    logging.getLogger("uvicorn.access").setLevel(logging.INFO)
    logging.getLogger("app").setLevel(level)

    logging.getLogger(__name__).info(
        f"Logging initialized level={settings.LOG_LEVEL} file={log_file}"
    )