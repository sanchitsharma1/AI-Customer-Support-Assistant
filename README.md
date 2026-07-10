# AI Customer Support Assistant

A full-stack prototype that helps customer support agents draft accurate, guideline-compliant responses using Retrieval-Augmented Generation (RAG). Agents select a company, ask about a customer issue, and receive AI-generated guidance grounded in that company's uploaded support guidelines.

## Features

- **Multi-company support** — Each user manages their own companies with separate guideline documents (PDF, TXT, Markdown)
- **RAG pipeline** — Intelligent chunking, Chroma vector storage, and Gemini-powered retrieval + generation
- **Source citations** — AI responses cite guideline sources inline (`[1]`, `[2]`) with expandable source excerpts in the UI
- **Chat sessions** — Multiple conversations per company with history, auto-titled sessions, and global history with company filter
- **Conversational memory** — Last 5 messages from the current session passed into the LLM prompt
- **Background document processing** — Async chunking and embedding with status tracking (`Pending` → `Processing` → `Ready` / `Failed`)
- **JWT authentication** — Register, login, and protected API + frontend routes
- **Structured logging** — Metrics for retrieval, LLM, and HTTP requests written to `logs/app.log`

## Tech Stack

| Layer | Technology |
|-------|------------|
| Backend | FastAPI (Python) |
| Frontend | React 19 + Vite |
| AI framework | LangChain |
| LLM | Google Gemini `gemini-2.5-flash` |
| Embeddings | Google Gemini `gemini-embedding-001` |
| Vector store | Chroma DB (local, persistent) |
| Database | SQLite + SQLAlchemy |
| Auth | JWT (python-jose + bcrypt) |

## Project Structure

```
├── app/
│   ├── api/
│   │   ├── routes/          # auth, companies, chat endpoints
│   │   └── dependencies.py  # JWT auth guard
│   ├── core/
│   │   ├── config.py        # Settings (env-backed)
│   │   ├── logging_config.py
│   │   └── security.py
│   ├── db/
│   │   ├── session.py
│   │   └── migrate.py       # Lightweight SQLite migrations
│   ├── models/              # User, Company, ChatSession, ChatMessage
│   ├── schemas/             # Pydantic request/response models
│   └── services/
│       ├── rag_service.py   # Retrieval, generation, citations
│       └── document_service.py
├── frontend-react/          # Active React SPA
├── frontend/                # Original HTML boilerplate (legacy, not served)
├── data/                    # SQLite DB, Chroma index, uploaded docs (gitignored)
├── logs/                    # Application logs (gitignored)
└── main.py
```

## Architecture

```
React SPA (port 5173)
    │  axios + JWT
    ▼
FastAPI (port 8000)
    ├── SQLite        → users, companies, sessions, messages
    ├── Chroma DB     → embedded guideline chunks
    └── Google Gemini → embeddings + chat generation
```

### API routes

| Prefix | Purpose |
|--------|---------|
| `/api/auth` | Register, login, `/me` |
| `/api/companies` | CRUD companies, upload/download guidelines |
| `/api/chat` | Sessions, messages, RAG chat completion |

## Key Design Decisions

### User-scoped multi-tenancy

Companies belong to the authenticated user (`Company.user_id`). Two users can each have a company named "Acme" without conflict.

### Vector isolation via `file_hash`

Guideline chunks in Chroma are tagged with a SHA-256 `file_hash` of the file content. Retrieval strictly filters by `file_hash`, preventing cross-company data leakage. Identical files uploaded by different companies share embeddings (deduplication).

### Chat sessions

Messages are grouped into `ChatSession` records rather than flat per-company threads. This supports multiple conversations per company, session titles, and a global history view.

### RAG source citations

1. Query is embedded via Gemini and searched against Chroma
2. Retrieved chunks are keyword-filtered to drop unrelated guideline sections
3. Chunks are numbered `[Source 1]`, `[Source 2]` in the LLM prompt
4. The model cites sources inline; only cited sources are stored and displayed
5. The UI shows a collapsible panel with excerpts, filename, and page number (PDF)

### Singleton AI clients

Gemini embedding, Chroma vector store, and LLM clients are initialized once and reused across requests to reduce cold-start overhead.

### Retry logic

`tenacity` provides exponential backoff (up to 5 attempts) for Gemini API calls to handle rate limits gracefully.

## How to Run Locally

### Prerequisites

- Python 3.10+
- Node.js 18+
- Google Gemini API key ([Google AI Studio](https://aistudio.google.com/))

### 1. Backend setup

```bash
python -m venv .venv

# Windows
.\.venv\Scripts\Activate.ps1
# Mac/Linux
source .venv/bin/activate

pip install -r requirements.txt
```

Create a `.env` file in the project root:

```env
GEMINI_API_KEY="your-api-key-here"

# Optional logging config
LOG_LEVEL=INFO
LOG_DIR=./logs
LOG_FILE=app.log
```

Start the API server:

```bash
uvicorn main:app --reload
```

- API docs: [http://127.0.0.1:8000/docs](http://127.0.0.1:8000/docs)
- Health check: [http://127.0.0.1:8000/](http://127.0.0.1:8000/)

### 2. Frontend setup

In a second terminal:

```bash
cd frontend-react
npm install
npm run dev
```

- Web UI: [http://localhost:5173](http://localhost:5173)

Both servers must run simultaneously. The React app calls the API at `http://localhost:8000/api`.

### 3. Quick start flow

1. Register / sign in
2. Create a company on the Dashboard
3. Upload a guideline file (`.txt`, `.md`, or `.pdf`)
4. Wait for status to show **Ready** (polls automatically)
5. Open Chat and send a customer message
6. View cited sources below the AI response
7. Browse past conversations in History

## Logging & Debugging

Logs are written to **console** and **`logs/app.log`** (rotating, 5 MB × 5 backups).

Structured `METRIC` events are grep-friendly:

| Event | What it tracks |
|-------|----------------|
| `http_request` | API method, path, status, duration |
| `chat_message_received` | Incoming message metadata |
| `vector_retrieval` | Embed time, Chroma time, chunks kept |
| `llm_generation` | Model, response size, duration |
| `rag_pipeline` | End-to-end RAG totals |
| `chat_message_completed` | Full round-trip time |
| `document_processing` | Chunking + embedding on upload |

```powershell
# Tail live logs (Windows)
Get-Content logs\app.log -Wait -Tail 30

# Only metrics
Select-String "METRIC" logs\app.log
```

## Performance Notes

- **First message after restart** can take 1–3 minutes on Gemini's free tier (cold start + two API calls: embed + generate)
- **Subsequent messages** in the same session are typically faster (warm singleton clients)
- Chat POST timeout is set to 5 minutes in the frontend; the UI recovers messages from the server if a timeout occurs but the backend succeeded

## Known Limitations

- Gemini free-tier API latency — not suitable for real-time production without paid tier or caching
- No streaming responses — user waits for the full reply
- No automated test suite
- Guideline replacement does not purge old Chroma chunks from previous files
- Background tasks use FastAPI `BackgroundTasks` — production should use Celery/Redis RQ
- No role-based access control beyond per-user company ownership
- CORS is permissive (`*`) for local development only
- The legacy `frontend/` HTML boilerplate is retained but not served by the API

## Sample Guideline Files

The repo includes sample guidelines for testing:

- `bookshop_support_guidelines.txt`
- `vpn_support_guidelines.txt`