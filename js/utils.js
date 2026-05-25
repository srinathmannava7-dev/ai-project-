// Utility functions: toast queue, loading, formatting, validation, schema checks
const toastQueue = [];
let toastShowing = false;

export function showToast(title, sub = '') {
  toastQueue.push({ title, sub });
  if (!toastShowing) processToastQueue();
}

function processToastQueue() {
  if (!toastQueue.length) { toastShowing = false; return; }
  toastShowing = true;
  const { title, sub } = toastQueue.shift();
  const el = document.getElementById('toast');
  if (!el) { toastShowing = false; return; }
  document.getElementById('t-title').textContent = title;
  document.getElementById('t-sub').textContent = sub;
  el.classList.add('on');
  setTimeout(() => {
    el.classList.remove('on');
    setTimeout(processToastQueue, 250);
  }, 3000);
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
export function escHtml(s) { return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;'); }

// RFC-aligned email validation (stricter than basic regex)
export function validateEmail(e) {
  if (!e || typeof e !== 'string') return false;
  if (e.length > 254) return false;
  const re = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
  if (!re.test(e)) return false;
  const parts = e.split('@');
  if (parts[0].length > 64) return false;
  return true;
}

// Transaction schema validator - rejects malformed input before storage
export function validateTransaction(t) {
  if (!t || typeof t !== 'object') return 'Invalid transaction';
  if (!t.merchant || typeof t.merchant !== 'string' || t.merchant.trim().length < 2) return 'Merchant name too short';
  if (t.merchant.length > 100) return 'Merchant name too long';
  const amt = Number(t.amount);
  if (!isFinite(amt) || amt <= 0) return 'Invalid amount';
  if (amt > 10000000) return 'Amount exceeds limit (1 crore)';
  if (!t.date || !/^\d{4}-\d{2}-\d{2}$/.test(t.date)) return 'Invalid date format';
  const validCats = ['Food', 'Travel', 'Shopping', 'Bills', 'Health', 'Entertainment', 'Education', 'Other'];
  if (t.category && !validCats.includes(t.category)) return 'Invalid category';
  return null; // valid
}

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
