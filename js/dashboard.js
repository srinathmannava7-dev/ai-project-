// Transaction store + dashboard, transactions list, fraud page, budget, investment rendering.
import { Storage } from './storage.js';
import { fraudScore, getStatusLabel, getStatusText, getScoreColor } from './fraud.js';
import { showToast, formatINR, todayISO } from './utils.js';

export const state = {
  transactions: [],
  cfg: { budget: 20000 }
};

const charts = {};

const CATEGORY_COLORS = {
  Food: '#00e676', Shopping: '#448aff', Travel: '#ffab40',
  Bills: '#ce93d8', Health: '#ff5252', Entertainment: '#f48fb1',
  Education: '#4dd0e1', Other: '#56647a'
};

export function loadState() {
  state.transactions = Storage.local.get('pfm_txns', []);
  state.cfg = Storage.local.get('pfm_cfg', { budget: 20000 });
}
export function saveTransactions() {
  Storage.local.set('pfm_txns', state.transactions);
}
export function saveCfg() {
  Storage.local.set('pfm_cfg', state.cfg);
}
export function addTransaction(txn) {
  // Duplicate check: same merchant + amount + date
  const dup = state.transactions.find(t =>
    t.merchant === txn.merchant && Number(t.amount) === Number(txn.amount) && t.date === txn.date
  );
  if (dup) {
    showToast('warn', 'Duplicate detected', 'Same merchant, amount and date already exists');
    return false;
  }
  state.transactions.unshift(txn);
  saveTransactions();
  refreshAll();
  return true;
}
export function deleteTransaction(idx) {
  if (idx < 0 || idx >= state.transactions.length) return;
  state.transactions.splice(idx, 1);
  saveTransactions();
  refreshAll();
  showToast('info', 'Deleted', '');
}
export function clearAllTransactions() {
  if (!confirm('Delete all transactions? This cannot be undone.')) return;
  state.transactions = [];
  saveTransactions();
  refreshAll();
  showToast('info', 'All cleared', '');
}
export function exportCSV() {
  if (!state.transactions.length) {
    showToast('warn', 'No data', 'Add some transactions first');
    return;
  }
  const header = 'Date,Merchant,Category,Amount,Method,FraudScore,Reasons,Status';
  const rows = state.transactions.map(t =>
    [t.date, `"${t.merchant}"`, t.category, t.amount, t.method || '', t.fraudScore,
     `"${(t.reasons || []).join('; ')}"`, t.status].join(',')
  );
  const blob = new Blob([header + '\n' + rows.join('\n')], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = `pfm_transactions_${todayISO()}.csv`;
  a.click();
  URL.revokeObjectURL(url);
  showToast('success', 'Exported', `${state.transactions.length} rows`);
}

export function refreshAll() {
  renderDashboard();
  renderTransactionsList();
  updateFraudBadge();
}

function updateFraudBadge() {
  const n = state.transactions.filter(t => t.status === 'fraud' || t.status === 'warn').length;
  const fb = document.getElementById('fb');
  if (fb) {
    if (n > 0) { fb.textContent = n; fb.classList.add('on'); }
    else { fb.classList.remove('on'); }
  }
}

// ----------- DASHBOARD -----------
function renderDashboard() {
  const tx = state.transactions;
  const total = tx.reduce((s, t) => s + Number(t.amount || 0), 0);
  const tm = todayISO().slice(0, 7);
  const monthSpent = tx.filter(t => (t.date || '').startsWith(tm))
                       .reduce((s, t) => s + Number(t.amount || 0), 0);
  const fc = tx.filter(t => t.status === 'fraud').length;
  const wc = tx.filter(t => t.status === 'warn').length;
  const avgScore = tx.length ? Math.round(tx.reduce((s, t) => s + (t.fraudScore || 0), 0) / tx.length) : 0;
  const budget = state.cfg.budget || 0;
  const remaining = budget - monthSpent;

  const kg = document.getElementById('kg');
  if (kg) {
    kg.innerHTML = `
      <div class="kp"><div class="ki">Rs</div><div class="kl">Total Tracked</div><div class="kv">Rs ${formatINR(total)}</div><div class="ks">${tx.length} txns</div></div>
      <div class="kp"><div class="ki">M</div><div class="kl">This Month</div><div class="kv">Rs ${formatINR(monthSpent)}</div><div class="ks ${remaining < 0 ? 'dn' : 'up'}">${remaining < 0 ? 'Over by Rs ' + formatINR(Math.abs(remaining)) : 'Rs ' + formatINR(remaining) + ' left'}</div></div>
      <div class="kp"><div class="ki">!</div><div class="kl">Fraud Alerts</div><div class="kv" style="color:${fc > 0 ? 'var(--red)' : wc > 0 ? 'var(--amber)' : 'var(--green)'}">${fc + wc}</div><div class="ks">${fc} critical, ${wc} warnings</div></div>
      <div class="kp"><div class="ki">#</div><div class="kl">Avg Risk</div><div class="kv" style="color:${getScoreColor(avgScore)}">${avgScore}</div><div class="ks">${avgScore >= 60 ? 'High' : avgScore >= 35 ? 'Medium' : 'Low'} risk</div></div>
    `;
  }

  const dTxn = document.getElementById('d-txn');
  if (dTxn) {
    if (!tx.length) {
      dTxn.innerHTML = '<tr class="empty-row"><td colspan="4">No transactions yet. Add one to get started.</td></tr>';
    } else {
      dTxn.innerHTML = tx.slice(0, 5).map(t =>
        `<tr><td>${escapeHtml(t.merchant)}</td><td><span class="dot" style="background:${CATEGORY_COLORS[t.category] || '#888'}"></span>${t.category}</td><td>Rs ${formatINR(t.amount)}</td><td><span class="chip ${t.status}">${getStatusText(t.fraudScore)}</span></td></tr>`
      ).join('');
    }
  }

  const dAlerts = document.getElementById('d-alerts');
  const fa = tx.filter(t => t.status === 'fraud' || t.status === 'warn').slice(0, 3);
  if (dAlerts) {
    dAlerts.innerHTML = fa.length
      ? fa.map(t => `<div class="al ${t.status === 'fraud' ? 'crit' : 'warn'}"><div class="al-ico">${t.status === 'fraud' ? '!' : '?'}</div><div><div class="al-title">Rs ${formatINR(t.amount)} - ${escapeHtml(t.merchant)}</div><div class="al-desc">${escapeHtml((t.reasons || ['Flagged'])[0])} - Score: ${t.fraudScore}/100</div></div></div>`).join('')
      : '<div class="al ok"><div class="al-ico">✓</div><div><div class="al-title">All Clear</div><div class="al-desc">No active fraud alerts</div></div></div>';
  }

  drawSpendChart(tx);
  drawCategoryChart(tx);
}

function drawSpendChart(tx) {
  const canvas = document.getElementById('c-spend');
  if (!canvas || typeof Chart === 'undefined') return;
  if (charts.spend) charts.spend.destroy();
  const labels = [], data = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const iso = d.toISOString().split('T')[0];
    labels.push(d.toLocaleDateString('en-IN', { weekday: 'short' }));
    const total = tx.filter(t => t.date === iso).reduce((s, t) => s + Number(t.amount || 0), 0);
    data.push(total);
  }
  charts.spend = new Chart(canvas.getContext('2d'), {
    type: 'line',
    data: { labels, datasets: [{
      label: 'Rs Spent', data,
      borderColor: '#00e676',
      backgroundColor: 'rgba(0,230,118,0.1)',
      fill: true, tension: 0.4
    }]},
    options: {
      responsive: true, maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      scales: {
        x: { ticks: { color: '#56647a', font: { size: 10 } }, grid: { color: 'rgba(255,255,255,0.04)' } },
        y: { ticks: { color: '#56647a', font: { size: 10 } }, grid: { color: 'rgba(255,255,255,0.04)' } }
      }
    }
  });
}

