// App entry point. Wires up DOM events for login, navigation, expense form, OCR, settings, etc.
import { restoreSession, doLogin, doRegister, doLogout, getCurrentUser } from './auth.js';
import { getApiKey, setApiKey, removeApiKey, hasValidApiKey, testApiKey } from './api.js';
import {
  state, loadState, saveCfg, refreshAll,
  renderFraudPage, renderBudget, renderInvestments,
  exportCSV, clearAllTransactions, analyseAndAddExpense
} from './dashboard.js';
import { handleOCRFile, saveOcrTransaction, clearOcrPreview } from './ocr.js';
import { initChatbot, sendChatMessage } from './chatbot.js';
import { showToast, $, todayISO, passwordStrength, validateEmail, validatePassword } from './utils.js';

window.addEventListener('DOMContentLoaded', () => {
  const dateInput = document.getElementById('e-d');
  if (dateInput) dateInput.value = todayISO();

  if (restoreSession()) {
    enterApp();
  } else {
    showLogin();
  }

  attachLoginEvents();
  attachAppEvents();
});

// =================================================================
// VIEW SWITCH
// =================================================================
function showLogin() {
  document.getElementById('pg-login').classList.add('on');
  document.getElementById('pg-app').classList.remove('on');
}

function enterApp() {
  document.getElementById('pg-login').classList.remove('on');
  document.getElementById('pg-app').classList.add('on');
  loadState();
  refreshAll();
  initChatbot();

  const user = getCurrentUser();
  if (user) {
    const uav = document.getElementById('uav'); if (uav) uav.textContent = (user.name || 'U').charAt(0).toUpperCase();
    const un = document.getElementById('uname'); if (un) un.textContent = user.name || '-';
    const ue = document.getElementById('uemail'); if (ue) ue.textContent = user.email || '-';
    const sNm = document.getElementById('s-nm'); if (sNm) sNm.value = user.name || '';
    const sEm = document.getElementById('s-em'); if (sEm) sEm.value = user.email || '';
    const sBg = document.getElementById('s-bg'); if (sBg) sBg.value = state.cfg.budget;
  }
  refreshApiKeyStatus();
}

// =================================================================
// LOGIN PAGE
// =================================================================
function attachLoginEvents() {
  const tbSi = document.getElementById('tb-si');
  const tbRg = document.getElementById('tb-rg');
  const tpSi = document.getElementById('tp-si');
  const tpRg = document.getElementById('tp-rg');

  function showSignIn() {
    tbSi?.classList.add('on'); tbRg?.classList.remove('on');
    tpSi?.classList.add('on'); tpRg?.classList.remove('on');
  }
  function showRegister() {
    tbRg?.classList.add('on'); tbSi?.classList.remove('on');
    tpRg?.classList.add('on'); tpSi?.classList.remove('on');
  }
  tbSi?.addEventListener('click', showSignIn);
  tbRg?.addEventListener('click', showRegister);
  document.getElementById('switch-to-reg')?.addEventListener('click', e => { e.preventDefault(); showRegister(); });
  document.getElementById('switch-to-si')?.addEventListener('click', e => { e.preventDefault(); showSignIn(); });

  // Password strength meter
  const rgP = document.getElementById('rg-p');
  const fill = document.getElementById('pstr-fill');
  rgP?.addEventListener('input', e => {
    const s = passwordStrength(e.target.value);
    const widths = ['0%', '25%', '50%', '75%', '100%'];
    const colors = ['#56647a', '#ff5252', '#ffab40', '#ffab40', '#00e676'];
    if (fill) {
      fill.style.width = widths[s];
      fill.style.background = colors[s];
    }
  });

  // Sign in
  document.getElementById('si-btn')?.addEventListener('click', async () => {
    const errEl = document.getElementById('si-gen-err');
    if (errEl) { errEl.classList.remove('on'); errEl.textContent = ''; }
    const email = document.getElementById('si-e').value.trim();
    const pwd = document.getElementById('si-p').value;
    try {
      await doLogin(email, pwd);
      showToast('success', 'Welcome back', '');
      enterApp();
    } catch (err) {
      if (errEl) { errEl.classList.add('on'); errEl.textContent = err.message; }
    }
  });

  // Register
  document.getElementById('rg-btn')?.addEventListener('click', async () => {
    const errEl = document.getElementById('rg-gen-err');
    if (errEl) { errEl.classList.remove('on'); errEl.textContent = ''; }
    const name = document.getElementById('rg-n').value.trim();
    const email = document.getElementById('rg-e').value.trim();
    const pwd = document.getElementById('rg-p').value;
    const pwd2 = document.getElementById('rg-p2').value;
    try {
      if (pwd !== pwd2) throw new Error('Passwords do not match');
      await doRegister(name, email, pwd);
      showToast('success', 'Account created', 'Welcome!');
      enterApp();
    } catch (err) {
      if (errEl) { errEl.classList.add('on'); errEl.textContent = err.message; }
    }
  });

  // Enter key on form fields
  document.getElementById('si-p')?.addEventListener('keydown', e => { if (e.key === 'Enter') document.getElementById('si-btn')?.click(); });
  document.getElementById('rg-p2')?.addEventListener('keydown', e => { if (e.key === 'Enter') document.getElementById('rg-btn')?.click(); });
}

