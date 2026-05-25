// App entry point - wires DOM events, navigation, auth flow, async safety
import { restoreSession, doLogin, doRegister, doLogout, currentUser } from './auth.js';
import { getKey, setKey, rmKey, hasKey, callGroq } from './api.js';
import { state, loadState, saveCfg, refreshAll, renderFraud, renderTxns, renderBudget, exportCSV, clearAll, analyseAndAdd } from './dashboard.js';
import { renderInvestments } from './investments.js';
import { handleOCR, saveOCR, clearOCR } from './ocr.js';
import { initChatbot, sendChat } from './chatbot.js';
import { initSpeech, toggleMic } from './speech.js';
import { showToast, todayISO, passwordStrength, escHtml, validateTransaction } from './utils.js';

// Disable a button during async work to prevent double-submit
async function withButtonGuard(btnId, fn) {
  const btn = document.getElementById(btnId);
  const origText = btn ? btn.textContent : '';
  if (btn) { btn.disabled = true; btn.textContent = 'Working...'; }
  try { return await fn(); }
  finally { if (btn) { btn.disabled = false; btn.textContent = origText; } }
}

function showLogin() { document.getElementById('pg-login').classList.add('on'); document.getElementById('pg-app').classList.remove('on'); }
function showApp() {
  document.getElementById('pg-login').classList.remove('on');
  document.getElementById('pg-app').classList.add('on');
  const u = currentUser;
  if (u) { document.getElementById('uav').textContent = (u.name || 'U')[0].toUpperCase(); document.getElementById('uname').textContent = u.name; document.getElementById('uemail').textContent = u.email; }
  loadState(); refreshAll(); initChatbot(); initSpeech();
  document.getElementById('e-d').value = todayISO();
}

function goTo(id) {
  document.querySelectorAll('.sec').forEach(s => s.classList.remove('on'));
  document.querySelectorAll('.nv').forEach(n => n.classList.remove('on'));
  document.getElementById('sec-' + id)?.classList.add('on');
  document.querySelector(`.nv[data-s="${id}"]`)?.classList.add('on');
  if (id === 'dash') refreshAll(); else if (id === 'fraud') renderFraud(); else if (id === 'txns') renderTxns();
  else if (id === 'budget') renderBudget(); else if (id === 'invest') renderInvestments();
  else if (id === 'settings') renderSettings();
}

function renderSettings() {
  const u = currentUser;
  if (u) { document.getElementById('s-nm').value = u.name || ''; document.getElementById('s-em').value = u.email || ''; }
  document.getElementById('s-bg').value = state.cfg.budget;
  document.getElementById('key-st').innerHTML = hasKey() ? '<span style="color:var(--green)">✓ Key active</span>' : '<span style="color:var(--muted)">No key</span>';
}

