import asyncio
import logging
from collections import defaultdict
from typing import Any

logger = logging.getLogger(__name__)


class CompanyEventBroker:
    """In-memory per-user pub/sub for guideline status SSE events."""

    def __init__(self) -> None:
        self._subscribers: dict[int, set[asyncio.Queue]] = defaultdict(set)
        self._loop: asyncio.AbstractEventLoop | None = None

    def set_loop(self, loop: asyncio.AbstractEventLoop) -> None:
        self._loop = loop

    async def subscribe(self, user_id: int) -> asyncio.Queue:
        queue: asyncio.Queue = asyncio.Queue(maxsize=100)
        self._subscribers[user_id].add(queue)
        logger.debug(f"SSE subscriber added user_id={user_id} total={len(self._subscribers[user_id])}")
        return queue

    async def unsubscribe(self, user_id: int, queue: asyncio.Queue) -> None:
        self._subscribers[user_id].discard(queue)
        if not self._subscribers[user_id]:
            del self._subscribers[user_id]
        logger.debug(f"SSE subscriber removed user_id={user_id}")

    def publish(self, user_id: int, data: dict[str, Any]) -> None:
        queues = list(self._subscribers.get(user_id, []))
        if not queues:
            return

        for queue in queues:
            try:
                if self._loop and self._loop.is_running():
                    self._loop.call_soon_threadsafe(self._enqueue, queue, data)
                else:
                    queue.put_nowait(data)
            except RuntimeError:
                logger.warning(f"Failed to publish SSE event user_id={user_id}")

    @staticmethod
    def _enqueue(queue: asyncio.Queue, data: dict[str, Any]) -> None:
        try:
            queue.put_nowait(data)
        except asyncio.QueueFull:
            logger.warning("SSE queue full; dropping status event")


company_event_broker = CompanyEventBroker()


def publish_guideline_status(
    user_id: int,
    company_id: int,
    guideline_status: str,
    guideline_filename: str | None = None,
    file_hash: str | None = None,
) -> None:
    company_event_broker.publish(
        user_id,
        {
            "company_id": company_id,
            "guideline_status": guideline_status,
            "guideline_filename": guideline_filename,
            "file_hash": file_hash,
        },
    )