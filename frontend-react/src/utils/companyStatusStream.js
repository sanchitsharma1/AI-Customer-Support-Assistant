import { API_BASE_URL } from '../api';

const MAX_RECONNECT_DELAY_MS = 30000;

/**
 * Subscribe to guideline status SSE events.
 * Returns a cleanup function that aborts the stream and prevents reconnect.
 */
export function subscribeCompanyStatusStream(onEvent, { onDisconnect } = {}) {
  const controller = new AbortController();
  let reconnectTimer = null;
  let reconnectDelay = 3000;
  let stopped = false;

  const clearReconnect = () => {
    if (reconnectTimer) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
  };

  const scheduleReconnect = () => {
    if (stopped) return;
    clearReconnect();
    reconnectTimer = setTimeout(() => {
      reconnectDelay = Math.min(reconnectDelay * 1.5, MAX_RECONNECT_DELAY_MS);
      connect();
    }, reconnectDelay);
  };

  const parseSSEChunk = (chunk, handleEvent) => {
    const blocks = chunk.split('\n\n');
    for (const block of blocks) {
      if (!block.trim() || block.startsWith(':')) continue;
      const dataLine = block.split('\n').find((line) => line.startsWith('data: '));
      if (!dataLine) continue;
      try {
        handleEvent(JSON.parse(dataLine.slice(6)));
      } catch {
        // ignore malformed frames
      }
    }
  };

  const connect = async () => {
    if (stopped) return;

    const token = localStorage.getItem('token');
    if (!token) return;

    let buffer = '';

    try {
      const response = await fetch(`${API_BASE_URL}/companies/status-stream`, {
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'text/event-stream',
        },
        signal: controller.signal,
      });

      if (response.status === 401) {
        localStorage.removeItem('token');
        window.location.href = '/login';
        return;
      }

      if (!response.ok) {
        throw new Error(`SSE connection failed (${response.status})`);
      }

      reconnectDelay = 3000;
      const reader = response.body.getReader();
      const decoder = new TextDecoder();

      while (!stopped) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const parts = buffer.split('\n\n');
        buffer = parts.pop() || '';

        for (const part of parts) {
          parseSSEChunk(part, onEvent);
        }
      }

      if (!stopped) {
        onDisconnect?.();
        scheduleReconnect();
      }
    } catch (err) {
      if (stopped || err.name === 'AbortError') return;
      onDisconnect?.();
      scheduleReconnect();
    }
  };

  connect();

  return () => {
    stopped = true;
    clearReconnect();
    controller.abort();
  };
}