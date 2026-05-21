// Demo authentication using salted SHA-256 hashing in localStorage,
// with a session token stored in sessionStorage that clears on tab close.
import { Storage } from './storage.js';
import { validatePassword, validateEmail } from './utils.js';

async function sha256(msg) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(msg));
  return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
}
function genSalt() {
  const arr = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(arr).map(b => b.toString(16).padStart(2, '0')).join('');
}
async function hashWithSalt(pwd, salt) {
  return sha256(pwd + ':' + salt);
}

let currentUser = null;

export function getCurrentUser() {
  return currentUser || Storage.local.get('pfm_user', null);
}
function setCurrentUser(user) {
  currentUser = user;
  Storage.local.set('pfm_user', user);
}

export async function doLogin(email, password) {
  if (!validateEmail(email)) throw new Error('Invalid email format');
  if (!password) throw new Error('Password required');
  const users = Storage.local.get('pfm_users', []);
  const found = users.find(u => u.email === email.toLowerCase());
  if (!found) throw new Error('No account found for this email');
  const hash = await hashWithSalt(password, found.salt);
  if (found.hash !== hash) throw new Error('Incorrect password');
  startSession({ email: found.email, name: found.name });
  return { name: found.name, email: found.email };
}

export async function doRegister(name, email, password) {
  if (!name || name.trim().length < 2) throw new Error('Name too short');
  if (!validateEmail(email)) throw new Error('Invalid email format');
  const pv = validatePassword(password);
  if (!pv.ok) throw new Error(pv.reason);

  const users = Storage.local.get('pfm_users', []);
  const emailLower = email.toLowerCase();
  if (users.find(u => u.email === emailLower)) throw new Error('Email already registered');

  const salt = genSalt();
  const hash = await hashWithSalt(password, salt);
  users.push({
    name: name.trim(),
    email: emailLower,
    hash,
    salt,
    created: new Date().toISOString()
  });
  Storage.local.set('pfm_users', users);
  startSession({ email: emailLower, name: name.trim() });
  return { name: name.trim(), email: emailLower };
}

function startSession(user) {
  const token = 'pfm_' + Date.now() + '_' + Math.random().toString(36).slice(2);
  Storage.session.set('pfm_session_token', token);
  Storage.session.set('pfm_session_user', { ...user, token });
  setCurrentUser({ name: user.name, email: user.email });
}

export function doLogout() {
  Storage.session.remove('pfm_session_token');
  Storage.session.remove('pfm_session_user');
  Storage.session.remove('pfm_api_key');
  currentUser = null;
  Storage.local.remove('pfm_user');
}

export function restoreSession() {
  const sess = Storage.session.get('pfm_session_user');
  const token = Storage.session.get('pfm_session_token');
  if (sess && token && token === sess.token) {
    currentUser = { name: sess.name, email: sess.email };
    Storage.local.set('pfm_user', currentUser);
    return true;
  }
  return false;
}
