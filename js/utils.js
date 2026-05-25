// Utility functions: toast, loading, formatting, validation
let toastTmr;
export function showToast(title, sub = '') {
  const el = document.getElementById('toast');
  document.getElementById('t-title').textContent = title;
  document.getElementById('t-sub').textContent = sub;
  el.classList.add('on');
  clearTimeout(toastTmr);
  toastTmr = setTimeout(() => el.classList.remove('on'), 3500);
}

export function showLoading(t = 'Processing...') {
  const o = document.getElementById('global-loading');
  document.getElementById('loading-text').textContent = t;
  o.style.display = 'flex';
}

export function hideLoading() {
  document.getElementById('global-loading').style.display = 'none';
}

export function safeJSON(s, d = null) {
  if (!s) return d;
  try {
    let c = String(s).replace(/```json\s*|\s*```/gi, '').trim();
    const i = c.indexOf('{'), j = c.lastIndexOf('}');
    if (i >= 0 && j > i) c = c.slice(i, j + 1);
    return JSON.parse(c);
  } catch { return d; }
}

export function todayISO() { return new Date().toISOString().split('T')[0]; }
export function fmtINR(n) { return Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 }); }
export function escHtml(s) { return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
export function validateEmail(e) { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e); }

export function validatePassword(p) {
  if (!p || p.length < 8) return 'Min 8 characters';
  if (!/[A-Z]/.test(p)) return 'Need 1 uppercase';
  if (!/[0-9]/.test(p)) return 'Need 1 number';
  if (!/[^A-Za-z0-9]/.test(p)) return 'Need 1 special char';
  return null;
}

export function passwordStrength(p) {
  let s = 0;
  if (p && p.length >= 8) s++;
  if (/[A-Z]/.test(p)) s++;
  if (/[0-9]/.test(p)) s++;
  if (/[^A-Za-z0-9]/.test(p)) s++;
  return s;
}
