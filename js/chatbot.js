// AI Chatbot: Groq-powered with rich context, typing animation, local fallback
import { CONFIG } from './config.js';
import { callGroq, hasKey } from './api.js';
import { state } from './dashboard.js';
import { showToast, fmtINR, escHtml, todayISO } from './utils.js';

let lastChat = 0;
const CHIPS = ['Spending summary', 'Fraud status', 'How to save', 'Investment tips', 'Top category'];

export function initChatbot() {
  const chips = document.getElementById('qchips');
  chips.innerHTML = CHIPS.map(q => `<button class="qch" data-q="${q.replace(/"/g, '&quot;')}">${q}</button>`).join('');
  chips.querySelectorAll('.qch').forEach(b => {
    b.onclick = () => {
      document.getElementById('cin').value = b.dataset.q;
      sendChat();
    };
  });
  const box = document.getElementById('chat-msgs');
  if (box && box.children.length === 0) {
    addMsg('ai', 'Hi! I am your finance assistant. Ask about spending, fraud, budget, or investments. Add a Groq API key in Settings for richer AI answers.');
  }
}

function addMsg(role, text) {
  const box = document.getElementById('chat-msgs');
  if (!box) return;
  const d = document.createElement('div');
  d.className = 'msg' + (role === 'user' ? ' me' : '');
  d.innerHTML = `<div class="mav ${role === 'ai' ? 'ai' : 'u'}">${role === 'ai' ? 'AI' : 'U'}</div><div class="mb2">${escHtml(text).replace(/\n/g, '<br>')}</div>`;
  box.appendChild(d);
  box.scrollTop = box.scrollHeight;
}

// Typing indicator with animated dots
function showTyping() {
  const box = document.getElementById('chat-msgs');
  if (!box) return null;
  const d = document.createElement('div');
  d.className = 'msg';
  d.id = 'typing-ind';
  d.innerHTML = `<div class="mav ai">AI</div><div class="mb2"><span class="typing-dots">●●●</span></div>`;
  box.appendChild(d);
  box.scrollTop = box.scrollHeight;
  return d;
}
function removeTyping() {
  const t = document.getElementById('typing-ind');
  if (t) t.remove();
}

// Build rich context for the AI: stats, top categories, recent fraud
function buildContext() {
  const tx = state.transactions;
  const total = tx.reduce((s, t) => s + Number(t.amount || 0), 0);
  const mo = todayISO().slice(0, 7);
  const monthSpent = tx.filter(t => (t.date || '').startsWith(mo)).reduce((s, t) => s + Number(t.amount || 0), 0);
  const fc = tx.filter(t => t.status === 'fraud').length;
  const wc = tx.filter(t => t.status === 'warn').length;
  const byCat = {};
  tx.forEach(t => { byCat[t.category] = (byCat[t.category] || 0) + Number(t.amount || 0); });
  const topCats = Object.entries(byCat).sort((a, b) => b[1] - a[1]).slice(0, 3)
    .map(([k, v]) => `${k} Rs${fmtINR(v)}`).join(', ');
  const recentFraud = tx.filter(t => t.status !== 'safe').slice(0, 2)
    .map(t => `${t.merchant} Rs${fmtINR(t.amount)} (${(t.reasons || [])[0] || ''})`).join('; ');
  return `Transactions: ${tx.length}. Total spend: Rs ${fmtINR(total)}. ` +
    `This month: Rs ${fmtINR(monthSpent)}. Budget: Rs ${fmtINR(state.cfg.budget)}. ` +
    `Fraud alerts: ${fc} critical, ${wc} warnings. ` +
    `Top categories: ${topCats || 'none'}. ` +
    (recentFraud ? `Recent flagged: ${recentFraud}.` : '');
}

export async function sendChat() {
  const inp = document.getElementById('cin');
  const msg = inp.value.trim();
  if (!msg) return;
  const now = Date.now();
  if (now - lastChat < CONFIG.CHAT_RATE_LIMIT_MS) {
    showToast('Please wait', 'Rate limited - try again in a moment');
    return;
  }
  lastChat = now;
  inp.value = '';
  addMsg('user', msg);

  if (!hasKey()) {
    addMsg('ai', '[Local] ' + localReply(msg));
    return;
  }

  showTyping();
  try {
    const ctx = buildContext();
    const sys = 'You are a concise Indian personal finance assistant. ' +
      'Answer in 2-4 sentences. Use Rs for currency. Be data-driven and actionable. ' +
      'Only reference the user data provided in context.';
    const reply = await callGroq(`User context: ${ctx}\nQuestion: ${msg}`, sys, 350);
    removeTyping();
    addMsg('ai', reply || 'No response received - please try again.');
  } catch (e) {
    removeTyping();
    addMsg('ai', `[AI error] ${e.message}\n\n${localReply(msg)}`);
  }
}

// Local rule-based fallback when no API key or API fails
function localReply(m) {
  const l = m.toLowerCase();
  const tx = state.transactions;
  const tot = tx.reduce((s, t) => s + Number(t.amount || 0), 0);
  const fc = tx.filter(t => t.status === 'fraud').length;
  const wc = tx.filter(t => t.status === 'warn').length;
  const byCat = {};
  tx.forEach(t => { byCat[t.category] = (byCat[t.category] || 0) + Number(t.amount || 0); });
  const top = Object.entries(byCat).sort((a, b) => b[1] - a[1])[0];

  if (/summary|spend|overview/.test(l)) {
    return `Total: Rs ${fmtINR(tot)} across ${tx.length} transactions. Budget: Rs ${fmtINR(state.cfg.budget)}. ` +
      (top ? `Top category: ${top[0]} at Rs ${fmtINR(top[1])}.` : '');
  }
  if (/fraud|alert|risk/.test(l)) {
    return fc + wc > 0
      ? `${fc} critical alerts and ${wc} warnings. Check Fraud Center to review and mark safe.`
      : 'No fraud alerts. All transactions look normal.';
  }
  if (/save|budget|reduce/.test(l)) {
    return top
      ? `Your top category is ${top[0]} at Rs ${fmtINR(top[1])}. Cutting it by 15% saves Rs ${fmtINR(Math.round(top[1] * 0.15))}.`
      : 'Add transactions first to get tailored saving advice.';
  }
  if (/invest|grow|sip/.test(l)) {
    return 'Start with: 1) 6-month emergency FD, 2) Nifty 50 SIP at Rs 500/mo, 3) ELSS for tax saving. See the Investments page for details.';
  }
  if (/top|highest|category/.test(l)) {
    return top ? `Top spending: ${top[0]} at Rs ${fmtINR(top[1])} (${Math.round(top[1] / Math.max(tot, 1) * 100)}% of total).` : 'No transactions yet.';
  }
  return 'I can help with: spending summary, fraud status, budget, savings, and investment tips. Add a Groq API key in Settings for richer AI answers.';
}
