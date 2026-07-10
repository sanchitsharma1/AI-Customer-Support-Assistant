from app.core.logging_config import setup_logging

setup_logging()

import logging
import time

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from app.db.session import engine
from app.db.migrate import run_migrations
from app.models import base
from app.api.routes import auth, companies, chat
from app.core.logging_config import log_metric

logger = logging.getLogger(__name__)

base.Base.metadata.create_all(bind=engine)
run_migrations()

app = FastAPI(title="AI Customer Support Assistant")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://localhost:5174", "*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def request_logging_middleware(request: Request, call_next):
    if request.method == "OPTIONS":
        return await call_next(request)

    start = time.perf_counter()
    response = await call_next(request)
    duration_ms = round((time.perf_counter() - start) * 1000, 1)

    log_metric(
        logger,
        "http_request",
        method=request.method,
        path=request.url.path,
        status=response.status_code,
        duration_ms=duration_ms,
    )

    return response


app.include_router(auth.router, prefix="/api/auth", tags=["auth"])
app.include_router(companies.router, prefix="/api/companies", tags=["companies"])
app.include_router(chat.router, prefix="/api/chat", tags=["chat"])


@app.on_event("startup")
async def on_startup():
    import asyncio

    from app.services.company_events import company_event_broker

    company_event_broker.set_loop(asyncio.get_running_loop())
    logger.info("AI Customer Support Assistant API started")


@app.get("/")
def read_root():
    return {"message": "AI Customer Support Assistant API is running"}