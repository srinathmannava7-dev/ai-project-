// Investment advice module - local logic + Groq enhancement
import { state } from './dashboard.js';
import { fmtINR, todayISO } from './utils.js';

export function renderInvestments() {
  const tx = state.transactions;
  const total = tx.reduce((s, t) => s + Number(t.amount || 0), 0);
  const mo = todayISO().slice(0, 7);
  const mSpent = tx.filter(t => (t.date || '').startsWith(mo)).reduce((s, t) => s + Number(t.amount || 0), 0);
  const savings = Math.max(0, state.cfg.budget - mSpent);
  const rate = state.cfg.budget ? Math.round(savings / state.cfg.budget * 100) : 0;

  document.getElementById('inv-sum').textContent = `Total: ₹${fmtINR(total)} | Monthly savings: ₹${fmtINR(savings)} (${rate}% rate)`;

  document.getElementById('inv-cards').innerHTML = `
    <div class="ic"><span class="itag g">Low Risk</span><div class="ititle">Nifty 50 Index SIP</div>
    <div class="idesc">Start ₹${fmtINR(Math.max(500, Math.round(savings * 0.3)))}/month. Historical 12-15% CAGR over 5+ years. Best for beginners.</div></div>
    <div class="ic"><span class="itag b">Safety First</span><div class="ititle">Emergency Fund (FD)</div>
    <div class="idesc">Target: ₹${fmtINR(state.cfg.budget * 6)} (6 months). Use bank FD at 7%+ interest. Build this before investing.</div></div>
    <div class="ic"><span class="itag p">Tax Saving</span><div class="ititle">ELSS Mutual Fund</div>
    <div class="idesc">Up to ₹1.5L deduction under Section 80C. 3-year lock-in. Equity-linked growth + tax benefit.</div></div>
    <div class="ic"><span class="itag g">Balanced</span><div class="ititle">Hybrid Fund</div>
    <div class="idesc">60% equity + 40% debt. Lower volatility than pure equity. ${rate >= 20 ? 'Your savings rate qualifies.' : 'Build 20%+ savings rate first.'}</div></div>
    <div class="ic"><span class="itag b">Long Term</span><div class="ititle">PPF (15 years)</div>
    <div class="idesc">Government-backed 7.1% p.a. EEE tax status. Max ₹1.5L/year. Foundation of any plan.</div></div>
    <div class="ic"><span class="itag p">Diversify</span><div class="ititle">Gold ETF (5-10%)</div>
    <div class="idesc">Inflation hedge. Allocate 5-10% of portfolio to gold via ETF for diversification.</div></div>`;
}