function drawCategoryChart(tx) {
  const canvas = document.getElementById('c-cat');
  if (!canvas || typeof Chart === 'undefined') return;
  if (charts.cat) charts.cat.destroy();
  const cats = Object.keys(CATEGORY_COLORS);
  const data = cats.map(c => tx.filter(t => t.category === c).reduce((s, t) => s + Number(t.amount || 0), 0));
  if (!data.some(v => v > 0)) {
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    return;
  }
  charts.cat = new Chart(canvas.getContext('2d'), {
    type: 'doughnut',
    data: { labels: cats, datasets: [{ data, backgroundColor: cats.map(c => CATEGORY_COLORS[c]), borderWidth: 0 }] },
    options: {
      responsive: true, maintainAspectRatio: false, cutout: '64%',
      plugins: { legend: { position: 'bottom', labels: { color: '#cdd5e0', boxWidth: 10, font: { size: 10 } } } }
    }
  });
}

// ----------- TRANSACTIONS LIST -----------
function renderTransactionsList() {
  const tCount = document.getElementById('txn-c');
  if (tCount) tCount.textContent = state.transactions.length;
  const body = document.getElementById('all-txn');
  if (!body) return;
  if (!state.transactions.length) {
    body.innerHTML = '<tr class="empty-row"><td colspan="9">No transactions yet</td></tr>';
    return;
  }
  body.innerHTML = state.transactions.map((t, i) => `
    <tr>
      <td>${t.date}</td>
      <td>${escapeHtml(t.merchant)}</td>
      <td><span class="dot" style="background:${CATEGORY_COLORS[t.category] || '#888'}"></span>${t.category}</td>
      <td>Rs ${formatINR(t.amount)}</td>
      <td>${escapeHtml(t.method || '-')}</td>
      <td style="color:${getScoreColor(t.fraudScore)};font-family:'JetBrains Mono',monospace;">${t.fraudScore}/100</td>
      <td style="color:var(--muted);font-size:.74rem;">${escapeHtml((t.reasons || [])[0] || '-')}</td>
      <td><span class="chip ${t.status}">${getStatusText(t.fraudScore)}</span></td>
      <td><button class="bsec" data-del="${i}" style="padding:.25rem .55rem;">×</button></td>
    </tr>
  `).join('');
  body.querySelectorAll('[data-del]').forEach(btn => {
    btn.addEventListener('click', () => deleteTransaction(parseInt(btn.dataset.del, 10)));
  });
}

