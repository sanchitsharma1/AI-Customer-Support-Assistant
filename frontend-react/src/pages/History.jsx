import React, { useState, useEffect, useMemo } from 'react';
import { Link } from 'react-router-dom';
import api from '../api';
import PageLayout from '../components/PageLayout';
import EmptyState from '../components/EmptyState';
import LoadingSkeleton from '../components/LoadingSkeleton';
import { MessageSquare, History as HistoryIcon } from 'lucide-react';

const History = () => {
  const [sessions, setSessions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [companyFilter, setCompanyFilter] = useState('all');

  useEffect(() => {
    const fetchHistory = async () => {
      try {
        const res = await api.get('/chat/history');
        setSessions(res.data);
      } catch (err) {
        console.error(err);
      } finally {
        setLoading(false);
      }
    };
    fetchHistory();
  }, []);

  const companies = useMemo(() => {
    const names = [...new Set(sessions.map((s) => s.company_name).filter(Boolean))];
    return names.sort();
  }, [sessions]);

  const filteredSessions = useMemo(() => {
    if (companyFilter === 'all') return sessions;
    return sessions.filter((s) => s.company_name === companyFilter);
  }, [sessions, companyFilter]);

  return (
    <PageLayout
      title="Chat History"
      subtitle="Browse all your past conversations across companies. Open any session to continue where you left off."
    >
      <div className="content-panel">
        {!loading && sessions.length > 0 && (
          <div className="filter-bar">
            <label htmlFor="company-filter">Filter by company</label>
            <select
              id="company-filter"
              className="select-field"
              value={companyFilter}
              onChange={(e) => setCompanyFilter(e.target.value)}
            >
              <option value="all">All companies ({sessions.length})</option>
              {companies.map((name) => (
                <option key={name} value={name}>
                  {name} ({sessions.filter((s) => s.company_name === name).length})
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="content-panel-body">
          {loading ? (
            <LoadingSkeleton rows={5} type="list" />
          ) : sessions.length === 0 ? (
            <EmptyState
              icon={HistoryIcon}
              title="No conversations yet"
              description="Start a chat from the Dashboard once you've uploaded guidelines for a company. Your conversation history will appear here."
              action={
                <Link to="/dashboard" className="btn btn-primary">
                  Go to Dashboard
                </Link>
              }
            />
          ) : filteredSessions.length === 0 ? (
            <EmptyState
              icon={MessageSquare}
              title="No matches found"
              description={`No conversations found for "${companyFilter}". Try selecting a different company or view all.`}
              action={
                <button className="btn btn-secondary" onClick={() => setCompanyFilter('all')}>
                  Show all conversations
                </button>
              }
            />
          ) : (
            <div className="session-list">
              {filteredSessions.map((session) => (
                <div key={session.id} className="session-card">
                  <div className="session-card-main">
                    <div className="session-card-icon">
                      <MessageSquare size={18} />
                    </div>
                    <div className="session-card-info">
                      <div className="session-card-title">{session.title}</div>
                      <div className="session-card-meta">
                        {session.company_name && (
                          <span className="company-tag">{session.company_name}</span>
                        )}
                        <span>{new Date(session.created_at).toLocaleString()}</span>
                      </div>
                    </div>
                  </div>
                  <Link
                    to={`/chat/${session.company_id}?session=${session.id}`}
                    className="btn btn-secondary btn-sm"
                  >
                    Open Chat
                  </Link>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </PageLayout>
  );
};

export default History;