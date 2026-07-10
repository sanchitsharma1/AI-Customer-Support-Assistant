import os
import re
import time
import logging

from langchain_chroma import Chroma
from langchain_google_genai import GoogleGenerativeAIEmbeddings
from langchain_core.messages import SystemMessage, HumanMessage, AIMessage
from langchain_google_genai import ChatGoogleGenerativeAI
from tenacity import retry, wait_exponential, stop_after_attempt

from app.core.config import settings
from app.core.logging_config import log_metric

logger = logging.getLogger(__name__)

EXCERPT_MAX_LENGTH = 280
MIN_KEYWORD_RELEVANCE = 0.15
MAX_RETRIEVED_DOCS = 4
FETCH_K = 10

CITATION_INSTRUCTIONS = """You are an AI customer support assistant. Answer the user's query using only the numbered company guideline sources provided below.

Citation rules (follow strictly):
- Only cite a source if you directly use specific information from it.
- Do NOT cite a source you did not use — irrelevant sources should be ignored entirely.
- Cite each source at most once, placed at the end of the sentence or paragraph where that source's information appears.
- Do NOT repeat the same citation (e.g. [1]) on every sentence.
- Use the format [1], [2], etc. matching the source numbers below.
- If the guidelines do not contain enough information, say so clearly without inventing citations."""


_embeddings = None
_vector_store = None
_llm = None


def get_embeddings():
    global _embeddings
    if _embeddings is None:
        _embeddings = GoogleGenerativeAIEmbeddings(
            model="models/gemini-embedding-001",
            google_api_key=settings.GEMINI_API_KEY,
        )
        logger.info("Initialized Gemini embeddings client (singleton)")
    return _embeddings


def get_vector_store():
    global _vector_store
    if _vector_store is None:
        os.makedirs(settings.CHROMA_PERSIST_DIRECTORY, exist_ok=True)
        _vector_store = Chroma(
            persist_directory=settings.CHROMA_PERSIST_DIRECTORY,
            embedding_function=get_embeddings(),
        )
        logger.info("Initialized Chroma vector store (singleton)")
    return _vector_store


def has_embeddings_for_hash(file_hash: str) -> bool:
    """Return True if Chroma already contains chunks for this file_hash."""
    if not file_hash:
        return False
    try:
        vector_store = get_vector_store()
        results = vector_store._collection.get(
            where={"file_hash": file_hash},
            limit=1,
        )
        return bool(results.get("ids"))
    except Exception as e:
        logger.warning(f"Chroma lookup failed for file_hash={file_hash[:12]}: {e}")
        return False


def delete_embeddings_by_hash(file_hash: str) -> int:
    """Remove all Chroma chunks tagged with file_hash. Returns deleted count (best effort)."""
    if not file_hash:
        return 0
    try:
        vector_store = get_vector_store()
        existing = vector_store._collection.get(where={"file_hash": file_hash})
        count = len(existing.get("ids") or [])
        if count:
            vector_store._collection.delete(where={"file_hash": file_hash})
            logger.info(f"Deleted {count} Chroma chunks for file_hash={file_hash[:12]}")
        return count
    except Exception as e:
        logger.error(f"Failed to delete Chroma chunks for file_hash={file_hash[:12]}: {e}", exc_info=True)
        return 0


def get_llm():
    global _llm
    if _llm is None:
        _llm = ChatGoogleGenerativeAI(
            model="gemini-2.5-flash",
            google_api_key=settings.GEMINI_API_KEY,
            temperature=0.0,
        )
        logger.info("Initialized Gemini LLM client (singleton)")
    return _llm


def _truncate_excerpt(text: str, max_length: int = EXCERPT_MAX_LENGTH) -> str:
    cleaned = " ".join(text.split())
    if len(cleaned) <= max_length:
        return cleaned
    return cleaned[:max_length].rsplit(" ", 1)[0] + "..."


def _keyword_relevance(query: str, content: str) -> float:
    """Lightweight post-retrieval filter — fast and effective for structured guideline docs."""
    stopwords = {
        "the", "and", "for", "that", "this", "with", "from", "have", "has", "are",
        "was", "were", "about", "your", "you", "our", "not", "can", "will", "into",
        "been", "being", "face", "facing",
    }
    query_terms = [w for w in re.findall(r"[a-z]{4,}", query.lower()) if w not in stopwords]
    if not query_terms:
        return 1.0

    content_lower = content.lower()
    matches = sum(1 for term in query_terms if term in content_lower)
    return matches / len(query_terms)


