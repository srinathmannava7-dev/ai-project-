// Generic UI helpers: toasts, loading overlay, JSON parsing, validation
let toastTimer;
export function showToast(type, title, sub = '') {
  const icons = { success: '✓', warn: '!', info: 'i', error: '×' };
  const tio = document.getElementById('tio');
  const tt = document.getElementById('tt');
  const ts = document.getElementById('ts');
  if (tio) tio.textContent = icons[type] || '✓';
  if (tt) tt.textContent = title;
  if (ts) ts.textContent = sub;
  const el = document.getElementById('toast');
  if (el) {
    el.classList.add('on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('on'), 3600);
  }
}

let loadingCount = 0;
export function showLoading(text = 'Processing...') {
  const overlay = document.getElementById('global-loading');
  const txt = document.getElementById('loading-text');
  if (overlay) {
    if (txt) txt.textContent = text;
    overlay.style.display = 'flex';
    loadingCount++;
  }
}
export function hideLoading() {
  loadingCount = Math.max(0, loadingCount - 1);
  if (loadingCount === 0) {
    const overlay = document.getElementById('global-loading');
    if (overlay) overlay.style.display = 'none';
  }
}

// Strip markdown code fences and parse JSON safely
export function safeJsonParse(str, fallback = null) {
  if (!str) return fallback;
  try {
    let cleaned = String(str).replace(/```json\s*|\s*```/gi, '').trim();
    // Find the first { and last } to extract JSON object only
    const first = cleaned.indexOf('{');
    const last = cleaned.lastIndexOf('}');
    if (first !== -1 && last !== -1 && last > first) {
      cleaned = cleaned.slice(first, last + 1);
    }
    return JSON.parse(cleaned);
  } catch (e) {
    console.warn('safeJsonParse failed:', e.message);
    return fallback;
  }
}

export function validatePassword(pwd) {
  if (!pwd || pwd.length < 8) return { ok: false, reason: 'At least 8 characters' };
  if (!/[A-Z]/.test(pwd)) return { ok: false, reason: 'Need 1 uppercase letter' };
  if (!/[0-9]/.test(pwd)) return { ok: false, reason: 'Need 1 number' };
  if (!/[^A-Za-z0-9]/.test(pwd)) return { ok: false, reason: 'Need 1 special character' };
  return { ok: true };
}

export function validateEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email || '');
}

export function passwordStrength(pwd) {
  let s = 0;
  if (!pwd) return 0;
  if (pwd.length >= 8) s++;
  if (/[A-Z]/.test(pwd)) s++;
  if (/[0-9]/.test(pwd)) s++;
  if (/[^A-Za-z0-9]/.test(pwd)) s++;
  return s; // 0..4
}

export function $(sel) {
  if (sel.startsWith('#')) return document.getElementById(sel.slice(1));
  return document.querySelector(sel);
}

export function formatINR(n) {
  const num = Number(n) || 0;
  return num.toLocaleString('en-IN', { maximumFractionDigits: 2 });
}

export function todayISO() {
  return new Date().toISOString().split('T')[0];
}