// =================================================================
// APP EVENTS
// =================================================================
function attachAppEvents() {
  // Sidebar navigation
  document.querySelectorAll('.nv[data-section]').forEach(nv => {
    nv.addEventListener('click', () => goToSection(nv.dataset.section, nv));
  });

  // Logout
  document.getElementById('logout-btn')?.addEventListener('click', () => {
    doLogout();
    showLogin();
    showToast('info', 'Logged out', '');
  });

  // Add expense
  document.getElementById('save-expense-btn')?.addEventListener('click', () => {
    const merchant = document.getElementById('e-m').value.trim();
    const amount = parseFloat(document.getElementById('e-a').value);
    const category = document.getElementById('e-c').value;
    const date = document.getElementById('e-d').value;
    const method = document.getElementById('e-pm').value;
    const notes = document.getElementById('e-n')?.value || '';

    if (!merchant || merchant.length < 2) { showToast('warn', 'Merchant required', ''); return; }
    if (!amount || amount <= 0) { showToast('warn', 'Invalid amount', ''); return; }
    if (!date) { showToast('warn', 'Date required', ''); return; }

    const txn = analyseAndAddExpense({ merchant, amount, category, date, method, notes });
    if (!txn) return; // duplicate

    const out = document.getElementById('f-out');
    if (out) {
      const cls = txn.status === 'fraud' ? 'crit' : txn.status === 'warn' ? 'warn' : 'ok';
      out.innerHTML = `<div class="al ${cls}"><div class="al-ico">${txn.status === 'fraud' ? '!' : txn.status === 'warn' ? '?' : '✓'}</div><div><div class="al-title">Score: ${txn.fraudScore}/100</div><div class="al-desc">${(txn.reasons || []).join(', ')}</div></div></div>`;
    }
    showToast('success', 'Saved', `Score: ${txn.fraudScore}`);
    document.getElementById('e-m').value = '';
    document.getElementById('e-a').value = '';
    if (document.getElementById('e-n')) document.getElementById('e-n').value = '';
  });

  // Transactions actions
  document.getElementById('export-csv-btn')?.addEventListener('click', exportCSV);
  document.getElementById('clear-all-btn')?.addEventListener('click', clearAllTransactions);

  // OCR
  const ocrInput = document.getElementById('ocr-f');
  ocrInput?.addEventListener('change', e => {
    if (e.target.files && e.target.files[0]) handleOCRFile(e.target.files[0]);
  });
  document.getElementById('save-ocr')?.addEventListener('click', saveOcrTransaction);
  document.getElementById('clear-ocr')?.addEventListener('click', clearOcrPreview);

  // Drag & drop on the upload zone
  const dz = document.getElementById('dz');
  if (dz) {
    ['dragenter', 'dragover'].forEach(ev => dz.addEventListener(ev, e => { e.preventDefault(); dz.classList.add('drag'); }));
    ['dragleave', 'drop'].forEach(ev => dz.addEventListener(ev, e => { e.preventDefault(); dz.classList.remove('drag'); }));
    dz.addEventListener('drop', e => {
      const f = e.dataTransfer?.files?.[0];
      if (f) handleOCRFile(f);
    });
  }

  // Chatbot
  document.getElementById('send-chat-btn')?.addEventListener('click', () => {
    const inp = document.getElementById('cin');
    if (inp) sendChatMessage(inp.value);
  });
  document.getElementById('cin')?.addEventListener('keydown', e => {
    if (e.key === 'Enter') {
      const inp = e.target;
      sendChatMessage(inp.value);
    }
  });

  // Settings: profile/budget
  document.getElementById('save-cfg-btn')?.addEventListener('click', () => {
    const bg = parseInt(document.getElementById('s-bg').value, 10) || 20000;
    state.cfg.budget = bg;
    saveCfg();
    refreshAll();
    showToast('success', 'Settings saved', '');
  });

  // Settings: API key
  document.getElementById('save-api-key')?.addEventListener('click', () => {
    const key = document.getElementById('api-key-input').value.trim();
    if (!key.startsWith('gsk_') || key.length < 20) {
      showToast('warn', 'Invalid key', 'Must start with gsk_ and be at least 20 chars');
      return;
    }
    setApiKey(key);
    showToast('success', 'Key saved', 'Stored in sessionStorage');
    document.getElementById('api-key-input').value = '';
    refreshApiKeyStatus();
  });
  document.getElementById('test-api-key')?.addEventListener('click', async () => {
    if (!hasValidApiKey()) { showToast('warn', 'No key', 'Save a key first'); return; }
    const status = document.getElementById('api-key-status');
    if (status) status.innerHTML = 'Testing... <span class="sp"></span>';
    try {
      await testApiKey();
      showToast('success', 'API working', 'Groq connected');
      if (status) status.innerHTML = '<span style="color:var(--green);">✓ Groq API key works</span>';
    } catch (err) {
      showToast('error', 'API failed', err.message);
      if (status) status.innerHTML = `<span style="color:var(--red);">× ${escapeHtml(err.message)}</span>`;
    }
  });
  document.getElementById('remove-api-key')?.addEventListener('click', () => {
    removeApiKey();
    showToast('info', 'Key removed', '');
    refreshApiKeyStatus();
  });
}

function goToSection(id, navEl) {
  document.querySelectorAll('.sec').forEach(s => s.classList.remove('on'));
  document.querySelectorAll('.nv').forEach(n => n.classList.remove('on'));
  document.getElementById('sec-' + id)?.classList.add('on');
  if (navEl) navEl.classList.add('on');

  if (id === 'dash') refreshAll();
  else if (id === 'fraud') renderFraudPage();
  else if (id === 'budget') renderBudget();
  else if (id === 'invest') renderInvestments();
  else if (id === 'settings') refreshApiKeyStatus();
}

function refreshApiKeyStatus() {
  const status = document.getElementById('api-key-status');
  if (!status) return;
  if (hasValidApiKey()) {
    status.innerHTML = '<span style="color:var(--green);">✓ Key active (sessionStorage)</span>';
  } else {
    status.innerHTML = '<span style="color:var(--muted);">No key set - chatbot and OCR parsing will use local fallback</span>';
  }
}

function escapeHtml(str) {
  if (str == null) return '';
  return String(str)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