window.addEventListener('DOMContentLoaded', () => {
  // Auth tabs
  document.getElementById('tb-si').onclick = () => { document.getElementById('tb-si').classList.add('on'); document.getElementById('tb-rg').classList.remove('on'); document.getElementById('tp-si').classList.add('on'); document.getElementById('tp-rg').classList.remove('on'); };
  document.getElementById('tb-rg').onclick = () => { document.getElementById('tb-rg').classList.add('on'); document.getElementById('tb-si').classList.remove('on'); document.getElementById('tp-rg').classList.add('on'); document.getElementById('tp-si').classList.remove('on'); };
  document.getElementById('go-reg').onclick = e => { e.preventDefault(); document.getElementById('tb-rg').click(); };
  document.getElementById('go-si').onclick = e => { e.preventDefault(); document.getElementById('tb-si').click(); };
  // Password strength
  document.getElementById('rg-p').addEventListener('input', e => { const s = passwordStrength(e.target.value); const f = document.getElementById('pf'); f.style.width = [0, 25, 50, 75, 100][s] + '%'; f.style.background = ['#56647a', '#ff5252', '#ffab40', '#ffab40', '#00e676'][s]; });
  // Login (with button guard)
  document.getElementById('si-btn').onclick = () => withButtonGuard('si-btn', async () => {
    const err = document.getElementById('si-err'); err.classList.remove('on');
    try {
      await doLogin(document.getElementById('si-e').value.trim(), document.getElementById('si-p').value);
      showApp();
    } catch (e) { err.textContent = e.message; err.classList.add('on'); }
  });
  document.getElementById('si-p').onkeydown = e => { if (e.key === 'Enter') document.getElementById('si-btn').click(); };
  // Register (with button guard)
  document.getElementById('rg-btn').onclick = () => withButtonGuard('rg-btn', async () => {
    const err = document.getElementById('rg-err'); err.classList.remove('on');
    const p = document.getElementById('rg-p').value, p2 = document.getElementById('rg-p2').value;
    if (p !== p2) { err.textContent = 'Passwords do not match'; err.classList.add('on'); return; }
    try {
      await doRegister(document.getElementById('rg-n').value, document.getElementById('rg-e').value, p);
      showToast('Account created', '');
      showApp();
    } catch (e) { err.textContent = e.message; err.classList.add('on'); }
  });
  // Navigation
  document.querySelectorAll('.nv[data-s]').forEach(n => n.onclick = () => goTo(n.dataset.s));
  document.getElementById('logout-btn').onclick = () => { doLogout(); showLogin(); showToast('Logged out', ''); };
  // Add expense - with schema validation
  document.getElementById('add-exp-btn').onclick = () => {
    const m = document.getElementById('e-m').value.trim();
    const a = parseFloat(document.getElementById('e-a').value);
    const d = document.getElementById('e-d').value;
    const candidate = { merchant: m, amount: a, date: d, category: document.getElementById('e-c').value };
    const err = validateTransaction(candidate);
    if (err) { showToast('Invalid', err); return; }
    const txn = analyseAndAdd(m, a, candidate.category, d, document.getElementById('e-pm').value, document.getElementById('e-n').value);
    if (txn) {
      const cls = txn.status === 'fraud' ? 'crit' : txn.status === 'warn' ? 'warn' : 'ok';
      document.getElementById('f-out').innerHTML = `<div class="al ${cls}"><div><div class="al-title">Score: ${txn.fraudScore}/100</div><div class="al-desc">${(txn.reasons || []).join(', ')}</div></div></div>`;
      showToast('Saved', 'Score: ' + txn.fraudScore);
      ['e-m', 'e-a', 'e-n'].forEach(x => document.getElementById(x).value = '');
    }
  };
  // OCR
  document.getElementById('ocr-f').onchange = e => { if (e.target.files[0]) handleOCR(e.target.files[0]); };
  document.getElementById('save-ocr').onclick = saveOCR;
  document.getElementById('clr-ocr').onclick = clearOCR;
  // Transactions
  document.getElementById('exp-csv').onclick = exportCSV;
  document.getElementById('clr-all').onclick = clearAll;
  // Chat + Speech
  document.getElementById('send-btn').onclick = sendChat;
  document.getElementById('cin').onkeydown = e => { if (e.key === 'Enter') sendChat(); };
  document.getElementById('mic-btn').onclick = toggleMic;
  // Settings
  document.getElementById('save-cfg').onclick = () => { state.cfg.budget = parseInt(document.getElementById('s-bg').value) || 20000; saveCfg(); refreshAll(); showToast('Saved', ''); };
  document.getElementById('save-key').onclick = () => {
    const k = document.getElementById('api-inp').value.trim();
    if (!k.startsWith('gsk_') || k.length < 20) {
      showToast('Invalid key', 'Must start with gsk_ and be at least 20 chars');
      return;
    }
    setKey(k);
    document.getElementById('api-inp').value = '';
    renderSettings();
    showToast('Key saved', 'Stored in sessionStorage (clears on tab close)');
  };
  document.getElementById('test-key').onclick = () => withButtonGuard('test-key', async () => {
    if (!hasKey()) { showToast('No key', 'Save a key first'); return; }
    const stEl = document.getElementById('key-st');
    if (stEl) stEl.innerHTML = 'Testing... <span class="sp" style="width:10px;height:10px;border-width:2px"></span>';
    try {
      await callGroq('Reply with just the word: OK', 'Reply with just OK.', 10);
      if (stEl) stEl.innerHTML = '<span style="color:var(--green)">✓ Connected to Groq</span>';
      showToast('Connected', 'Groq API is working');
    } catch (e) {
      if (stEl) stEl.innerHTML = '<span style="color:var(--red)">✗ ' + escHtml(e.message) + '</span>';
      showToast('Test failed', e.message);
    }
  });
  document.getElementById('rm-key').onclick = () => { rmKey(); renderSettings(); showToast('Key removed', ''); };
  // Session restore
  if (restoreSession()) { showApp(); } else { showLogin(); }
});
