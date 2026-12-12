// Locks an account for a while after too many wrong passwords (on top of the per-address rate limit).
// Kept in memory: it resets when the server restarts, which is fine for this purpose.
const { HttpError } = require('./http');

const MAX_FAILS = Number(process.env.LOGIN_MAX_FAILS) || 8;
const WINDOW_MS = 15 * 60 * 1000;
const LOCK_MS = 15 * 60 * 1000;
const tries = new Map(); // key -> { n, first, lockedUntil }

const keyOf = (scope, id) => `${scope}:${String(id).toLowerCase().slice(0, 120)}`;

function check(scope, id) {
  const t = tries.get(keyOf(scope, id));
  if (t && t.lockedUntil > Date.now()) {
    const mins = Math.ceil((t.lockedUntil - Date.now()) / 60000);
    throw new HttpError(429, `Too many wrong passwords. This account is locked for ${mins} more minute${mins === 1 ? '' : 's'}.`);
  }
}

function fail(scope, id) {
  const k = keyOf(scope, id);
  const now = Date.now();
  let t = tries.get(k);
  if (!t || now - t.first > WINDOW_MS) t = { n: 0, first: now, lockedUntil: 0 };
  t.n += 1;
  if (t.n >= MAX_FAILS) t.lockedUntil = now + LOCK_MS;
  tries.set(k, t);
}

const clear = (scope, id) => { if (id) tries.delete(keyOf(scope, id)); };
const isLocked = (scope, id) => {
  if (!id) return false;
  const t = tries.get(keyOf(scope, id));
  return !!(t && t.lockedUntil > Date.now());
};

// Drop old entries so the map cannot grow forever.
const timer = setInterval(() => {
  const now = Date.now();
  for (const [k, t] of tries) if (now - t.first > WINDOW_MS && t.lockedUntil < now) tries.delete(k);
}, 10 * 60 * 1000);
timer.unref();

module.exports = { check, fail, clear, isLocked };
