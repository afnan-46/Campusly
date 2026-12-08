// Server-side sessions. Every sign-in creates a session record; the login token carries its id.
// A session can be ended at any time (logout, "sign out everywhere", password change),
// and it also ends by itself after a fixed time (absolute) or after a period of no use (idle).
const crypto = require('crypto');
const store = require('../store');

const PRIVILEGED = ['admin', 'superadmin', 'company']; // these get shorter sessions
const MAX_PER_USER = 5; // signing in on a 6th device ends the oldest session
const TOUCH_EVERY_MS = 60 * 1000; // "last seen" is saved at most once a minute

const num = (key, fallback) => {
  const v = Number(process.env[key]);
  return Number.isFinite(v) && v > 0 ? v : fallback;
};

// How long a session may last: { absolute, idle } in milliseconds.
function limitsFor(role) {
  if (PRIVILEGED.includes(role)) {
    return { absolute: num('SESSION_ADMIN_HOURS', 12) * 3600e3, idle: num('SESSION_ADMIN_IDLE_MINUTES', 120) * 60e3 };
  }
  return { absolute: num('SESSION_DAYS', 7) * 86400e3, idle: num('SESSION_IDLE_HOURS', 24) * 3600e3 };
}

// A short, readable description of the browser or phone, for the "your devices" list.
function describeDevice(ua = '') {
  const s = String(ua);
  const os = /iPhone|iPad|iOS/.test(s) ? 'iPhone/iPad' : /Android/.test(s) ? 'Android' : /Windows/.test(s) ? 'Windows'
    : /Mac OS X|Macintosh/.test(s) ? 'Mac' : /Linux/.test(s) ? 'Linux' : /Expo|okhttp|CFNetwork/.test(s) ? 'Campusly app' : 'Unknown device';
  const app = /Edg\//.test(s) ? 'Edge' : /OPR\//.test(s) ? 'Opera' : /Chrome\//.test(s) ? 'Chrome' : /Firefox\//.test(s) ? 'Firefox'
    : /Safari\//.test(s) ? 'Safari' : '';
  return app ? `${app} on ${os}` : os;
}

function active(s, now = Date.now()) {
  if (!s || s.revokedAt) return false;
  if (now >= new Date(s.expiresAt).getTime()) return false;
  const { idle } = limitsFor(s.role);
  return now - new Date(s.lastSeenAt).getTime() < idle;
}

// Starts a session for a user who just signed in. `req` is optional (used for the device name and address).
function create(user, req) {
  const { db } = store;
  const now = Date.now();
  const { absolute } = limitsFor(user.role);
  const session = {
    id: crypto.randomBytes(24).toString('hex'),
    userId: user.id,
    role: user.role,
    createdAt: new Date(now).toISOString(),
    lastSeenAt: new Date(now).toISOString(),
    expiresAt: new Date(now + absolute).toISOString(),
    ip: req ? String(req.ip || '').slice(0, 64) : '',
    device: describeDevice(req && req.headers ? req.headers['user-agent'] : ''),
  };
  db.sessions.push(session);
  // Keep at most MAX_PER_USER live sessions per person: end the oldest ones.
  const mine = db.sessions.filter((s) => s.userId === user.id && active(s, now)).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  while (mine.length > MAX_PER_USER) mine.shift().revokedAt = new Date(now).toISOString();
  store.save();
  return session;
}

// Returns the live session with this id for this user, or null. Also records "last seen".
function validate(sid, userId) {
  const s = store.db.sessions.find((x) => x.id === sid);
  if (!s || s.userId !== userId || !active(s)) return null;
  const now = Date.now();
  if (now - new Date(s.lastSeenAt).getTime() > TOUCH_EVERY_MS) {
    s.lastSeenAt = new Date(now).toISOString();
    store.save();
  }
  return s;
}

function revoke(sid) {
  const s = store.db.sessions.find((x) => x.id === sid);
  if (s && !s.revokedAt) { s.revokedAt = new Date().toISOString(); store.save(); return true; }
  return false;
}

// Ends every session of a person, except (optionally) the one making this request.
function revokeAll(userId, exceptSid) {
  const at = new Date().toISOString();
  let n = 0;
  store.db.sessions.forEach((s) => {
    if (s.userId === userId && s.id !== exceptSid && !s.revokedAt) { s.revokedAt = at; n += 1; }
  });
  if (n) store.save();
  return n;
}

const listFor = (userId) => store.db.sessions.filter((s) => s.userId === userId && active(s))
  .sort((a, b) => b.lastSeenAt.localeCompare(a.lastSeenAt));

// Removes sessions that ended more than a day ago.
function purge() {
  const cutoff = Date.now() - 86400e3;
  const before = store.db.sessions.length;
  store.db.sessions = store.db.sessions.filter((s) => {
    const ended = s.revokedAt ? new Date(s.revokedAt).getTime() : Math.min(new Date(s.expiresAt).getTime(), new Date(s.lastSeenAt).getTime() + limitsFor(s.role).idle);
    return ended > cutoff;
  });
  if (store.db.sessions.length !== before) store.save();
}

module.exports = { create, validate, revoke, revokeAll, listFor, purge, limitsFor, active, describeDevice };
