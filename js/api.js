// Groq API integration. Key is stored only in sessionStorage (per-tab).
import { Storage } from './storage.js';
import { CONFIG } from './config.js';

const KEY_NAME = 'pfm_api_key';

export function getApiKey() {
  return Storage.session.get(KEY_NAME, '') || '';
}
export function setApiKey(key) {
  Storage.session.set(KEY_NAME, key);
}
export function removeApiKey() {
  Storage.session.remove(KEY_NAME);
}
export function hasValidApiKey() {
  const k = getApiKey();
  return typeof k === 'string' && k.startsWith('gsk_') && k.length >= 20;
}

/**
 * Call Groq Chat Completions endpoint.
 * @param {string} userPrompt
 * @param {string} systemPrompt
 * @param {number} maxTokens
 * @returns {Promise<string>} assistant message content
 */
export async function callGroq(userPrompt, systemPrompt = 'You are a helpful assistant.', maxTokens = 600) {
  const key = getApiKey();
  if (!hasValidApiKey()) {
    throw new Error('Valid Groq API key required (must start with gsk_). Add it in Settings.');
  }

  const res = await fetch(CONFIG.GROQ_API_URL, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${key}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      model: CONFIG.GROQ_MODEL,
      max_tokens: maxTokens,
      temperature: 0.3,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt }
      ]
    })
  });

  if (!res.ok) {
    let errMsg = `Groq API error ${res.status}`;
    try {
      const errBody = await res.json();
      if (errBody?.error?.message) errMsg = errBody.error.message;
    } catch {}
    throw new Error(errMsg);
  }

  const data = await res.json();
  return data?.choices?.[0]?.message?.content || '';
}

/**
 * Quick connectivity check used by the Settings "Test Key" button.
 */
export async function testApiKey() {
  const reply = await callGroq('Reply with just the word: OK', 'Reply with just the word OK.', 10);
  return reply && reply.trim().length > 0;
}
