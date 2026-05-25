// Dashboard: state management, KPI rendering, charts, transactions list, fraud page, budget
import { LS } from './storage.js';
import { fraudScore, statusLbl, statusTxt, statusCol } from './fraud.js';
import { showToast, fmtINR, todayISO, escHtml } from './utils.js';

export const state = { transactions: [], cfg: { budget: 20000 } };
const charts = {};
const CAT_COL = { Food: '#00e676', Shopping: '#448aff', Travel: '#ffab40', Bills: '#ce93d8', Health: '#ff5252', Entertainment: '#f48fb1', Education: '#4dd0e1', Other: '#546e7a' };

export function loadState() { state.transactions = LS.get('pfm_txns', []); state.cfg = LS.get('pfm_cfg', { budget: 20000 }); }
export function saveTxns() { LS.set('pfm_txns', state.transactions); }
export function saveCfg() { LS.set('pfm_cfg', state.cfg); }

export function addTxn(t) {
  const dup = state.transactions.find(x => x.merchant === t.merchant && Number(x.amount) === Number(t.amount) && x.date === t.date);
  if (dup) { showToast('Duplicate', 'Same merchant+amount+date'); return false; }
  state.transactions.unshift(t); saveTxns(); refreshAll(); return true;
}
export function delTxn(i) { state.transactions.splice(i, 1); saveTxns(); refreshAll(); showToast('Deleted', ''); }
export function clearAll() { if (!confirm('Delete ALL?')) return; state.transactions = []; saveTxns(); refreshAll(); showToast('Cleared', ''); }
export function exportCSV() {
  if (!state.transactions.length) { showToast('No data', ''); return; }
  const h = 'Date,Merchant,Category,Amount,Method,FraudScore,Status';
  const rows = state.transactions.map(t => [t.date, `"${t.merchant}"`, t.category, t.amount, t.method || '', t.fraudScore, t.status].join(','));
  const b = new Blob([h + '\n' + rows.join('\n')], { type: 'text/csv' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = 'finance_' + todayISO() + '.csv'; a.click();
  showToast('Exported', state.transactions.length + ' rows');
}

export function refreshAll() { renderDash(); updateBadge(); }
function updateBadge() { const n = state.transactions.filter(t => t.status === 'fraud' || t.status === 'warn').length; const fb = document.getElementById('fb'); fb.textContent = n; fb.classList.toggle('show', n > 0); }

function renderDash() {
  const tx = state.transactions; const total = tx.reduce((s, t) => s + Number(t.amount || 0), 0);
  const mo = todayISO().slice(0, 7); const mSpent = tx.filter(t => (t.date || '').startsWith(mo)).reduce((s, t) => s + Number(t.amount || 0), 0);
  const fc = tx.filter(t => t.status === 'fraud').length, wc = tx.filter(t => t.status === 'warn').length;
  const avg = tx.length ? Math.round(tx.reduce((s, t) => s + (t.fraudScore || 0), 0) / tx.length) : 0;
  const rem = state.cfg.budget - mSpent;
  document.getElementById('kg').innerHTML = `<div class="kp"><div class="kl">Total</div><div class="kv" style="color:var(--green)">₹${fmtINR(total)}</div><div class="ks">${tx.length} txns</div></div><div class="kp"><div class="kl">This Month</div><div class="kv">₹${fmtINR(mSpent)}</div><div class="ks">₹${fmtINR(Math.abs(rem))} ${rem < 0 ? 'over' : 'left'}</div></div><div class="kp"><div class="kl">Alerts</div><div class="kv" style="color:${statusCol(fc > 0 ? 70 : wc > 0 ? 40 : 0)}">${fc + wc}</div><div class="ks">${fc} critical</div></div><div class="kp"><div class="kl">Risk</div><div class="kv" style="color:${statusCol(avg)}">${avg}</div><div class="ks">${avg >= 60 ? 'High' : avg >= 35 ? 'Med' : 'Low'}</div></div>`;
  document.getElementById('d-txn').innerHTML = tx.length ? tx.slice(0, 5).map(t => `<tr><td>${escHtml(t.merchant)}</td><td><span class="dot" style="background:${CAT_COL[t.category] || '#888'}"></span>${t.category}</td><td>₹${fmtINR(t.amount)}</td><td><span class="chip ${t.status}">${statusTxt(t.fraudScore)}</span></td></tr>`).join('') : '<tr><td colspan="4" style="text-align:center;color:var(--muted);padding:1.5rem">No transactions</td></tr>';
  const al = tx.filter(t => t.status !== 'safe').slice(0, 3);
  document.getElementById('d-alerts').innerHTML = al.length ? al.map(t => `<div class="al ${t.status === 'fraud' ? 'crit' : 'warn'}"><div><div class="al-title">₹${fmtINR(t.amount)} — ${escHtml(t.merchant)}</div><div class="al-desc">${(t.reasons || [])[0] || 'Flagged'}</div></div></div>`).join('') : '<div class="al ok"><div class="al-title">All Clear</div></div>';
  drawSpend(tx); drawCat(tx);
}

function drawSpend(tx) {
  if (charts.spend) charts.spend.destroy(); const c = document.getElementById('c-spend'); if (!c) return;
  const labels = [], data = []; for (let i = 6; i >= 0; i--) { const d2 = new Date(); d2.setDate(d2.getDate() - i); const iso = d2.toISOString().split('T')[0]; labels.push(d2.toLocaleDateString('en-IN', { weekday: 'short' })); data.push(tx.filter(t => t.date === iso).reduce((s, t) => s + Number(t.amount || 0), 0)); }
  charts.spend = new Chart(c, { type: 'line', data: { labels, datasets: [{ data, borderColor: '#00e676', backgroundColor: 'rgba(0,230,118,.08)', fill: true, tension: .4 }] }, options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { x: { ticks: { color: '#56647a', font: { size: 9 } }, grid: { color: 'rgba(255,255,255,.03)' } }, y: { ticks: { color: '#56647a', font: { size: 9 } }, grid: { color: 'rgba(255,255,255,.03)' } } } } });
}
function drawCat(tx) {
  if (charts.cat) charts.cat.destroy(); const c = document.getElementById('c-cat'); if (!c) return;
  const cats = Object.keys(CAT_COL); const data = cats.map(ct => tx.filter(t => t.category === ct).reduce((s, t) => s + Number(t.amount || 0), 0));
  if (!data.some(v => v > 0)) return;
  charts.cat = new Chart(c, { type: 'doughnut', data: { labels: cats, datasets: [{ data, backgroundColor: cats.map(x => CAT_COL[x]), borderWidth: 0 }] }, options: { responsive: true, maintainAspectRatio: false, cutout: '62%', plugins: { legend: { position: 'bottom', labels: { color: '#cdd5e0', boxWidth: 9, font: { size: 9 } } } } } });
}

// Fraud page
export function renderFraud() {
  const tx = state.transactions;
  document.getElementById('fc-c').textContent = tx.filter(t => t.status === 'fraud').length;
  document.getElementById('fc-w').textContent = tx.filter(t => t.status === 'warn').length;
  document.getElementById('fc-s').textContent = tx.filter(t => t.status === 'safe').length;
  const al = tx.filter(t => t.status !== 'safe').slice(0, 8);
  document.getElementById('f-alerts').innerHTML = al.length ? al.map(t => `<div class="al ${t.status === 'fraud' ? 'crit' : 'warn'}"><div style="flex:1"><div class="al-title">₹${fmtINR(t.amount)} — ${escHtml(t.merchant)}</div><div class="al-desc">Score: ${t.fraudScore}/100 · ${(t.reasons || []).join(', ')}</div></div></div>`).join('') : '<div class="al ok"><div class="al-title">No alerts</div></div>';
}

// Transactions list
export function renderTxns() {
  document.getElementById('txn-c').textContent = state.transactions.length;
  document.getElementById('all-txn').innerHTML = state.transactions.length ? state.transactions.map((t, i) => `<tr><td>${t.date}</td><td>${escHtml(t.merchant)}</td><td><span class="dot" style="background:${CAT_COL[t.category] || '#888'}"></span>${t.category}</td><td>₹${fmtINR(t.amount)}</td><td>${t.method || '-'}</td><td style="color:${statusCol(t.fraudScore)}">${t.fraudScore}/100</td><td><span class="chip ${t.status}">${statusTxt(t.fraudScore)}</span></td><td><button onclick="window._delTxn(${i})" style="background:none;border:none;color:var(--dim);cursor:pointer">✕</button></td></tr>`).join('') : '<tr><td colspan="8" style="text-align:center;color:var(--muted);padding:1.5rem">No transactions</td></tr>';
}

// Budget
export function renderBudget() {
  const bg = state.cfg.budget || 20000; const cats = ['Food', 'Shopping', 'Travel', 'Bills', 'Health', 'Entertainment', 'Education'];
  const alloc = { Food: .20, Shopping: .15, Travel: .10, Bills: .20, Health: .10, Entertainment: .10, Education: .15 };
  const mo = todayISO().slice(0, 7); const spent = {};
  state.transactions.filter(t => (t.date || '').startsWith(mo)).forEach(t => { spent[t.category] = (spent[t.category] || 0) + Number(t.amount || 0); });
  document.getElementById('blist').innerHTML = cats.map(c => { const b = Math.round(bg * alloc[c]); const s = spent[c] || 0; const p = b ? Math.min(100, s / b * 100) : 0; const col = p >= 100 ? 'var(--red)' : p >= 80 ? 'var(--amber)' : 'var(--green)'; return `<div style="margin-bottom:.6rem"><div style="display:flex;justify-content:space-between;font-size:.76rem"><span>${c}</span><span style="color:${col}">₹${fmtINR(s)} / ₹${fmtINR(b)}</span></div><div style="height:4px;background:rgba(255,255,255,.05);border-radius:99px;overflow:hidden;margin-top:.2rem"><div style="height:100%;width:${p}%;background:${col};border-radius:99px"></div></div></div>`; }).join('');
  if (charts.bgt) charts.bgt.destroy(); const ctx = document.getElementById('c-bgt');
  if (ctx) charts.bgt = new Chart(ctx, { type: 'bar', data: { labels: cats, datasets: [{ label: 'Budget', data: cats.map(c => Math.round(bg * alloc[c])), backgroundColor: 'rgba(68,138,255,.3)' }, { label: 'Spent', data: cats.map(c => spent[c] || 0), backgroundColor: 'rgba(0,230,118,.5)' }] }, options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { labels: { color: '#cdd5e0', font: { size: 9 } } } }, scales: { x: { ticks: { color: '#56647a', font: { size: 9 } }, grid: { display: false } }, y: { ticks: { color: '#56647a', font: { size: 9 } }, grid: { color: 'rgba(255,255,255,.03)' } } } } });
  const top = Object.entries(spent).sort((a, b) => b[1] - a[1])[0];
  document.getElementById('btips').innerHTML = top ? `<div class="infobox info">Top: <b>${top[0]}</b> ₹${fmtINR(top[1])}. Cut 15% to save ₹${fmtINR(Math.round(top[1] * .15))}/mo.</div>` : '<div class="infobox info">Add transactions for tips.</div>';
}

// Add expense helper
export function analyseAndAdd(merchant, amount, category, date, method, notes) {
  const txn = { id: Date.now(), merchant, amount, category, date, method, notes };
  const { score, reasons } = fraudScore(txn, state.transactions);
  txn.fraudScore = score; txn.reasons = reasons; txn.status = statusLbl(score);
  return addTxn(txn) ? txn : null;
}

// Expose for inline onclick
window._delTxn = delTxn;
