import React, { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import api, { API_BASE_URL } from '../api';
import { subscribeCompanyStatusStream } from '../utils/companyStatusStream';
import PageLayout from '../components/PageLayout';
import EmptyState from '../components/EmptyState';
import LoadingSkeleton from '../components/LoadingSkeleton';
import StatusBadge from '../components/StatusBadge';
import { Building2, UploadCloud, Download, ExternalLink } from 'lucide-react';

const applyStatusEvent = (companies, event) =>
  companies.map((company) =>
    company.id === event.company_id
      ? {
          ...company,
          guideline_status: event.guideline_status,
          guideline_filename: event.guideline_filename ?? company.guideline_filename,
          file_hash: event.file_hash ?? company.file_hash,
        }
      : company,
  );

const Dashboard = () => {
  const [companies, setCompanies] = useState([]);
  const [loading, setLoading] = useState(true);
  const [newCompany, setNewCompany] = useState('');
  const [uploadingId, setUploadingId] = useState(null);
  const [creating, setCreating] = useState(false);

  const fetchCompanies = useCallback(async (showLoader = false) => {
    if (showLoader) setLoading(true);
    try {
      const res = await api.get('/companies/');
      setCompanies(res.data);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchCompanies(true);

    const disconnect = subscribeCompanyStatusStream((event) => {
      setCompanies((prev) => applyStatusEvent(prev, event));
    });

    return disconnect;
  }, [fetchCompanies]);

  const handleCreateCompany = async (e) => {
    e.preventDefault();
    if (!newCompany.trim()) return;
    setCreating(true);
    try {
      await api.post('/companies/', { name: newCompany.trim() });
      setNewCompany('');
      await fetchCompanies(false);
    } catch (err) {
      alert(err.response?.data?.detail || 'Failed to create company');
    } finally {
      setCreating(false);
    }
  };

  const handleFileUpload = async (companyId, e) => {
    const file = e.target.files[0];
    if (!file) return;
    e.target.value = '';

    const formData = new FormData();
    formData.append('file', file);

    setUploadingId(companyId);
    try {
      const res = await api.post(`/companies/${companyId}/guidelines`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      setCompanies((prev) =>
        prev.map((company) => (company.id === companyId ? res.data : company)),
      );
    } catch (err) {
      alert(err.response?.data?.detail || 'Upload failed');
    } finally {
      setUploadingId(null);
    }
  };

  const downloadFile = (companyId) => {
    window.open(
      `${API_BASE_URL}/companies/${companyId}/guidelines/download?token=${localStorage.getItem('token')}`,
      '_blank',
    );
  };

  const readyCount = companies.filter((c) => c.guideline_status === 'Ready').length;
  const processingCount = companies.filter((c) => c.guideline_status === 'Processing').length;

  return (
    <PageLayout
      title="Companies"
      subtitle="Manage your support companies, upload guideline documents, and start AI-assisted conversations."
    >
      <div className="stats-row">
        <div className="stat-card">
          <div className="stat-label">Total Companies</div>
          <div className="stat-value">{loading ? '—' : companies.length}</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Ready to Chat</div>
          <div className="stat-value">{loading ? '—' : readyCount}</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Processing</div>
          <div className="stat-value">{loading ? '—' : processingCount}</div>
        </div>
      </div>

      <div className="panel add-company-panel">
        <form onSubmit={handleCreateCompany} className="add-company-form">
          <input
            type="text"
            className="input-field"
            placeholder="Enter company name, e.g. Acme Bookshop"
            value={newCompany}
            onChange={(e) => setNewCompany(e.target.value)}
          />
          <button type="submit" className="btn btn-primary" disabled={creating || !newCompany.trim()}>
            {creating ? 'Adding...' : 'Add Company'}
          </button>
        </form>
      </div>

      <div className="content-panel">
        <div className="content-panel-body">
          {loading ? (
            <LoadingSkeleton rows={4} type="table" />
          ) : companies.length === 0 ? (
            <EmptyState
              icon={Building2}
              title="No companies yet"
              description="Create your first company above, then upload a support guidelines document to start chatting with the AI assistant."
            />
          ) : (
            <table className="data-table">
              <thead>
                <tr>
                  <th>Company</th>
                  <th>Guideline Status</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {companies.map((company) => (
                  <tr key={company.id}>
                    <td>
                      <div className="company-cell">
                        <div className="company-icon">
                          <Building2 size={18} />
                        </div>
                        <div>
                          <div className="company-name">{company.name}</div>
                          {company.guideline_filename && (
                            <div className="company-filename">{company.guideline_filename}</div>
                          )}
                        </div>
                      </div>
                    </td>
                    <td>
                      <StatusBadge status={company.guideline_status} />
                    </td>
                    <td>
                      <div className="actions-cell">
                        <label className="btn btn-secondary btn-sm">
                          <UploadCloud size={14} />
                          {uploadingId === company.id ? 'Uploading...' : 'Upload'}
                          <input
                            type="file"
                            accept=".txt,.md,.pdf"
                            style={{ display: 'none' }}
                            onChange={(e) => handleFileUpload(company.id, e)}
                            disabled={uploadingId === company.id}
                          />
                        </label>

                        {company.guideline_status === 'Ready' && (
                          <>
                            <button
                              onClick={() => downloadFile(company.id)}
                              className="btn btn-secondary btn-sm"
                            >
                              <Download size={14} /> Download
                            </button>
                            <Link to={`/chat/${company.id}`} className="btn btn-primary btn-sm">
                              <ExternalLink size={14} /> Open Chat
                            </Link>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </PageLayout>
  );
};

export default Dashboard;