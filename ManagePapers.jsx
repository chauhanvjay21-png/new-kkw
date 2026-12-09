import React, { useMemo, useState } from 'react';
import { apiRequest } from '../api/client';
import { COURSE_LABELS, TYPE_HINTS, TYPE_LABELS, normalizeType } from '../constants/courses';

export default function ManagePapers({
  user,
  papers,
  activeType,
  onChangeType,
  onRefresh,
  onAddPaper,
  onEditPaper,
  onToast,
}) {
  const [search, setSearch] = useState('');

  const typeCounts = useMemo(() => {
    const c = { regular: 0, midterm: 0, supplementary: 0 };
    papers.forEach((p) => {
      const t = normalizeType(p.type);
      c[t] = (c[t] || 0) + 1;
    });
    return c;
  }, [papers]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return papers.filter((p) => {
      if (normalizeType(p.type) !== activeType) return false;
      if (!q) return true;
      return (
        (p.title || '').toLowerCase().includes(q) ||
        (p.year || '').toLowerCase().includes(q) ||
        String(p.semester || '').includes(q) ||
        (p.course || []).some((c) => (COURSE_LABELS[c] || c).toLowerCase().includes(q))
      );
    });
  }, [papers, activeType, search]);

  const canModify = ['admin', 'principal', 'staff'].includes(user.role);

  async function handleDelete(id) {
    if (!window.confirm('Are you sure you want to delete this paper? This cannot be undone.')) return;
    try {
      await apiRequest(`/api/papers/${encodeURIComponent(id)}`, { method: 'DELETE' });
      onToast('Paper deleted successfully');
      onRefresh();
    } catch (err) {
      onToast(err.message, 'error');
    }
  }

  function exportCsv() {
    const list = filtered.length ? filtered : papers;
    if (!list.length) {
      onToast('No papers to export', 'error');
      return;
    }
    const headers = ['Title', 'Type', 'Year', 'Semester', 'Courses', 'University', 'PDF Status', 'PDF URL'];
    const rows = list.map((p) =>
      [
        `"${(p.title || '').replace(/"/g, '""')}"`,
        TYPE_LABELS[normalizeType(p.type)],
        p.year || '',
        p.semester || '',
        `"${(p.course || []).map((c) => COURSE_LABELS[c] || c).join('; ')}"`,
        p.university || '',
        p.pdf_url ? 'Available' : 'Coming Soon',
        p.pdf_url || '',
      ].join(',')
    );
    const blob = new Blob([[headers.join(','), ...rows].join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `pyq-${activeType}-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    onToast('Papers CSV exported');
  }

  return (
    <section>
      <div className="page-header">
        <div>
          <h1>Manage Papers</h1>
          <p>Regular, Mid Term &amp; Supplementary · view, edit or delete by role</p>
        </div>
        <button type="button" className="btn-add" onClick={onAddPaper}>
          + Add New Paper
        </button>
      </div>

      <div className="type-tabs" role="tablist">
        {[
          { key: 'regular', icon: '📄', label: 'Regular' },
          { key: 'midterm', icon: '📝', label: 'Mid Term' },
          { key: 'supplementary', icon: '📑', label: 'Supplementary' },
        ].map((t) => (
          <button
            type="button"
            key={t.key}
            className={`type-tab ${activeType === t.key ? 'active' : ''}`}
            onClick={() => onChangeType(t.key)}
          >
            {t.icon} {t.label} <span className="tab-count">{typeCounts[t.key] || 0}</span>
          </button>
        ))}
      </div>

      <p className="type-hint">{TYPE_HINTS[activeType]}</p>

      <div className="search-row">
        <input
          type="text"
          className="search-input"
          placeholder="Search by title, year, branch..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <button type="button" className="btn-refresh" onClick={onRefresh}>
          ↻ Refresh
        </button>
        <button type="button" className="btn-export" onClick={exportCsv}>
          ⬇ Export CSV
        </button>
      </div>

      <div className="panel">
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Title</th>
                <th>Sem</th>
                <th>Year</th>
                <th>Course(s)</th>
                <th>PDF</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan="6" style={{ textAlign: 'center', padding: 30, color: 'var(--text3)' }}>
                    No {TYPE_LABELS[activeType]} papers found. Click &ldquo;+ Add New Paper&rdquo; to create one.
                  </td>
                </tr>
              ) : (
                filtered.map((p) => (
                  <tr key={p.id}>
                    <td>
                      <strong>{p.title}</strong>
                    </td>
                    <td>
                      <span className="badge badge-sem">{p.semester}</span>
                    </td>
                    <td>
                      <span className="badge badge-year">{p.year}</span>
                    </td>
                    <td style={{ fontSize: '0.8rem', maxWidth: 280 }}>
                      {(p.course || []).length
                        ? p.course.map((c) => (
                            <span key={c} className="badge badge-course">
                              {COURSE_LABELS[c] || c}
                            </span>
                          ))
                        : '—'}
                    </td>
                    <td>
                      {p.pdf_url ? (
                        <span className="badge badge-ok">✓ Yes</span>
                      ) : (
                        <span className="badge badge-soon">Coming Soon</span>
                      )}
                    </td>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      {canModify ? (
                        <>
                          <button
                            type="button"
                            className="btn-sm btn-edit"
                            onClick={() => onEditPaper(p)}
                          >
                            Edit
                          </button>{' '}
                          <button
                            type="button"
                            className="btn-sm btn-del"
                            onClick={() => handleDelete(p.id)}
                          >
                            Delete
                          </button>
                        </>
                      ) : (
                        <span style={{ color: 'var(--text3)', fontSize: '0.8rem' }}>View only</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
