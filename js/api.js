// Groq API integration - key stored in sessionStorage only
import { SS } from './storage.js';
import { CONFIG } from './config.js';

export function getKey() { return SS.get('pfm_api_key', ''); }
export function setKey(k) { SS.set('pfm_api_key', k); }
export function rmKey() { SS.remove('pfm_api_key'); }
export function hasKey() { const k = getKey(); return k && k.startsWith('gsk_') && k.length >= 20; }

export async function callGroq(prompt, sys = 'You are a helpful assistant.', maxTok = 500) {
  const k = getKey();
  if (!k || !k.startsWith('gsk_')) throw new Error('No valid Groq key (must start with gsk_)');
  const res = await fetch(CONFIG.GROQ_API_URL, {
    method: 'POST',
    headers: { 'Authorization': 'Bearer ' + k, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: CONFIG.GROQ_MODEL,
      max_tokens: maxTok,
      temperature: 0.3,
      messages: [{ role: 'system', content: sys }, { role: 'user', content: prompt }]
    })
  });
  if (!res.ok) {
    const e = await res.json().catch(() => ({}));
    throw new Error(e?.error?.message || 'Groq error ' + res.status);
  }
  const d = await res.json();
  return d?.choices?.[0]?.message?.content || '';
}

export async function testKey() {
  const reply = await callGroq('Say OK', 'Reply OK only.', 10);
  return reply && reply.trim().length > 0;
}
