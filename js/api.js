// Groq API integration - key stored in sessionStorage only (clears on tab close)
import { SS } from './storage.js';
import { CONFIG } from './config.js';

const REQUEST_TIMEOUT_MS = 30000; // 30s timeout

export function getKey() { return SS.get('pfm_api_key', ''); }
export function setKey(k) { SS.set('pfm_api_key', k); }
export function rmKey() { SS.remove('pfm_api_key'); }
export function hasKey() { const k = getKey(); return k && k.startsWith('gsk_') && k.length >= 20; }

export async function callGroq(prompt, sys = 'You are a helpful assistant.', maxTok = 500, retries = 1) {
  const k = getKey();
  if (!k || !k.startsWith('gsk_')) throw new Error('No valid Groq key (must start with gsk_). Add it in Settings.');

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), REQUEST_TIMEOUT_MS);

  try {
    const res = await fetch(CONFIG.GROQ_API_URL, {
      method: 'POST',
      signal: ctrl.signal,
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
      const msg = e?.error?.message || `Groq error ${res.status}`;
      // Retry once on 5xx server errors
      if (res.status >= 500 && retries > 0) {
        await new Promise(r => setTimeout(r, 1000));
        return callGroq(prompt, sys, maxTok, retries - 1);
      }
      if (res.status === 401) throw new Error('Invalid API key. Please check Settings.');
      if (res.status === 429) throw new Error('Rate limited. Please wait a moment.');
      throw new Error(msg);
    }
    const d = await res.json();
    return d?.choices?.[0]?.message?.content || '';
  } catch (e) {
    if (e.name === 'AbortError') throw new Error('Request timed out (30s)');
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

export async function testKey() {
  const reply = await callGroq('Say OK', 'Reply OK only.', 10);
  return reply && reply.trim().length > 0;
}
