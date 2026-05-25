// AI Chatbot: Groq-powered with local fallback + rate limiting
import { CONFIG } from './config.js';
import { callGroq, hasKey } from './api.js';
import { state } from './dashboard.js';
import { showToast, fmtINR, escHtml } from './utils.js';

let lastChat = 0;
const CHIPS = ['Spending summary', 'Fraud status', 'How to save', 'Investment tips', 'Top category'];

export function initChatbot() {
  const chips = document.getElementById('qchips');
  chips.innerHTML = CHIPS.map(q => `<button class="qch" data-q="${q}">${q}</button>`).join('');
  chips.querySelectorAll('.qch').forEach(b => b.onclick = () => { document.getElementById('cin').value = b.dataset.q; sendChat(); });
  addMsg('ai', 'Hi! I am your finance assistant. Ask about spending, fraud, budget, or investments. Add Groq key in Settings for AI answers.');
}

function addMsg(role, text) {
  const box = document.getElementById('chat-msgs');
  const d = document.createElement('div');
  d.className = 'msg' + (role === 'user' ? ' me' : '');
  d.innerHTML = `<div class="mav ${role === 'ai' ? 'ai' : 'u'}">${role === 'ai' ? 'AI' : 'U'}</div><div class="mb2">${escHtml(text).replace(/\n/g, '<br>')}</div>`;
  box.appendChild(d);
  box.scrollTop = box.scrollHeight;
}

export async function sendChat() {
  const inp = document.getElementById('cin');
  const msg = inp.value.trim();
  if (!msg) return;
  const now = Date.now();
  if (now - lastChat < CONFIG.CHAT_RATE_LIMIT_MS) { showToast('Wait', 'Rate limited'); return; }
  lastChat = now;
  inp.value = '';
  addMsg('user', msg);

  if (!hasKey()) { addMsg('ai', '[Local] ' + localReply(msg)); return; }
  try {
    const tx = state.transactions;
    const ctx = `User has ${tx.length} txns, total ₹${fmtINR(tx.reduce((s, t) => s + Number(t.amount || 0), 0))}, budget ₹${fmtINR(state.cfg.budget)}, ${tx.filter(t => t.status === 'fraud').length} fraud alerts.`;
    const reply = await callGroq(`Context: ${ctx}\nQuestion: ${msg}`, 'You are a concise Indian personal finance assistant. 2-4 sentences. Use ₹.', 300);
    addMsg('ai', reply || 'No response');
  } catch (e) { addMsg('ai', '[Error] ' + e.message + '\n' + localReply(msg)); }
}

function localReply(m) {
  const l = m.toLowerCase();
  const tx = state.transactions;
  const tot = tx.reduce((s, t) => s + Number(t.amount || 0), 0);
  if (/summary|spend/.test(l)) return `Total: ₹${fmtINR(tot)} across ${tx.length} transactions. Budget: ₹${fmtINR(state.cfg.budget)}.`;
  if (/fraud|alert/.test(l)) return `${tx.filter(t => t.status === 'fraud').length} critical, ${tx.filter(t => t.status === 'warn').length} warnings.`;
  if (/save|budget/.test(l)) return 'Reduce top category by 15%. Use 48-hour rule for impulse buys.';
  if (/invest/.test(l)) return 'Start: 1) Emergency FD, 2) Nifty 50 SIP ₹500/mo, 3) ELSS for tax.';
  return 'I help with spending, fraud, budget, investments. Add Groq key in Settings for AI.';
}
