// Small fetch wrapper: adds the JWT, parses JSON, and turns errors into ApiError.
// The sign-in is kept per browser window (sessionStorage), not shared by the whole browser:
// a new window starts signed out, and two windows can use two different accounts at once.
const TOKEN_KEY = 'campusly-token';
export const ME_KEY = 'campusly-me';
try { localStorage.removeItem(TOKEN_KEY); localStorage.removeItem(ME_KEY); } catch { /* old shared sign-in from earlier versions */ }

export const getToken = () => {
  try { return sessionStorage.getItem(TOKEN_KEY); } catch { return null; }
};
export const setToken = (t) => {
  try { if (t) sessionStorage.setItem(TOKEN_KEY, t); else sessionStorage.removeItem(TOKEN_KEY); } catch { /* storage blocked */ }
};
export const saveMe = (u) => { try { if (u) sessionStorage.setItem(ME_KEY, JSON.stringify(u)); else sessionStorage.removeItem(ME_KEY); } catch { /* ignore */ } };
export const readMe = () => { try { return JSON.parse(sessionStorage.getItem(ME_KEY)); } catch { return null; } };

// A random key for this browser, so admins are asked for an email code only on devices they have not confirmed.
// It is not a secret password: the server only remembers that this key once passed a code.
const DEVICE_KEY = 'campusly-device';
export function deviceKey() {
  try {
    let k = localStorage.getItem(DEVICE_KEY);
    if (!k || k.length < 20) {
      const rnd = (window.crypto && window.crypto.randomUUID) ? window.crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
      k = `d-${rnd}`;
      localStorage.setItem(DEVICE_KEY, k);
    }
    return k;
  } catch { return ''; }
}

export class ApiError extends Error {
  constructor(status, message, fields) {
    super(message);
    this.status = status;
    this.fields = fields || {};
  }
}

let onUnauthorized = () => {};
export const setUnauthorizedHandler = (fn) => { onUnauthorized = fn; };
let onConnection = () => {};
export const setConnectionHandler = (fn) => { onConnection = fn; };

// Offline support. Every page the person opens is kept on this device (per account),
// so it can still be read with no internet. Reports written offline wait in the outbox.
const CACHE = 'campusly-cache:';
const OUTBOX = 'campusly-outbox';
let cacheOwner = null;
export const setCacheOwner = (id) => { cacheOwner = id; };
const cacheKey = (path) => `${CACHE}${cacheOwner}:${path}`;
// Removes this person's saved pages and waiting items (other accounts open in other windows keep theirs).
export function clearCache() {
  const owner = cacheOwner;
  try {
    Object.keys(localStorage).filter((k) => k.startsWith(`${CACHE}${owner}:`)).forEach((k) => localStorage.removeItem(k));
    const rest = JSON.parse(localStorage.getItem(OUTBOX) || '[]').filter((i) => i.owner !== owner);
    localStorage.setItem(OUTBOX, JSON.stringify(rest));
  } catch { /* ignore */ }
  saveMe(null);
}
export function cachePut(path, data) {
  if (!cacheOwner || path.includes('?after=') || path.startsWith('/auth/') || path.startsWith('/public/')) return;
  try { localStorage.setItem(cacheKey(path), JSON.stringify({ at: Date.now(), data })); } catch { /* storage full */ }
}
function cacheGet(path) {
  if (!cacheOwner) return null;
  try { return JSON.parse(localStorage.getItem(cacheKey(path))); } catch { return null; }
}

export const outbox = {
  list() { try { return JSON.parse(localStorage.getItem(OUTBOX)) || []; } catch { return []; } },
  save(items) { try { localStorage.setItem(OUTBOX, JSON.stringify(items)); } catch { /* ignore */ } },
  add(item) { const l = outbox.list(); l.push({ ...item, queuedAt: Date.now() }); outbox.save(l); },
  count() { return outbox.list().filter((i) => i.owner === cacheOwner).length; },
};
// Sends reports and messages that were written offline. An item without a path is a report.
// Returns how many went through, and why any message was refused.
export async function flushOutbox() {
  const items = outbox.list();
  const mine = items.filter((i) => i.owner === cacheOwner);
  let sent = 0;
  const refused = [];
  for (const it of mine) {
    try {
      await api(it.path || '/reports', { method: 'POST', body: it.body });
      sent += 1;
      outbox.save(outbox.list().filter((x) => x.queuedAt !== it.queuedAt));
    } catch (e) {
      if (e.status === 0) break; // still offline
      // Messages carry a clientId, so they can safely be tried again after a server problem.
      if (it.path && e.status >= 500) break;
      if (it.path) refused.push(e.message);
      outbox.save(outbox.list().filter((x) => x.queuedAt !== it.queuedAt)); // the server refused it: drop it
    }
  }
  return { sent, refused };
}

export async function api(path, { method = 'GET', body, form } = {}) {
  const headers = {};
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  let payload;
  if (form) payload = form;
  else if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  let res;
  try {
    res = await fetch(`/api${path}`, { method, headers, body: payload });
  } catch {
    onConnection(false);
    if (method === 'GET') {
      const hit = cacheGet(path);
      if (hit) return hit.data;
    }
    throw new ApiError(0, method === 'GET'
      ? 'You are offline and this page was not saved on this device yet. Open it once with internet.'
      : 'You are offline. Check your connection and try again.');
  }
  onConnection(true);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && token) onUnauthorized();
    throw new ApiError(res.status, data.message || 'Something went wrong.', data.fields);
  }
  if (method === 'GET') cachePut(path, data);
  return data;
}
