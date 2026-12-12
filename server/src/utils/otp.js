// One-time email codes: 6 digits, valid for 10 minutes, at most 5 tries.
// Used to verify an email, to sign in on a new device (admins), and to set or reset a password.
// Kept in memory: a code simply stops working if the server restarts, and the person asks for a new one.
const crypto = require('crypto');
const { HttpError } = require('./http');
const { sendMail, mailReady, maskEmail } = require('./mail');

const LIFE_MS = 10 * 60 * 1000;
const MAX_TRIES = 5;
const RESEND_MS = 45 * 1000;
const MAX_SENDS_PER_HOUR = 6;

const codes = new Map(); // key -> { hash, email, expiresAt, tries, sends: [time], data }
const challenges = new Map(); // id -> { ...data, expiresAt }

const isProd = () => process.env.NODE_ENV === 'production';
const hash = (key, code) => crypto.createHash('sha256').update(`${key}:${code}`).digest('hex');
const newCode = () => String(crypto.randomInt(0, 1000000)).padStart(6, '0');

const demoOn = () => String(process.env.DEMO_MODE).toLowerCase() !== 'false';
// When a code is shown on screen instead of emailed:
//  - demo accounts (their emails are made up), always while demo mode is on, even when email is set up;
//  - anything else only when email is not set up: on a development computer, or where the caller allows it (demo sign-ups).
function canShowCode({ demo, fallback } = {}) {
  if (demo && demoOn()) return true;
  if (mailReady()) return false;
  return !isProd() || !!demo || !!fallback;
}
// Whether codes can reach this person at all.
const canDeliver = (opts = {}) => mailReady() || canShowCode(opts);

// Creates (or replaces) the code for `key` and emails it. Returns what the screen may show.
async function send(key, { email, subject, heading, lines, data, demo, fallback }) {
  if (!email) throw new HttpError(400, 'This account has no email address.');
  const now = Date.now();
  const old = codes.get(key);
  const sends = (old ? old.sends : []).filter((t) => now - t < 3600e3);
  if (old && now - sends[sends.length - 1] < RESEND_MS) {
    const s = Math.ceil((RESEND_MS - (now - sends[sends.length - 1])) / 1000);
    throw new HttpError(429, `Please wait ${s} seconds before asking for another code.`);
  }
  if (sends.length >= MAX_SENDS_PER_HOUR) throw new HttpError(429, 'Too many codes were sent. Please try again in an hour.');
  if (!canDeliver({ demo, fallback })) {
    throw new HttpError(503, 'Email is not set up on this Campusly server yet, so codes cannot be sent. Please contact your institution\'s account support office.');
  }
  const code = newCode();
  codes.set(key, { hash: hash(key, code), email, expiresAt: now + LIFE_MS, tries: 0, sends: [...sends, now], data: data || {} });
  const onScreen = canShowCode({ demo, fallback });
  const out = { minutes: LIFE_MS / 60000 };
  if (demo && demoOn()) {
    out.devCode = code; // a demo account's email is made up: never send it
    return out;
  }
  const result = await sendMail({ to: email, subject, heading, code, lines: [...(lines || []), 'The code works for 10 minutes. Never share it with anyone, not even Campusly staff.'] });
  if (mailReady() && !result.sent) {
    codes.delete(key);
    throw new HttpError(502, 'We could not send the email right now. Please try again in a minute.');
  }
  if (result.sent) out.sentTo = maskEmail(email); // only say "we sent it" when an email really went out
  if (onScreen) out.devCode = code;
  return out;
}

// Checks a code. Returns the data stored with it, and removes it so it cannot be used twice.
function check(key, code) {
  const c = codes.get(key);
  const typed = String(code || '').replace(/\D/g, '');
  if (!c || c.expiresAt < Date.now()) {
    codes.delete(key);
    throw new HttpError(400, 'This code has expired. Ask for a new one.');
  }
  if (typed.length !== 6 || hash(key, typed) !== c.hash) {
    c.tries += 1;
    if (c.tries >= MAX_TRIES) {
      codes.delete(key);
      throw new HttpError(400, 'Too many wrong codes. Ask for a new one.');
    }
    throw new HttpError(400, `That code is not correct. ${MAX_TRIES - c.tries} ${MAX_TRIES - c.tries === 1 ? 'try' : 'tries'} left.`);
  }
  codes.delete(key);
  return { ...c.data, email: c.email };
}
const has = (key) => { const c = codes.get(key); return !!(c && c.expiresAt > Date.now()); };
const drop = (key) => codes.delete(key);

// A short-lived ticket that links a sign-in step to the next one, without a token.
function openChallenge(data) {
  const id = crypto.randomBytes(18).toString('base64url');
  challenges.set(id, { ...data, expiresAt: Date.now() + 15 * 60 * 1000 });
  return id;
}
function getChallenge(id) {
  const c = challenges.get(String(id || ''));
  if (!c || c.expiresAt < Date.now()) {
    challenges.delete(String(id || ''));
    throw new HttpError(400, 'This sign-in step has expired. Please start again.');
  }
  return c;
}
const closeChallenge = (id) => challenges.delete(String(id || ''));

const timer = setInterval(() => {
  const now = Date.now();
  for (const [k, c] of codes) if (c.expiresAt < now && !c.sends.some((t) => now - t < 3600e3)) codes.delete(k);
  for (const [k, c] of challenges) if (c.expiresAt < now) challenges.delete(k);
}, 10 * 60 * 1000);
timer.unref();

module.exports = { send, check, has, drop, openChallenge, getChallenge, closeChallenge, canDeliver, canShowCode };
