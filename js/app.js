// App entry point - wires DOM events, navigation, auth flow
import { restoreSession, doLogin, doRegister, doLogout, currentUser } from './auth.js';
import { getKey, setKey, rmKey, hasKey, testKey } from './api.js';
import { state, loadState, saveCfg, refreshAll, renderFraud, renderTxns, renderBudget, exportCSV, clearAll, analyseAndAdd } from './dashboard.js';
import { renderInvestments } from './investments.js';
import { handleOCR, saveOCR, clearOCR } from './ocr.js';
import { initChatbot, sendChat } from './chatbot.js';
import { initSpeech, toggleMic } from './speech.js';
import { showToast, todayISO, passwordStrength, escHtml } from './utils.js';
import { fraudScore, statusTxt, statusCol } from './fraud.js';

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
  // Login
  document.getElementById('si-btn').onclick = async () => { const err = document.getElementById('si-err'); err.classList.remove('on'); try { await doLogin(document.getElementById('si-e').value.trim(), document.getElementById('si-p').value); showApp(); } catch (e) { err.textContent = e.message; err.classList.add('on'); } };
  document.getElementById('si-p').onkeydown = e => { if (e.key === 'Enter') document.getElementById('si-btn').click(); };
  // Register
  document.getElementById('rg-btn').onclick = async () => { const err = document.getElementById('rg-err'); err.classList.remove('on'); const p = document.getElementById('rg-p').value, p2 = document.getElementById('rg-p2').value; if (p !== p2) { err.textContent = 'Passwords do not match'; err.classList.add('on'); return; } try { await doRegister(document.getElementById('rg-n').value, document.getElementById('rg-e').value, p); showToast('Account created', ''); showApp(); } catch (e) { err.textContent = e.message; err.classList.add('on'); } };
  // Navigation
  document.querySelectorAll('.nv[data-s]').forEach(n => n.onclick = () => goTo(n.dataset.s));
  document.getElementById('logout-btn').onclick = () => { doLogout(); showLogin(); showToast('Logged out', ''); };
  // Add expense
  document.getElementById('add-exp-btn').onclick = () => {
    const m = document.getElementById('e-m').value.trim(), a = parseFloat(document.getElementById('e-a').value), d = document.getElementById('e-d').value;
    if (!m || m.length < 2) { showToast('Merchant required', ''); return; } if (!a || a <= 0) { showToast('Invalid amount', ''); return; } if (!d) { showToast('Date required', ''); return; }
    const txn = analyseAndAdd(m, a, document.getElementById('e-c').value, d, document.getElementById('e-pm').value, document.getElementById('e-n').value);
    if (txn) { document.getElementById('f-out').innerHTML = `<div class="al ${txn.status === 'fraud' ? 'crit' : txn.status === 'warn' ? 'warn' : 'ok'}"><div><div class="al-title">Score: ${txn.fraudScore}/100</div><div class="al-desc">${(txn.reasons || []).join(', ')}</div></div></div>`; showToast('Saved', 'Score: ' + txn.fraudScore); ['e-m', 'e-a', 'e-n'].forEach(x => document.getElementById(x).value = ''); }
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
  document.getElementById('save-key').onclick = () => { const k = document.getElementById('api-inp').value.trim(); if (!k.startsWith('gsk_') || k.length < 20) { showToast('Invalid key', 'Must start with gsk_'); return; } setKey(k); document.getElementById('api-inp').value = ''; renderSettings(); showToast('Key saved', ''); };
  document.getElementById('test-key').onclick = async () => { if (!hasKey()) { showToast('No key', ''); return; } document.getElementById('key-st').innerHTML = 'Testing...'; try { await testKey(); document.getElementById('key-st').innerHTML = '<span style="color:var(--green)">✓ Connected</span>'; showToast('Connected', ''); } catch (e) { document.getElementById('key-st').innerHTML = '<span style="color:var(--red)">✗ ' + escHtml(e.message) + '</span>'; } };
  document.getElementById('rm-key').onclick = () => { rmKey(); renderSettings(); showToast('Key removed', ''); };
  // Session restore
  if (restoreSession()) { showApp(); } else { showLogin(); }
});