// ----------- FRAUD PAGE -----------
export function renderFraudPage() {
  const f = state.transactions.filter(t => t.status === 'fraud').length;
  const w = state.transactions.filter(t => t.status === 'warn').length;
  const s = state.transactions.filter(t => t.status === 'safe').length;
  const fc = document.getElementById('fc-c'); if (fc) fc.textContent = f;
  const fw = document.getElementById('fc-w'); if (fw) fw.textContent = w;
  const fs = document.getElementById('fc-s'); if (fs) fs.textContent = s;

  const list = state.transactions.filter(t => t.status === 'fraud' || t.status === 'warn').slice(0, 10);
  const cont = document.getElementById('f-alerts');
  if (!cont) return;
  cont.innerHTML = list.length
    ? list.map(t => `
        <div class="al ${t.status === 'fraud' ? 'crit' : 'warn'}">
          <div class="al-ico">${t.status === 'fraud' ? '!' : '?'}</div>
          <div style="flex:1;">
            <div class="al-title">Rs ${formatINR(t.amount)} - ${escapeHtml(t.merchant)} (${t.date})</div>
            <div class="al-desc">Score: ${t.fraudScore}/100. Reasons: ${(t.reasons || []).map(escapeHtml).join(', ')}</div>
            <div class="al-actions"><button class="bsec" data-mark-safe="${state.transactions.indexOf(t)}">Mark Safe</button></div>
          </div>
        </div>`).join('')
    : '<div class="al ok"><div class="al-ico">✓</div><div><div class="al-title">No active alerts</div></div></div>';

  cont.querySelectorAll('[data-mark-safe]').forEach(btn => {
    btn.addEventListener('click', () => {
      const i = parseInt(btn.dataset.markSafe, 10);
      if (i >= 0 && i < state.transactions.length) {
        state.transactions[i].status = 'safe';
        state.transactions[i].fraudScore = Math.min(15, state.transactions[i].fraudScore);
        state.transactions[i].reasons = ['Manually verified'];
        saveTransactions();
        refreshAll();
        renderFraudPage();
        showToast('success', 'Marked safe', '');
      }
    });
  });
}

