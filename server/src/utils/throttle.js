// Locks an account for a while after too many wrong passwords (on top of the per-address rate limit).
// For a real account the count is also saved on the account, so a server restart (free hosting sleeps
// and wakes often) does not give an attacker a fresh set of tries. Unknown IDs are counted in memory only.
const { HttpError } = require('./http');

const MAX_FAILS = Number(process.env.LOGIN_MAX_FAILS) || 8;
const WINDOW_MS = 15 * 60 * 1000;
const LOCK_MS = 15 * 60 * 1000;
const tries = new Map(); // key -> { n, first, lockedUntil }

const keyOf = (scope, id) => `${scope}:${String(id).toLowerCase().slice(0, 120)}`;

function check(scope, id, user) {
  const lock = user && user.loginFails && user.loginFails.lockedUntil;
  if (lock && new Date(lock).getTime() > Date.now()) {
    const mins = Math.ceil((new Date(lock).getTime() - Date.now()) / 60000);
    throw new HttpError(429, `Too many wrong passwords. This account is locked for ${mins} more minute${mins === 1 ? '' : 's'}.`);
  }
  const t = tries.get(keyOf(scope, id));
  if (t && t.lockedUntil > Date.now()) {
    const mins = Math.ceil((t.lockedUntil - Date.now()) / 60000);
    throw new HttpError(429, `Too many wrong passwords. This account is locked for ${mins} more minute${mins === 1 ? '' : 's'}.`);
  }
}

function fail(scope, id, user) {
  const k = keyOf(scope, id);
  const now = Date.now();
  if (user) {
    let f = user.loginFails;
    if (!f || now - new Date(f.first).getTime() > WINDOW_MS) f = { n: 0, first: new Date(now).toISOString(), lockedUntil: null };
    f.n += 1;
    if (f.n >= MAX_FAILS) f.lockedUntil = new Date(now + LOCK_MS).toISOString();
    user.loginFails = f;
    require('../store').save();
  }
  let t = tries.get(k);
  if (!t || now - t.first > WINDOW_MS) t = { n: 0, first: now, lockedUntil: 0 };
  t.n += 1;
  if (t.n >= MAX_FAILS) t.lockedUntil = now + LOCK_MS;
  tries.set(k, t);
}

const clear = (scope, id, user) => {
  if (id) tries.delete(keyOf(scope, id));
  if (user && user.loginFails) { delete user.loginFails; require('../store').save(); }
};
const isLocked = (scope, id, user) => {
  if (user && user.loginFails && user.loginFails.lockedUntil && new Date(user.loginFails.lockedUntil).getTime() > Date.now()) return true;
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
