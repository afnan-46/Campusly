// Talks to the same API as the website. Same ideas as client/src/lib/api.js:
// saved copies of pages per account, and an outbox for reports and messages written offline.
import {
  API_PREFIX, DEFAULT_PORT, HEALTH_TIMEOUT_MS, READ_TIMEOUT_MS, UPLOAD_TIMEOUT_MS, WRITE_TIMEOUT_MS,
} from '../config';
import S from '../strings';
import { readJson, removeKey, removePrefix, saveJson } from './storage';

const CACHE = 'campusly-cache:';
const OUTBOX = 'campusly-outbox';

let server = '';
let token = null;
let owner = null;
let waiting = []; // the outbox, also kept in storage
let onUnauthorized = () => {};
let onConnection = () => {};

export const setServer = (s) => { server = s || ''; };
export const setToken = (t) => { token = t; };
export const setOwner = (id) => { owner = id; };
export const setUnauthorizedHandler = (fn) => { onUnauthorized = fn; };
export const setConnectionHandler = (fn) => { onConnection = fn; };
export const fileUrl = (path) => `${server}${path}`;

// A random key for this phone, so admins and new accounts are asked for an email code only on new devices.
let device = null;
export async function deviceKey() {
  if (device) return device;
  device = await readJson('campusly-device');
  if (!device || String(device).length < 20) {
    device = `m-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
    await saveJson('campusly-device', device);
  }
  return device;
}

export class ApiError extends Error {
  constructor(status, message, fields) {
    super(message);
    this.status = status;
    this.fields = fields || {};
  }
}

// Turns what people type or scan into "http://192.168.0.12:5000". Returns null if it is not an address.
export function cleanAddress(input) {
  let s = String(input || '').trim();
  const typedScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(s);
  if (!typedScheme) {
    const local = /^(\d{1,3}\.){3}\d{1,3}(:|\/|$)/.test(s) || /^localhost(:|\/|$)/i.test(s);
    s = `${local ? 'http' : 'https'}://${s}`;
  }
  const m = s.match(/^(https?):\/\/([a-z0-9.-]+)(:\d{1,5})?(?:[/?#].*)?$/i);
  if (!m || !/^(localhost|.+\..+)$/i.test(m[2])) return null;
  const isIp = /^(\d{1,3}\.){3}\d{1,3}$/.test(m[2]);
  return `${m[1].toLowerCase()}://${m[2].toLowerCase()}${m[3] || (isIp && !typedScheme ? `:${DEFAULT_PORT}` : '')}`;
}

// The time limit covers the whole exchange, including reading the answer.
async function request(url, options, ms) {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), ms);
  try {
    const res = await fetch(url, { ...options, signal: stop.signal });
    const text = await res.text();
    let data = null;
    try { data = JSON.parse(text); } catch { /* not JSON */ }
    return { ok: res.ok, status: res.status, data };
  } finally { clearTimeout(timer); }
}

// True when a Campusly server answers at this address.
export async function checkServer(address) {
  try {
    const r = await request(`${address}${API_PREFIX}/health`, {}, HEALTH_TIMEOUT_MS);
    return r.ok && !!r.data && r.data.ok === true;
  } catch { return false; }
}

const cacheKey = (path, who) => `${CACHE}${who}:${path}`;
export function cachePut(path, data, who = owner) {
  if (!who || path.includes('?after=') || path.startsWith('/auth/')) return;
  saveJson(cacheKey(path, who), data);
}

// `fresh: true` means a saved copy is not good enough.
export async function api(path, { method = 'GET', body, form, fresh } = {}) {
  const sentToken = token;
  const who = owner;
  const headers = {};
  if (sentToken) headers.Authorization = `Bearer ${sentToken}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const isGet = method === 'GET';
  const limit = isGet ? READ_TIMEOUT_MS : WRITE_TIMEOUT_MS;
  let r;
  try {
    r = await request(
      `${server}${API_PREFIX}${path}`,
      { method, headers, body: form || (body === undefined ? undefined : JSON.stringify(body)) },
      form ? UPLOAD_TIMEOUT_MS : limit,
    );
  } catch {
    onConnection(false);
    if (isGet && !fresh && who) {
      const saved = await readJson(cacheKey(path, who));
      if (saved) return saved;
    }
    throw new ApiError(0, isGet ? S.offline.notSaved : S.offline.tryAgain);
  }
  onConnection(true);
  // The person signed out, or changed account, while this was on its way.
  if (sentToken !== token) throw new ApiError(-1, S.error.generic);
  if (!r.ok || !r.data) {
    if (r.status === 401 && sentToken) onUnauthorized();
    throw new ApiError(r.ok ? 502 : r.status, (r.data && r.data.message) || S.error.generic, r.data && r.data.fields);
  }
  if (isGet) cachePut(path, r.data, who);
  return r.data;
}

// --- Outbox: items look like { key, owner, path, body, queuedAt } ---
const saveOutbox = () => saveJson(OUTBOX, waiting);
export const outbox = {
  async load() { waiting = (await readJson(OUTBOX)) || []; },
  mine: () => waiting.filter((i) => i.owner === owner),
  // Returns false when the phone could not save it.
  async add(path, body) {
    const item = { key: `${Date.now()}-${Math.random()}`, owner, path, body, queuedAt: Date.now() };
    waiting = [...waiting, item];
    if (await saveOutbox()) return true;
    waiting = waiting.filter((i) => i !== item);
    return false;
  },
  async remove(item) {
    waiting = waiting.filter((i) => i.key !== item.key);
    await saveOutbox();
  },
};

// A report can reach the server while the answer is lost. Look before sending it a second time.
// Messages do not need this: the server recognises their clientId.
async function reportArrived({ body, queuedAt }) {
  const { reports } = await api('/reports/mine', { fresh: true });
  return reports.some((r) => r.title === body.title.trim() && r.description === body.description.trim()
    && new Date(r.createdAt).getTime() > queuedAt - 10 * 60 * 1000);
}

async function flush() {
  let sent = 0;
  let refused = '';
  for (const item of outbox.mine()) {
    try {
      if (item.path !== '/reports' || !(await reportArrived(item))) await api(item.path, { method: 'POST', body: item.body });
      sent += 1;
    } catch (e) {
      // Offline, signed out, too many requests or a server problem: keep it and try again later.
      if (e.status <= 0 || e.status === 401 || e.status === 429 || e.status >= 500) break;
      refused = refused || e.message;
    }
    await outbox.remove(item);
  }
  return { sent, refused };
}

// Sends what was written offline. Returns how many went through and the first reason for a refusal.
let flushing = null;
export function flushOutbox() {
  if (!flushing) flushing = flush().finally(() => { flushing = null; });
  return flushing;
}

// Signing out: nothing of this person stays on the phone.
export async function clearPersonalData() {
  waiting = [];
  await Promise.all([removePrefix(CACHE), removePrefix('campusly-nearby:'), removeKey(OUTBOX), removeKey('campusly-me')]);
}