// ----------- BUDGET -----------
export function renderBudget() {
  const budget = state.cfg.budget || 0;
  const cats = ['Food', 'Shopping', 'Travel', 'Bills', 'Health', 'Entertainment', 'Education'];
  const allocPct = { Food: 0.20, Shopping: 0.15, Travel: 0.10, Bills: 0.20, Health: 0.10, Entertainment: 0.10, Education: 0.15 };
  const tm = todayISO().slice(0, 7);
  const spent = {};
  state.transactions.filter(t => (t.date || '').startsWith(tm))
    .forEach(t => { spent[t.category] = (spent[t.category] || 0) + Number(t.amount || 0); });

  const list = document.getElementById('blist');
  if (list) {
    list.innerHTML = cats.map(c => {
      const b = Math.round(budget * (allocPct[c] || 0));
      const s = spent[c] || 0;
      const p = b > 0 ? Math.min(100, (s / b) * 100) : 0;
      const col = p >= 100 ? 'var(--red)' : p >= 85 ? 'var(--amber)' : 'var(--green)';
      return `<div style="margin-bottom:.6rem;"><div style="display:flex;justify-content:space-between;font-size:.78rem;"><span>${c}</span><span style="color:${col};">Rs ${formatINR(s)} / Rs ${formatINR(b)}</span></div><div class="pb"><div class="pbf" style="width:${p}%;background:${col};"></div></div></div>`;
    }).join('');
  }

  const canvas = document.getElementById('c-bgt');
  if (canvas && typeof Chart !== 'undefined') {
    if (charts.bgt) charts.bgt.destroy();
    charts.bgt = new Chart(canvas.getContext('2d'), {
      type: 'bar',
      data: {
        labels: cats,
        datasets: [
          { label: 'Budget', data: cats.map(c => Math.round(budget * (allocPct[c] || 0))), backgroundColor: 'rgba(68,138,255,.4)' },
          { label: 'Spent', data: cats.map(c => spent[c] || 0), backgroundColor: 'rgba(0,230,118,.6)' }
        ]
      },
      options: {
        responsive: true, maintainAspectRatio: false,
        plugins: { legend: { labels: { color: '#cdd5e0', font: { size: 10 } } } },
        scales: {
          x: { ticks: { color: '#56647a', font: { size: 10 } }, grid: { display: false } },
          y: { ticks: { color: '#56647a', font: { size: 10 } }, grid: { color: 'rgba(255,255,255,0.04)' } }
        }
      }
    });
  }

  const tips = document.getElementById('btips');
  if (tips) {
    const sortedSpent = Object.entries(spent).sort((a, b) => b[1] - a[1]);
    const top = sortedSpent[0];
    tips.innerHTML = top
      ? `<div class="infobox info">Top category this month: <strong>${top[0]}</strong> at Rs ${formatINR(top[1])}. Reducing it by 15% could save you Rs ${formatINR(Math.round(top[1] * 0.15))}/month.</div>`
      : '<div class="infobox info">Add some transactions to see personalized tips.</div>';
  }
}

// ----------- INVESTMENTS -----------
export function renderInvestments() {
  const total = state.transactions.reduce((s, t) => s + Number(t.amount || 0), 0);
  const tm = todayISO().slice(0, 7);
  const monthSpent = state.transactions.filter(t => (t.date || '').startsWith(tm))
    .reduce((s, t) => s + Number(t.amount || 0), 0);
  const savings = Math.max(0, (state.cfg.budget || 0) - monthSpent);

  const sum = document.getElementById('inv-sum');
  if (sum) {
    sum.textContent = `Total tracked: Rs ${formatINR(total)} | Estimated monthly savings: Rs ${formatINR(savings)}`;
  }

  const cards = document.getElementById('inv-cards');
  if (!cards) return;
  cards.innerHTML = `
    <div class="ic">
      <span class="itag g">Low Risk</span>
      <div class="ititle">Index Fund SIP</div>
      <div class="idesc">Start a Systematic Investment Plan in a Nifty 50 index fund.</div>
      <div class="infobox good">${savings >= 2000 ? `Suggested SIP: Rs ${formatINR(Math.round(savings * 0.3))}/month` : 'Build savings first'}</div>
    </div>
    <div class="ic">
      <span class="itag b">Safety</span>
      <div class="ititle">Emergency Fund (FD)</div>
      <div class="idesc">Keep 6 months of expenses in a fixed deposit.</div>
      <div class="infobox info">Target: Rs ${formatINR(Math.round((state.cfg.budget || 0) * 6))}</div>
    </div>
    <div class="ic">
      <span class="itag p">Tax</span>
      <div class="ititle">ELSS Tax Saver</div>
      <div class="idesc">Equity Linked Savings Scheme - section 80C tax deduction.</div>
      <div class="infobox info">Up to Rs 1.5L deductible per year</div>
    </div>
  `;
}

// ----------- helpers -----------
function escapeHtml(str) {
  if (str == null) return '';
  return String(str)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

// Used by add expense form
export function analyseAndAddExpense({ merchant, amount, category, date, method, notes }) {
  const txn = {
    id: Date.now(),
    merchant: String(merchant || '').trim(),
    amount: Number(amount) || 0,
    category: category || 'Other',
    date: date || todayISO(),
    method: method || 'UPI',
    notes: notes || ''
  };
  const { score, reasons } = fraudScore(txn, state.transactions);
  txn.fraudScore = score;
  txn.reasons = reasons;
  txn.status = getStatusLabel(score);
  const ok = addTransaction(txn);
  return ok ? txn : null;
}
