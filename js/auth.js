// Authentication: salted SHA-256, session tokens in sessionStorage with 24h expiry
import { LS, SS } from './storage.js';
import { validateEmail, validatePassword } from './utils.js';

// Session lifetime: 24 hours
const SESSION_TTL_MS = 24 * 60 * 60 * 1000;

async function sha256(msg) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(msg));
  return Array.from(new Uint8Array(buf)).map(x => x.toString(16).padStart(2, '0')).join('');
}
function genSalt() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16))).map(x => x.toString(16).padStart(2, '0')).join('');
}
async function hashPwd(p, salt) { return sha256(p + ':' + salt); }

export let currentUser = null;

export async function doLogin(email, pwd) {
  if (!validateEmail(email)) throw new Error('Invalid email');
  if (!pwd) throw new Error('Password required');
  const users = LS.get('pfm_users', []);
  const u = users.find(x => x.email === email.toLowerCase());
  if (!u) throw new Error('No account found');
  const h = await hashPwd(pwd, u.salt);
  if (h !== u.hash) throw new Error('Wrong password');
  startSession(u);
  return u;
}

export async function doRegister(name, email, pwd) {
  if (!name || name.trim().length < 2) throw new Error('Name too short');
  if (!validateEmail(email)) throw new Error('Invalid email');
  const pe = validatePassword(pwd);
  if (pe) throw new Error(pe);
  const users = LS.get('pfm_users', []);
  if (users.find(x => x.email === email.toLowerCase())) throw new Error('Email already registered');
  const salt = genSalt();
  const hash = await hashPwd(pwd, salt);
  const u = { name: name.trim(), email: email.toLowerCase(), hash, salt, created: new Date().toISOString() };
  users.push(u);
  LS.set('pfm_users', users);
  startSession(u);
  return u;
}

function startSession(u) {
  const tok = 's_' + Date.now() + '_' + Math.random().toString(36).slice(2);
  const expiresAt = Date.now() + SESSION_TTL_MS;
  SS.set('pfm_tok', tok);
  SS.set('pfm_sess', { name: u.name, email: u.email, tok, expiresAt });
  currentUser = { name: u.name, email: u.email };
  LS.set('pfm_user', currentUser);
}

export function restoreSession() {
  const s = SS.get('pfm_sess');
  const t = SS.get('pfm_tok');
  if (!s || !t || s.tok !== t) return false;
  // Check expiry - session older than 24h is invalid
  if (s.expiresAt && Date.now() > s.expiresAt) {
    doLogout();
    return false;
  }
  currentUser = { name: s.name, email: s.email };
  return true;
}

export function doLogout() {
  SS.remove('pfm_tok');
  SS.remove('pfm_sess');
  SS.remove('pfm_api_key');
  currentUser = null;
  LS.remove('pfm_user');
}
