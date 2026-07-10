import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import api, { CHAT_TIMEOUT_MS } from '../api';
import SourceCitations, { renderContentWithCitations } from '../components/SourceCitations';
import StatusBadge from '../components/StatusBadge';
import { Send, MessageSquarePlus, Bot, User, Hash, Trash2, AlertCircle } from 'lucide-react';

const Chat = () => {
  const { company_id } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const targetSession = searchParams.get('session');

  const [company, setCompany] = useState(null);
  const [loadingCompany, setLoadingCompany] = useState(true);
  const [sessions, setSessions] = useState([]);
  const [activeSessionId, setActiveSessionId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [loadingSessions, setLoadingSessions] = useState(true);
  const [loadingPhase, setLoadingPhase] = useState('');
  const [deletingId, setDeletingId] = useState(null);
  const messagesEndRef = useRef(null);
  const loadingTimerRef = useRef(null);
  const activeSessionIdRef = useRef(null);

  const guidelinesReady = company?.guideline_status === 'Ready';

  const scrollToBottom = useCallback(() => {
    setTimeout(() => {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, 100);
  }, []);

  const selectSession = useCallback((sessionId, updateUrl = true) => {
    setActiveSessionId(sessionId);
    activeSessionIdRef.current = sessionId;
    if (updateUrl) {
      if (sessionId) {
        setSearchParams({ session: String(sessionId) });
      } else {
        setSearchParams({});
      }
    }
  }, [setSearchParams]);

  const fetchMessages = useCallback(async (sessionId) => {
    try {
      const res = await api.get(`/chat/session/${sessionId}/messages`);
      if (activeSessionIdRef.current !== sessionId) return;
      setMessages(res.data);
      scrollToBottom();
    } catch (err) {
      if (activeSessionIdRef.current !== sessionId) return;
      console.error(err);
    }
  }, [scrollToBottom]);

  const fetchSessions = useCallback(async (selectId = null) => {
    try {
      const res = await api.get(`/chat/sessions/${company_id}`);
      setSessions(res.data);
      if (selectId) {
        selectSession(selectId, false);
      } else if (res.data.length > 0) {
        const currentValid = activeSessionIdRef.current
          && res.data.some((s) => s.id === activeSessionIdRef.current);
        if (!currentValid) {
          selectSession(res.data[0].id, false);
        }
      } else {
        selectSession(null, false);
        setMessages([]);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoadingSessions(false);
    }
  }, [company_id, selectSession]);

  const fetchCompany = useCallback(async () => {
    setLoadingCompany(true);
    try {
      const res = await api.get('/companies/');
      const match = res.data.find((c) => c.id === parseInt(company_id, 10));
      setCompany(match || null);
    } catch (err) {
      console.error(err);
      setCompany(null);
    } finally {
      setLoadingCompany(false);
    }
  }, [company_id]);

  useEffect(() => {
    setLoadingSessions(true);
    setLoadingCompany(true);
    setMessages([]);
    setInput('');
    setSessions([]);

    const parsedSession = targetSession ? parseInt(targetSession, 10) : null;
    const initialSession = Number.isNaN(parsedSession) ? null : parsedSession;
    activeSessionIdRef.current = initialSession;
    setActiveSessionId(initialSession);

    fetchCompany();
    fetchSessions(initialSession);
  }, [company_id, targetSession, fetchCompany, fetchSessions]);

  useEffect(() => {
    if (activeSessionId) {
      fetchMessages(activeSessionId);
    } else {
      setMessages([]);
    }
  }, [activeSessionId, fetchMessages]);

  useEffect(() => () => {
    clearTimeout(loadingTimerRef.current);
  }, []);

  const createNewSession = async () => {
    if (messages.length === 0 && activeSessionId) {
      return;
    }

    try {
      const res = await api.post(`/chat/sessions/${company_id}`, {
        title: 'New Conversation',
        reuse_empty: true,
      });
      const existing = sessions.find((s) => s.id === res.data.id);
      if (!existing) {
        setSessions([res.data, ...sessions]);
      }
      selectSession(res.data.id);
      setMessages([]);
    } catch (err) {
      console.error(err);
    }
  };

  const deleteSession = async (sessionId, e) => {
    e.stopPropagation();
    if (!window.confirm('Delete this conversation? This cannot be undone.')) return;

    setDeletingId(sessionId);
    try {
      await api.delete(`/chat/session/${sessionId}`);
      const remaining = sessions.filter((s) => s.id !== sessionId);
      setSessions(remaining);

      if (activeSessionId === sessionId) {
        const nextId = remaining.length > 0 ? remaining[0].id : null;
        selectSession(nextId);
        if (!nextId) setMessages([]);
      }
    } catch (err) {
      alert(err.response?.data?.detail || 'Failed to delete conversation');
    } finally {
      setDeletingId(null);
    }
  };

  const sendMessage = async (e) => {
    e.preventDefault();
    if (!input.trim() || loading || !guidelinesReady) return;

    let targetSessionId = activeSessionId;
    if (!targetSessionId) {
      try {
        const res = await api.post(`/chat/sessions/${company_id}`, {
          title: input.substring(0, 50),
          reuse_empty: false,
        });
        targetSessionId = res.data.id;
        setSessions([res.data, ...sessions]);
        selectSession(targetSessionId);
      } catch (err) {
        return console.error(err);
      }
    }

    const userMessage = { role: 'user', content: input };
    setMessages((prev) => [...prev, userMessage]);
    setInput('');
    setLoading(true);
    setLoadingPhase('Searching guidelines and generating a response...');
    loadingTimerRef.current = setTimeout(() => {
      setLoadingPhase('Still working — Gemini API can take 1–3 minutes on the free tier...');
    }, 30000);
    scrollToBottom();

    try {
      const res = await api.post(
        `/chat/session/${targetSessionId}`,
        { content: userMessage.content },
        { timeout: CHAT_TIMEOUT_MS },
      );
      setMessages((prev) => [...prev.slice(0, -1), res.data.user_message, res.data.assistant_message]);
      fetchSessions();
    } catch (err) {
      const isTimeout = err.code === 'ECONNABORTED';

      try {
        const recovery = await api.get(`/chat/session/${targetSessionId}/messages`);
        if (recovery.data.length > 0) {
          setMessages(recovery.data);
          fetchSessions();
          if (isTimeout) {
            alert('The response took longer than expected, but your message was saved. The conversation has been refreshed.');
          } else {
            alert(err.response?.data?.detail || 'Something went wrong, but your conversation was recovered from the server.');
          }
          return;
        }
      } catch {
        // recovery failed
      }

      alert(
        isTimeout
          ? 'Request timed out. The server may still be processing — check History in a moment and reopen this chat.'
          : (err.response?.data?.detail || 'Failed to send message'),
      );
      setMessages((prev) => prev.slice(0, -1));
    } finally {
      clearTimeout(loadingTimerRef.current);
      setLoading(false);
      setLoadingPhase('');
      scrollToBottom();
    }
  };

  const canCreateNew = messages.length > 0 || !activeSessionId;

  const guidelineGuardMessage = () => {
    if (!company) return 'Company not found.';
    if (company.guideline_status === 'Processing') {
      return 'Guidelines are still being processed. Please wait until the status is Ready on the Dashboard.';
    }
    if (company.guideline_status === 'Failed') {
      return 'Guideline processing failed. Re-upload the document from the Dashboard.';
    }
    return 'Upload and process guidelines on the Dashboard before chatting.';
  };

  return (
    <div className="chat-layout">
      <div className="chat-sidebar">
        <div className="chat-sidebar-header">
          {company && (
            <div className="chat-company-label">
              <span className="chat-company-name">{company.name}</span>
              <StatusBadge status={company.guideline_status} />
            </div>
          )}
          <button
            onClick={createNewSession}
            className="btn btn-secondary"
            style={{ width: '100%', justifyContent: 'flex-start' }}
            disabled={!canCreateNew || !guidelinesReady}
            title={
              !guidelinesReady
                ? 'Guidelines must be Ready before starting conversations'
                : !canCreateNew
                  ? 'You already have an empty conversation open'
                  : 'Start a new conversation'
            }
          >
            <MessageSquarePlus size={16} /> New Conversation
          </button>
        </div>

        <div className="chat-session-list">
          {loadingSessions ? (
            <div style={{ padding: '1rem', color: 'var(--text-muted)', fontSize: '0.8125rem' }}>Loading sessions...</div>
          ) : sessions.length === 0 ? (
            <div style={{ padding: '1.5rem 1rem', color: 'var(--text-muted)', fontSize: '0.8125rem', textAlign: 'center', lineHeight: 1.5 }}>
              No conversations yet. Start typing below to begin.
            </div>
          ) : (
            sessions.map((session) => (
              <div
                key={session.id}
                className={`chat-session-row ${activeSessionId === session.id ? 'active' : ''}`}
              >
                <div
                  onClick={() => selectSession(session.id)}
                  className="chat-session-item"
                >
                  <Hash size={14} style={{ flexShrink: 0, opacity: 0.6 }} />
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{session.title}</span>
                </div>
                <button
                  type="button"
                  className="chat-session-delete"
                  onClick={(e) => deleteSession(session.id, e)}
                  disabled={deletingId === session.id}
                  title="Delete conversation"
                  aria-label="Delete conversation"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))
          )}
        </div>
      </div>

      <div className="chat-main">
        {!loadingCompany && !guidelinesReady && (
          <div className="chat-guideline-guard">
            <AlertCircle size={18} />
            <div>
              <strong>Chat unavailable</strong>
              <p>{guidelineGuardMessage()}</p>
              <Link to="/dashboard" className="btn btn-primary btn-sm" style={{ marginTop: '0.5rem' }}>
                Go to Dashboard
              </Link>
            </div>
          </div>
        )}

        <div className="chat-messages">
          {messages.length === 0 && !loading ? (
            <div className="chat-welcome">
              <div className="chat-welcome-icon">
                <Bot size={26} />
              </div>
              <h3>How can I help?</h3>
              <p>
                {guidelinesReady
                  ? "Ask anything about the company guidelines and I'll find the relevant details to help you draft a response."
                  : 'Once guidelines are ready, you can ask questions here to get AI-assisted support responses.'}
              </p>
            </div>
          ) : (
            messages.map((msg, i) => (
              <div key={msg.id || `msg-${i}-${msg.role}`} className="chat-message">
                <div className={`chat-avatar ${msg.role}`}>
                  {msg.role === 'assistant' ? <Bot size={16} /> : <User size={16} />}
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div className={`chat-bubble-label ${msg.role}`}>
                    {msg.role === 'assistant' ? 'AI Support' : 'You'}
                  </div>
                  <div className="chat-bubble-content">
                    {msg.role === 'assistant'
                      ? renderContentWithCitations(msg.content)
                      : msg.content}
                  </div>
                  {msg.role === 'assistant' && (
                    <SourceCitations sources={msg.sources} />
                  )}
                </div>
              </div>
            ))
          )}

          {loading && (
            <div className="chat-message">
              <div className="chat-avatar assistant">
                <Bot size={16} />
              </div>
              <div>
                <div className="chat-bubble-label assistant">AI Support</div>
                <div className="chat-bubble-content" style={{ color: 'var(--text-muted)' }}>
                  {loadingPhase || 'Thinking...'}
                </div>
              </div>
            </div>
          )}
          <div ref={messagesEndRef} />
        </div>

        <div className="chat-input-area">
          <form onSubmit={sendMessage} className="chat-input-form">
            <input
              type="text"
              className="chat-input"
              placeholder={
                guidelinesReady
                  ? 'Type a customer message to get AI guidance...'
                  : 'Upload guidelines on the Dashboard to enable chat...'
              }
              value={input}
              onChange={(e) => setInput(e.target.value)}
              disabled={loading || !guidelinesReady}
            />
            <button type="submit" className="chat-send-btn" disabled={loading || !input.trim() || !guidelinesReady}>
              <Send size={16} />
            </button>
          </form>
          <div className="chat-disclaimer">
            AI can make mistakes. Verify important information against the guidelines.
          </div>
        </div>
      </div>
    </div>
  );
};

export default Chat;