def retrieve_relevant_docs(
    vector_store: Chroma,
    file_hash: str,
    query: str,
    session_id: int | None = None,
) -> list:
    """Embed query via Gemini, search Chroma locally, then keyword-filter results."""
    embeddings = get_embeddings()

    embed_start = time.perf_counter()
    query_vector = embeddings.embed_query(query)
    embed_ms = round((time.perf_counter() - embed_start) * 1000, 1)

    chroma_start = time.perf_counter()
    candidates = vector_store.similarity_search_by_vector(
        query_vector,
        k=FETCH_K,
        filter={"file_hash": file_hash},
    )
    chroma_ms = round((time.perf_counter() - chroma_start) * 1000, 1)
    retrieval_ms = round(embed_ms + chroma_ms, 1)

    def _log_retrieval(**extra):
        log_metric(
            logger,
            "vector_retrieval",
            session_id=session_id or "-",
            embed_duration_ms=embed_ms,
            chroma_duration_ms=chroma_ms,
            duration_ms=retrieval_ms,
            **extra,
        )

    if not candidates:
        _log_retrieval(candidates=0, kept=0)
        return []

    if len(candidates) == 1:
        _log_retrieval(candidates=1, kept=1)
        return candidates

    scored = [(doc, _keyword_relevance(query, doc.page_content)) for doc in candidates]
    scored.sort(key=lambda item: item[1], reverse=True)

    best_score = scored[0][1]
    threshold = max(best_score * 0.5, MIN_KEYWORD_RELEVANCE)

    filtered = [doc for doc, score in scored if score >= threshold][:MAX_RETRIEVED_DOCS]
    kept = filtered if filtered else [scored[0][0]]

    _log_retrieval(
        candidates=len(candidates),
        kept=len(kept),
        best_score=round(best_score, 2),
        threshold=round(threshold, 2),
    )

    return kept


def build_sources(docs: list, guideline_filename: str | None = None) -> list[dict]:
    sources = []
    seen_excerpts: set[str] = set()

    for doc in docs:
        excerpt = _truncate_excerpt(doc.page_content)
        if not excerpt or excerpt in seen_excerpts:
            continue
        seen_excerpts.add(excerpt)

        source: dict = {
            "index": len(sources) + 1,
            "excerpt": excerpt,
        }

        if guideline_filename:
            source["file"] = guideline_filename
        elif doc.metadata.get("source"):
            source["file"] = os.path.basename(str(doc.metadata["source"]))

        if doc.metadata.get("page") is not None:
            source["page"] = int(doc.metadata["page"]) + 1

        if doc.metadata.get("chunk_index") is not None:
            source["chunk_index"] = int(doc.metadata["chunk_index"])

        sources.append(source)

    return sources


def extract_cited_indices(content: str) -> set[int]:
    return {int(match) for match in re.findall(r"\[(\d+)\]", content)}


def filter_sources_by_citations(sources: list[dict], content: str) -> list[dict]:
    """Keep only sources the LLM actually cited in its response."""
    cited = extract_cited_indices(content)
    if not cited:
        return sources[:1] if sources else []

    filtered = [s for s in sources if s["index"] in cited]
    return filtered if filtered else sources[:1]


def _build_numbered_context(docs: list) -> str:
    blocks = []
    for i, doc in enumerate(docs, start=1):
        blocks.append(f"[Source {i}]\n{doc.page_content.strip()}")
    return "\n\n".join(blocks)


@retry(
    wait=wait_exponential(multiplier=1, min=2, max=10),
    stop=stop_after_attempt(5),
    reraise=True,
)
def generate_rag_response(
    file_hash: str,
    query: str,
    chat_history: list,
    guideline_filename: str | None = None,
    session_id: int | None = None,
) -> dict:
    pipeline_start = time.perf_counter()

    try:
        vector_store = get_vector_store()
        docs = retrieve_relevant_docs(vector_store, file_hash, query, session_id=session_id)
        all_sources = build_sources(docs, guideline_filename)
        context = _build_numbered_context(docs)

        llm = get_llm()
        system_prompt = f"{CITATION_INSTRUCTIONS}\n\nGuideline Sources:\n{context}"

        messages = [SystemMessage(content=system_prompt)]

        for msg in chat_history:
            if msg.role == "user":
                messages.append(HumanMessage(content=msg.content))
            else:
                messages.append(AIMessage(content=msg.content))

        messages.append(HumanMessage(content=query))

        llm_start = time.perf_counter()
        response = llm.invoke(messages)
        llm_ms = round((time.perf_counter() - llm_start) * 1000, 1)

        cited_sources = filter_sources_by_citations(all_sources, response.content)
        total_ms = round((time.perf_counter() - pipeline_start) * 1000, 1)

        log_metric(
            logger,
            "llm_generation",
            session_id=session_id or "-",
            model="gemini-2.5-flash",
            response_chars=len(response.content),
            duration_ms=llm_ms,
        )
        log_metric(
            logger,
            "rag_pipeline",
            session_id=session_id or "-",
            chunks_retrieved=len(docs),
            sources_cited=len(cited_sources),
            history_messages=len(chat_history),
            query_chars=len(query),
            total_duration_ms=total_ms,
        )

        return {"content": response.content, "sources": cited_sources}

    except Exception as e:
        total_ms = round((time.perf_counter() - pipeline_start) * 1000, 1)
        logger.error(
            f"RAG pipeline failed session_id={session_id} file_hash={file_hash[:12]} "
            f"duration_ms={total_ms} error={e}",
            exc_info=True,
        )
        raise