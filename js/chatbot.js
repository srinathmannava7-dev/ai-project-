// AI chatbot. Uses Groq when API key is configured, falls back to local rule-based replies.
import { CONFIG } from './config.js';
import { callGroq, hasValidApiKey } from './api.js';
import { state } from './dashboard.js';
import { showToast, formatINR } from './utils.js';

let lastCallTs = 0;

const QUICK_CHIPS = [
  'Summarize my spending',
  'Any fraud alerts?',
  'How can I save more?',
  'Investment tips',
  'Top spending category'
];

export function initChatbot() {
  const chips = document.getElementById('qchips');
  if (chips) {
    chips.innerHTML = QUICK_CHIPS.map(q => `<button class="qch" data-q="${q.replace(/"/g, '&quot;')}">${q}</button>`).join('');
    chips.querySelectorAll('.qch').forEach(btn => {
      btn.addEventListener('click', () => {
        const inp = document.getElementById('cin');
        if (inp) inp.value = btn.dataset.q;
        sendChatMessage(btn.dataset.q);
      });
    });
  }
  const box = document.getElementById('chat-msgs');
  if (box && box.children.length === 0) {
    addChatMessage('ai', 'Hi! I am your finance assistant. Ask me about your spending, fraud alerts, or budget tips. Add a Groq API key in Settings to enable AI replies.');
  }
}

export async function sendChatMessage(message) {
  const text = String(message || '').trim();
  if (!text) return;

  const now = Date.now();
  if (now - lastCallTs < CONFIG.CHAT_RATE_LIMIT_MS) {
    showToast('warn', 'Slow down', 'Wait a moment before sending another message');
    return;
  }
  lastCallTs = now;

  addChatMessage('user', text);
  const inp = document.getElementById('cin');
  if (inp) inp.value = '';

  if (!hasValidApiKey()) {
    addChatMessage('ai', '[Local mode] ' + localFallbackReply(text));
    return;
  }

  const ctx = buildContext();
  const sys = `You are a personal finance assistant for an Indian user. Currency is rupees (Rs). Be concise (2-4 sentences). Only answer based on the user's data when relevant. User context: ${ctx}`;

  try {
    const reply = await callGroq(text, sys, 350);
    addChatMessage('ai', reply || '(no reply)');
  } catch (err) {
    addChatMessage('ai', '[AI error] ' + err.message + '\n\n' + localFallbackReply(text));
  }
}

function buildContext() {
  const tx = state.transactions;
  const total = tx.reduce((s, t) => s + Number(t.amount || 0), 0);
  const fraud = tx.filter(t => t.status === 'fraud').length;
  const warn = tx.filter(t => t.status === 'warn').length;
  const byCat = {};
  tx.forEach(t => { byCat[t.category] = (byCat[t.category] || 0) + Number(t.amount || 0); });
  const topCat = Object.entries(byCat).sort((a, b) => b[1] - a[1])[0];
  return `Transactions: ${tx.length}, Total spend: Rs ${formatINR(total)}, Budget: Rs ${formatINR(state.cfg.budget || 0)}, Fraud alerts: ${fraud + warn} (${fraud} critical), Top category: ${topCat ? topCat[0] + ' (Rs ' + formatINR(topCat[1]) + ')' : 'none'}`;
}

function localFallbackReply(msg) {
  const m = msg.toLowerCase();
  const tx = state.transactions;
  const total = tx.reduce((s, t) => s + Number(t.amount || 0), 0);
  const fraud = tx.filter(t => t.status === 'fraud').length;
  const warn = tx.filter(t => t.status === 'warn').length;

  if (m.includes('fraud') || m.includes('alert')) {
    return `You have ${fraud} critical and ${warn} warning alerts across ${tx.length} transactions.`;
  }
  if (m.includes('summary') || m.includes('summarize') || m.includes('spending')) {
    return `Total spend so far: Rs ${formatINR(total)} across ${tx.length} transactions. Budget: Rs ${formatINR(state.cfg.budget || 0)}.`;
  }
  if (m.includes('save') || m.includes('saving')) {
    return 'Reduce your top spending category by 15-20% and put that money into an index fund SIP.';
  }
  if (m.includes('invest')) {
    return 'Consider an emergency fund (FD), Nifty 50 index fund SIP, and ELSS for tax benefits.';
  }
  if (m.includes('top') || m.includes('category')) {
    const byCat = {};
    tx.forEach(t => { byCat[t.category] = (byCat[t.category] || 0) + Number(t.amount || 0); });
    const top = Object.entries(byCat).sort((a, b) => b[1] - a[1])[0];
    return top ? `Your top category is ${top[0]} at Rs ${formatINR(top[1])}.` : 'No transactions yet.';
  }
  return 'I can help with spending summary, fraud alerts, savings, and investment tips. Add a Groq API key in Settings for richer answers.';
}

function addChatMessage(role, text) {
  const box = document.getElementById('chat-msgs');
  if (!box) return;
  const div = document.createElement('div');
  div.className = 'msg' + (role === 'user' ? ' me' : '');
  const av = role === 'ai' ? 'AI' : 'U';
  div.innerHTML = `<div class="mav ${role === 'ai' ? 'ai' : 'u'}">${av}</div><div class="mb2">${escapeHtml(text)}</div>`;
  box.appendChild(div);
  box.scrollTop = box.scrollHeight;
}

function escapeHtml(str) {
  if (str == null) return '';
  return String(str)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;')
    .replace(/\n/g, '<br>');
}
