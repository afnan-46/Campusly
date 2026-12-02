// SMS alerts. The provider is chosen by SMS_PROVIDER:
//   simulated (default)  sends nothing, only writes to the console and the smsLog collection
//   http                 any HTTP SMS gateway, set up with SMS_API_URL, SMS_API_KEY and SMS_SENDER_ID
const store = require('../store');
const { accessOf } = require('../config/plans');
const { isCampus } = require('./campus');

const PHONE_RE = /^(\+?88)?01[3-9]\d{8}$/;
const DAILY_LIMIT = 20; // per person
const MAX_CHARS = 159;
const TIMEOUT_MS = 8000;
const PARALLEL = 5; // a big import must not open hundreds of connections at once

// 01712345678, +8801712345678 and 8801712345678 all become 8801712345678. Anything else becomes ''.
function normalisePhone(v) {
  const p = String(v == null ? '' : v).replace(/[\s-]/g, '');
  return PHONE_RE.test(p) ? `88${p.slice(-11)}` : '';
}
const maskPhone = (p) => `${p.slice(0, 5)}*****${p.slice(-3)}`;

// Saves a person's number. Alerts start on; an earlier "off" is remembered.
function setPhone(user, phone) {
  user.phone = phone;
  if (phone && user.smsAlerts === undefined) user.smsAlerts = true;
}

const PROVIDERS = {
  async simulated({ to, text }) {
    console.log(`[SMS simulated] to ${maskPhone(to)}: ${text}`);
    return 'simulated';
  },
  // If SMS_API_URL contains {to} (also {text}, {key}, {sender}), they are filled in and the URL is called with GET.
  // Otherwise the message is sent as a JSON POST with the key as a Bearer token.
  async http({ to, text }) {
    const { SMS_API_URL: url, SMS_API_KEY: key = '', SMS_SENDER_ID: sender = '' } = process.env;
    if (!url) throw new Error('SMS_API_URL is not set');
    const signal = AbortSignal.timeout(TIMEOUT_MS);
    const values = { to, text, key, sender };
    const res = url.includes('{to}')
      ? await fetch(url.replace(/\{(to|text|key|sender)\}/g, (_, k) => encodeURIComponent(values[k])), { signal })
      : await fetch(url, {
        method: 'POST', signal,
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
        body: JSON.stringify({ to, text, sender }),
      });
    if (res.body) res.body.cancel().catch(() => {});
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return 'sent';
  },
};

const waiting = [];
let running = 0;

async function deliver(entry) {
  try {
    const send = PROVIDERS[entry.provider];
    if (!send) throw new Error('SMS_PROVIDER is not known');
    entry.status = await send(entry);
  } catch (e) {
    entry.status = 'failed';
    // Only our own short messages are printed: a fetch error can contain the URL, and so the key and the number.
    const why = /^(HTTP \d+|SMS_\w+ is not \w+)$/.test(e.message) ? e.message : e.name;
    console.error(`SMS to ${maskPhone(entry.to)} failed: ${why}`);
  }
  store.save();
}

function pump() {
  while (running < PARALLEL && waiting.length) {
    running += 1;
    deliver(waiting.shift()).finally(() => { running -= 1; pump(); });
  }
}

// Queues one SMS and returns at once, so a slow or broken gateway never holds up the request.
// hidden: keep it off the admin's SMS log page (used for anonymous reports).
// The caller saves the store afterwards.
function sendSms(user, text, { hidden = false } = {}) {
  const inst = user && store.instById(user.institutionId);
  const to = user && normalisePhone(user.phone);
  if (!inst || !to || user.smsAlerts === false) return;
  if (!(inst.sms && inst.sms.enabled) || accessOf(inst).state !== 'active') return;

  const today = new Date(new Date().setHours(0, 0, 0, 0)).toISOString();
  // This scans the whole log, which store.js keeps in memory. Archive old entries if it passes about 50,000.
  const sentToday = store.db.smsLog.filter((s) => s.userId === user.id && s.createdAt >= today).length;
  const provider = process.env.SMS_PROVIDER || 'simulated';
  let status = 'queued';
  if (sentToday >= DAILY_LIMIT) status = 'limit';
  else if (isCampus() && provider === 'http') status = 'offline'; // campus-server mode never uses the internet
  const entry = {
    id: store.newId(), institutionId: inst.id, userId: user.id, to, text: text.slice(0, MAX_CHARS),
    status, provider, hidden, createdAt: store.now(),
  };
  store.db.smsLog.push(entry);
  if (entry.status === 'queued') { waiting.push(entry); pump(); }
}

// Messages still waiting when the server stopped were never confirmed. They are not sent again.
function closeInterrupted() {
  const stuck = store.db.smsLog.filter((s) => s.status === 'queued');
  stuck.forEach((s) => { s.status = 'failed'; });
  if (stuck.length) store.save();
}

module.exports = { PHONE_RE, DAILY_LIMIT, normalisePhone, maskPhone, setPhone, sendSms, closeInterrupted };
