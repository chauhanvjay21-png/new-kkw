export const LOGO_URL = 'https://agri.kkwagh.edu.in/assets/front_end/images/logo.png';

export const COURSE_LABELS = {
  bsc_hons_agri: 'B.Sc (Hons) Agriculture',
  bsc_hons_abm: 'B.Sc (Hons) ABM',
  bsc_hons_horti: 'B.Sc (Hons) Horticulture',
  btech_agri_engg: 'B.Tech Agril. Engineering',
  btech_biotech: 'B.Tech Biotechnology',
  btech_food: 'B.Tech Food Technology',
};

export const COURSE_LIST = Object.entries(COURSE_LABELS).map(([value, label]) => ({
  value,
  label,
}));

export const TYPE_LABELS = {
  regular: 'Regular',
  midterm: 'Mid Term',
  supplementary: 'Supplementary',
};

export const TYPE_HINTS = {
  regular: 'Showing regular end-semester papers. Switch tabs to manage Mid Term or Supplementary material.',
  midterm: 'Showing Mid Term papers. Use the tabs above to switch category.',
  supplementary: 'Showing Supplementary papers. Use the tabs above to switch category.',
};

export const CHART_COLORS = [
  '#6d28d9',
  '#0ea5e9',
  '#059669',
  '#d97706',
  '#dc2626',
  '#8b5cf6',
  '#ec4899',
  '#14b8a6',
];

export function normalizeType(t) {
  const v = String(t || 'regular').toLowerCase().trim();
  if (v === 'midterm' || v === 'mid term' || v === 'mid-term' || v === 'mid') return 'midterm';
  if (v === 'supplementary' || v === 'supplement' || v === 'supp') return 'supplementary';
  return 'regular';
}

export function getDrivePreviewUrl(url) {
  if (!url) return null;
  const m = url.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
  if (m) return `https://drive.google.com/file/d/${m[1]}/preview`;
  if (url.toLowerCase().endsWith('.pdf')) return url;
  return null;
}
