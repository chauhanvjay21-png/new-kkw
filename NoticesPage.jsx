import React, { useEffect, useState } from 'react';
import { apiRequest } from '../api/client';

export default function NoticesPage({ onToast }) {
  const [notices, setNotices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [priority, setPriority] = useState('normal');
  const [active, setActive] = useState('true');

  async function loadNotices() {
    setLoading(true);
    try {
      const data = await apiRequest('/api/notices');
      setNotices(data.notices || []);
    } catch (err) {
      onToast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadNotices();
  }, []);

  async function handleCreate(e) {
    e.preventDefault();
    try {
      await apiRequest('/api/notices', {
        method: 'POST',
        body: {
          title: title.trim(),
          message: message.trim(),
          priority,
          active: active === 'true',
        },
      });
      onToast('Notice published');
      setTitle('');
      setMessage('');
      setPriority('normal');
      setActive('true');
      loadNotices();
    } catch (err) {
      onToast(err.message, 'error');
    }
  }

  async function handleToggle(id) {
    if (!window.confirm('Toggle visibility of this notice on the login page?')) return;
    try {
      await apiRequest(`/api/notices/${encodeURIComponent(id)}/toggle`, { method: 'PATCH' });
      onToast('Notice status updated');
      loadNotices();
    } catch (err) {
      onToast(err.message, 'error');
    }
  }

  async function handleDelete(id) {
    if (!window.confirm('Delete this notice permanently?')) return;
    try {
      await apiRequest(`/api/notices/${encodeURIComponent(id)}`, { method: 'DELETE' });
      onToast('Notice deleted');
      loadNotices();
    } catch (err) {
      onToast(err.message, 'error');
    }
  }

  return (
    <section>
      <div className="page-header">
        <div>
          <h1>Notices</h1>
          <p>Admin only · announcements appear on the login page for everyone</p>
        </div>
      </div>

      <div className="panel">
        <h3>➕ Publish New Notice</h3>
        <form onSubmit={handleCreate}>
          <div className="form-grid">
            <div className="form-group full">
              <label>Title *</label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Exam timetable update"
              />
            </div>
            <div className="form-group full">
              <label>Message *</label>
              <textarea
                rows="4"
                required
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Write the announcement shown on the login page..."
              />
            </div>
            <div className="form-group">
              <label>Priority</label>
              <select value={priority} onChange={(e) => setPriority(e.target.value)}>
                <option value="normal">Normal</option>
                <option value="high">High (highlighted)</option>
              </select>
            </div>
            <div className="form-group">
              <label>Status</label>
              <select value={active} onChange={(e) => setActive(e.target.value)}>
                <option value="true">Active (show on login)</option>
                <option value="false">Inactive (hidden)</option>
              </select>
            </div>
          </div>
          <button type="submit" className="btn-primary" style={{ width: 'auto', padding: '11px 24px', marginTop: 10 }}>
            Publish Notice
          </button>
        </form>
      </div>

      <div className="panel">
        <h3>Existing Notices</h3>
        <div className="search-row">
          <button type="button" className="btn-refresh" onClick={loadNotices}>
            ↻ Refresh
          </button>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Title</th>
                <th>Priority</th>
                <th>Posted</th>
                <th>By</th>
                <th>Status</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan="6" style={{ textAlign: 'center', padding: 20, color: 'var(--text3)' }}>
                    Loading...
                  </td>
                </tr>
              ) : notices.length === 0 ? (
                <tr>
                  <td colSpan="6" style={{ textAlign: 'center', padding: 20, color: 'var(--text3)' }}>
                    No notices yet. Publish one above.
                  </td>
                </tr>
              ) : (
                notices.map((n) => {
                  const pri = (n.priority || 'normal').toLowerCase() === 'high' ? 'high' : 'normal';
                  return (
                    <tr key={n.id}>
                      <td>
                        <strong>{n.title}</strong>
                        <div style={{ fontSize: '0.78rem', color: 'var(--text3)', marginTop: 4, maxWidth: 320 }}>
                          {(n.message || '').slice(0, 120)}
                          {(n.message || '').length > 120 ? '…' : ''}
                        </div>
                      </td>
                      <td>
                        <span className={`badge badge-priority-${pri}`}>
                          {pri === 'high' ? 'High' : 'Normal'}
                        </span>
                      </td>
                      <td style={{ fontSize: '0.8rem' }}>
                        {n.posted_at ? new Date(n.posted_at).toLocaleString() : '—'}
                      </td>
                      <td>{n.posted_by || '—'}</td>
                      <td>
                        {n.active ? (
                          <span className="badge badge-ok">Active</span>
                        ) : (
                          <span className="badge badge-soon">Hidden</span>
                        )}
                      </td>
                      <td style={{ whiteSpace: 'nowrap' }}>
                        <button type="button" className="btn-sm btn-edit" onClick={() => handleToggle(n.id)}>
                          {n.active ? 'Hide' : 'Show'}
                        </button>{' '}
                        <button type="button" className="btn-sm btn-del" onClick={() => handleDelete(n.id)}>
                          Delete
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
