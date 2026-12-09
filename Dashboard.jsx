import React, { useMemo } from 'react';
import {
  ArcElement,
  BarElement,
  CategoryScale,
  Chart as ChartJS,
  Legend,
  LinearScale,
  Tooltip,
} from 'chart.js';
import { Bar, Doughnut } from 'react-chartjs-2';
import { CHART_COLORS, COURSE_LABELS, TYPE_LABELS, normalizeType } from '../constants/courses';

ChartJS.register(ArcElement, BarElement, CategoryScale, LinearScale, Tooltip, Legend);

function downloadBlob(content, filename, mime) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export default function Dashboard({ user, papers, onAddPaper, onToast }) {
  const stats = useMemo(() => {
    const typeCount = { regular: 0, midterm: 0, supplementary: 0 };
    const pdfByType = {
      regular: { with: 0, without: 0 },
      midterm: { with: 0, without: 0 },
      supplementary: { with: 0, without: 0 },
    };
    const courseCount = {};
    const semCount = {};
    const yearCount = {};
    let available = 0;

    papers.forEach((p) => {
      const t = normalizeType(p.type || p.category);
      typeCount[t] = (typeCount[t] || 0) + 1;
      if (p.pdf_url) {
        available++;
        pdfByType[t].with++;
      } else {
        pdfByType[t].without++;
      }
      (p.course || []).forEach((c) => {
        const label = COURSE_LABELS[c] || c;
        courseCount[label] = (courseCount[label] || 0) + 1;
      });
      const s = String(p.semester || '?');
      semCount[s] = (semCount[s] || 0) + 1;
      const y = p.year || 'Unknown';
      yearCount[y] = (yearCount[y] || 0) + 1;
    });

    const semLabels = Object.keys(semCount).sort((a, b) => Number(a) - Number(b));
    const yearLabels = Object.keys(yearCount).sort().reverse();
    const recent = [...papers]
      .sort((a, b) => {
        const ya = String(a.year || '');
        const yb = String(b.year || '');
        if (ya !== yb) return yb.localeCompare(ya);
        return Number(b.semester || 0) - Number(a.semester || 0);
      })
      .slice(0, 8);

    return {
      total: papers.length,
      available,
      comingSoon: papers.length - available,
      typeCount,
      pdfByType,
      courseLabels: Object.keys(courseCount),
      courseData: Object.values(courseCount),
      semLabels,
      semData: semLabels.map((k) => semCount[k]),
      yearLabels,
      yearData: yearLabels.map((k) => yearCount[k]),
      recent,
    };
  }, [papers]);

  function exportDashboard() {
    if (!papers.length) {
      onToast('No data to export yet', 'error');
      return;
    }
    const roleScope = user.role === 'admin' ? 'all-colleges' : user.college_code || 'college';
    const stamp = new Date().toISOString().slice(0, 10);
    const summary = {
      exported_at: new Date().toISOString(),
      exported_by: user.full_name || user.user_id,
      role: user.role,
      scope: roleScope,
      totals: {
        total: stats.total,
        with_pdf: stats.available,
        without_pdf: stats.comingSoon,
        by_type: stats.typeCount,
      },
      papers: papers.map((p) => ({
        title: p.title,
        year: p.year,
        semester: p.semester,
        type: TYPE_LABELS[normalizeType(p.type)],
        course: (p.course || []).map((c) => COURSE_LABELS[c] || c),
        university: p.university || '',
        pdf_url: p.pdf_url || '',
        status: p.pdf_url ? 'Available' : 'Coming Soon',
      })),
    };
    downloadBlob(
      JSON.stringify(summary, null, 2),
      `pyq-dashboard-${roleScope}-${stamp}.json`,
      'application/json'
    );

    const headers = ['Title', 'Type', 'Year', 'Semester', 'Courses', 'University', 'PDF Status', 'PDF URL'];
    const rows = papers.map((p) =>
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
    downloadBlob(
      [headers.join(','), ...rows].join('\n'),
      `pyq-papers-${roleScope}-${stamp}.csv`,
      'text/csv;charset=utf-8'
    );
    onToast('Dashboard JSON + CSV exported');
  }

  const doughnutOpts = {
    responsive: true,
    maintainAspectRatio: false,
    cutout: '55%',
    plugins: { legend: { position: 'bottom', labels: { boxWidth: 12, font: { size: 11 } } } },
  };
  const barOpts = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: { legend: { display: false } },
    scales: {
      y: { beginAtZero: true, ticks: { stepSize: 1 }, grid: { color: 'rgba(109,40,217,0.06)' } },
      x: { grid: { display: false } },
    },
  };

  return (
    <section>
      <div className="page-header">
        <div>
          <h1>Dashboard</h1>
          <p>
            {user.role === 'admin'
              ? 'Full system overview · Regular (PYQ) · Mid Term · Supplementary'
              : `Showing data for ${user.college_code || 'your college'} · Regular · Mid Term · Supplementary`}
          </p>
          <div className="welcome-line">
            Hello {user.full_name || user.user_id} — here&apos;s your PYQs &amp; Materials overview for K.K. Wagh Agri &amp; Allied Colleges.
          </div>
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <button type="button" className="btn-export" onClick={exportDashboard}>
            ⬇ Export Data
          </button>
          <button type="button" className="btn-add" onClick={onAddPaper}>
            + Add New Paper
          </button>
        </div>
      </div>

      <div className="stats-grid">
        <div className="stat-card">
          <div className="num">{stats.total}</div>
          <div className="label">Total Papers</div>
        </div>
        <div className="stat-card">
          <div className="num">{stats.available}</div>
          <div className="label">With PDF</div>
        </div>
        <div className="stat-card">
          <div className="num">{stats.comingSoon}</div>
          <div className="label">Coming Soon</div>
        </div>
        <div className="stat-card">
          <div className="num">{stats.total}</div>
          <div className="label">My College Scope</div>
        </div>
      </div>

      <div className="type-breakdown">
        <div className="type-card regular">
          <div className="type-icon">📄</div>
          <div className="type-meta">
            <div className="type-name">Regular (PYQ)</div>
            <div className="type-count">{stats.typeCount.regular}</div>
            <div className="type-sub">
              {stats.pdfByType.regular.with} PDF · {stats.pdfByType.regular.without} soon
            </div>
          </div>
        </div>
        <div className="type-card midterm">
          <div className="type-icon">📝</div>
          <div className="type-meta">
            <div className="type-name">Mid Term</div>
            <div className="type-count">{stats.typeCount.midterm}</div>
            <div className="type-sub">
              {stats.pdfByType.midterm.with} PDF · {stats.pdfByType.midterm.without} soon
            </div>
          </div>
        </div>
        <div className="type-card supplementary">
          <div className="type-icon">📑</div>
          <div className="type-meta">
            <div className="type-name">Supplementary</div>
            <div className="type-count">{stats.typeCount.supplementary}</div>
            <div className="type-sub">
              {stats.pdfByType.supplementary.with} PDF · {stats.pdfByType.supplementary.without} soon
            </div>
          </div>
        </div>
      </div>

      <div className="charts-grid">
        <div className="chart-card">
          <h3>Papers by Type</h3>
          <div className="chart-wrap">
            <Doughnut
              options={doughnutOpts}
              data={{
                labels: ['Regular (PYQ)', 'Mid Term', 'Supplementary'],
                datasets: [
                  {
                    data: [
                      stats.typeCount.regular,
                      stats.typeCount.midterm,
                      stats.typeCount.supplementary,
                    ],
                    backgroundColor: ['#6d28d9', '#0ea5e9', '#d97706'],
                    borderWidth: 0,
                  },
                ],
              }}
            />
          </div>
        </div>

        <div className="chart-card">
          <h3>Papers by Branch</h3>
          <div className="chart-wrap">
            <Doughnut
              options={doughnutOpts}
              data={{
                labels: stats.courseLabels,
                datasets: [{ data: stats.courseData, backgroundColor: CHART_COLORS, borderWidth: 0 }],
              }}
            />
          </div>
        </div>

        <div className="chart-card">
          <h3>PDF Availability</h3>
          <div className="chart-wrap">
            <Doughnut
              options={doughnutOpts}
              data={{
                labels: ['With PDF', 'Coming Soon'],
                datasets: [
                  {
                    data: [stats.available, stats.comingSoon],
                    backgroundColor: ['#059669', '#c4b5fd'],
                    borderWidth: 0,
                  },
                ],
              }}
            />
          </div>
        </div>

        <div className="chart-card">
          <h3>By Semester</h3>
          <div className="chart-wrap">
            <Bar
              options={barOpts}
              data={{
                labels: stats.semLabels.map((s) => `Sem ${s}`),
                datasets: [
                  {
                    label: 'Papers',
                    data: stats.semData,
                    backgroundColor: '#6d28d9',
                    borderRadius: 8,
                    maxBarThickness: 36,
                  },
                ],
              }}
            />
          </div>
        </div>

        <div className="chart-card">
          <h3>By Academic Year</h3>
          <div className="chart-wrap">
            <Bar
              options={barOpts}
              data={{
                labels: stats.yearLabels,
                datasets: [
                  {
                    label: 'Papers',
                    data: stats.yearData,
                    backgroundColor: '#0ea5e9',
                    borderRadius: 8,
                    maxBarThickness: 36,
                  },
                ],
              }}
            />
          </div>
        </div>

        <div className="chart-card">
          <h3>Type × PDF Status</h3>
          <div className="chart-wrap">
            <Bar
              options={{
                ...barOpts,
                plugins: { legend: { position: 'bottom', labels: { boxWidth: 12, font: { size: 11 } } } },
              }}
              data={{
                labels: ['Regular', 'Mid Term', 'Supplementary'],
                datasets: [
                  {
                    label: 'With PDF',
                    data: [
                      stats.pdfByType.regular.with,
                      stats.pdfByType.midterm.with,
                      stats.pdfByType.supplementary.with,
                    ],
                    backgroundColor: '#059669',
                    borderRadius: 6,
                    maxBarThickness: 28,
                  },
                  {
                    label: 'Coming Soon',
                    data: [
                      stats.pdfByType.regular.without,
                      stats.pdfByType.midterm.without,
                      stats.pdfByType.supplementary.without,
                    ],
                    backgroundColor: '#c4b5fd',
                    borderRadius: 6,
                    maxBarThickness: 28,
                  },
                ],
              }}
            />
          </div>
        </div>
      </div>

      <div className="panel">
        <h3>📈 Recent Activity</h3>
        {stats.recent.length === 0 ? (
          <div style={{ padding: '8px 0', color: 'var(--text3)' }}>
            No recent papers yet. Add Regular, Mid Term or Supplementary papers from Manage Papers.
          </div>
        ) : (
          stats.recent.map((p) => {
            const tKey = normalizeType(p.type);
            return (
              <div
                key={p.id}
                style={{
                  padding: '10px 0',
                  borderBottom: '1px solid var(--border)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                  flexWrap: 'wrap',
                }}
              >
                <div>
                  <strong>{p.title}</strong>{' '}
                  <small style={{ color: 'var(--text3)' }}>
                    · Sem {p.semester} · {p.year}
                  </small>
                </div>
                <span className={`badge badge-type-${tKey}`}>{TYPE_LABELS[tKey]}</span>
              </div>
            );
          })
        )}
      </div>
    </section>
  );
}
