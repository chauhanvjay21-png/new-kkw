import React, { useState } from 'react';
import { apiRequest } from '../api/client';
import { COURSE_LIST, getDrivePreviewUrl, normalizeType } from '../constants/courses';

export default function PaperModal({ paper, defaultType = 'regular', onClose, onSaved, onToast }) {
  const isEdit = Boolean(paper?.id);

  const [title, setTitle] = useState(paper?.title || '');
  const [type, setType] = useState(normalizeType(paper?.type || defaultType));
  const [university, setUniversity] = useState(paper?.university || 'MPKV Rahuri');
  const [year, setYear] = useState(paper?.year || '');
  const [semester, setSemester] = useState(paper?.semester || '');
  const [courses, setCourses] = useState(paper?.course || []);
  const [pdfUrl, setPdfUrl] = useState(paper?.pdf_url || '');
  const [saving, setSaving] = useState(false);

  function toggleCourse(code) {
    setCourses((prev) =>
      prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]
    );
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (!courses.length) {
      onToast('Please select at least one branch', 'error');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        title: title.trim(),
        type: normalizeType(type),
        category: normalizeType(type),
        university,
        year: year.trim(),
        semester: String(semester),
        course: courses,
        pdf_url: pdfUrl.trim(),
      };
      if (isEdit) {
        await apiRequest(`/api/papers/${encodeURIComponent(paper.id)}`, {
          method: 'PUT',
          body: payload,
        });
        onToast('Paper updated successfully');
      } else {
        await apiRequest('/api/papers', {
          method: 'POST',
          body: payload,
        });
        onToast('Paper added successfully');
      }
      onSaved(payload.type);
    } catch (err) {
      onToast(err.message, 'error');
    } finally {
      setSaving(false);
    }
  }

  const previewUrl = getDrivePreviewUrl(pdfUrl.trim());

  return (
    <div className="modal-overlay" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-modal="true">
        <div className="modal-header">
          <h2>{isEdit ? 'Edit Paper' : 'Add New Paper'}</h2>
          <button type="button" className="modal-close" onClick={onClose} aria-label="Close">
            ×
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="form-group">
            <label>Title *</label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Cell Biology"
            />
          </div>

          <div className="form-group">
            <label>Paper Type *</label>
            <select value={type} onChange={(e) => setType(e.target.value)} required>
              <option value="regular">Regular (End Semester)</option>
              <option value="midterm">Mid Term</option>
              <option value="supplementary">Supplementary</option>
            </select>
          </div>

          <div className="form-row-3">
            <div className="form-group">
              <label>University *</label>
              <select value={university} onChange={(e) => setUniversity(e.target.value)} required>
                <option value="MPKV Rahuri">MPKV Rahuri</option>
                <option value="MPKV">MPKV</option>
                <option value="Other">Other</option>
              </select>
            </div>
            <div className="form-group">
              <label>Exam Year *</label>
              <input
                type="text"
                required
                value={year}
                onChange={(e) => setYear(e.target.value)}
                placeholder="2025-26"
              />
            </div>
            <div className="form-group">
              <label>Semester *</label>
              <select value={semester} onChange={(e) => setSemester(e.target.value)} required>
                <option value="">Select</option>
                {[1, 2, 3, 4, 5, 6, 7, 8].map((s) => (
                  <option key={s} value={String(s)}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="form-group">
            <label>Branch(es) *</label>
            <div className="branch-grid">
              {COURSE_LIST.map((c) => {
                const checked = courses.includes(c.value);
                return (
                  <button
                    type="button"
                    key={c.value}
                    className={`branch-chip ${checked ? 'checked' : ''}`}
                    onClick={() => toggleCourse(c.value)}
                  >
                    {checked ? '✓ ' : ''}
                    {c.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="form-group">
            <label>PDF URL (Google Drive share link or direct PDF link)</label>
            <input
              type="url"
              value={pdfUrl}
              onChange={(e) => setPdfUrl(e.target.value)}
              placeholder="https://drive.google.com/file/d/.../view?usp=drivesdk"
            />
            <small style={{ color: 'var(--text3)', fontSize: '0.74rem', display: 'block', marginTop: 4 }}>
              Leave blank to mark as &quot;Coming Soon&quot;
            </small>
            <div className={`pdf-preview-box ${previewUrl ? '' : 'empty'}`}>
              {previewUrl ? (
                <>
                  <iframe src={previewUrl} title="PDF Preview" allow="autoplay" />
                  <a className="preview-link" href={pdfUrl} target="_blank" rel="noopener noreferrer">
                    Open ↗
                  </a>
                </>
              ) : pdfUrl.trim() ? (
                'Link saved · Preview not available for this URL type'
              ) : (
                'PDF preview will appear here once you paste a link'
              )}
            </div>
          </div>

          <div className="modal-actions">
            <button type="button" className="btn-cancel" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn-save" disabled={saving}>
              {saving ? 'Saving...' : '💾 Save & Publish'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
