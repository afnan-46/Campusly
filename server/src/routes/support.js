// Account support: the office the admin chose (or the admins) helps people who cannot get into their account.
// They never see or set a password. They can send a code to the person's email, unlock, unblock,
// change the email after checking the person face to face, and sign the account out everywhere.
// Every action is written to the audit log. Admin accounts and other helpers are out of reach:
// an admin's own problem goes to another admin or to Campusly.
const express = require('express');
const store = require('../store');
const { requireAuth } = require('../middleware/auth');
const { HttpError, ah } = require('../utils/http');
const { notify } = require('../utils/notify');
const { instUser, termsOf } = require('../utils/scope');
const { hasDuty } = require('../utils/duties');
const { toPublic } = require('../utils/users');
const { audit } = require('../utils/audit');
const otp = require('../utils/otp');
const sessions = require('../utils/sessions');
const throttle = require('../utils/throttle');
const devices = require('../utils/devices');

const router = express.Router();
router.use(requireAuth, (req, res, next) => {
  if (!req.inst || !hasDuty(req.user, req.inst, 'accounts')) return next(new HttpError(403, 'You do not have access to this.'));
  next();
});

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const clean = (v, max = 200) => String(v == null ? '' : v).trim().replace(/\s+/g, ' ').slice(0, max);

// Who this helper may help: everyone in the institution except admins and the other account helpers.
function canHelp(req, u) {
  if (!u || u.id === req.user.id) return false;
  if (u.role === 'admin') return false;
  if (req.user.role !== 'admin' && hasDuty(u, req.inst, 'accounts')) return false;
  return true;
}
function target(req) {
  const u = instUser(req, req.params.id);
  if (!canHelp(req, u)) throw new HttpError(404, 'You cannot help with this account here.');
  return u;
}

function personOut(req, u) {
  const p = toPublic(u);
  return {
    id: u.id, name: u.name, role: u.role, roleLabel: u.role === 'faculty' ? termsOf(req.inst).teacher : u.role === 'staff' ? 'Office staff' : 'Student',
    sid: u.sid || '', email: u.email || '', emailVerified: !!u.emailVerified, phone: p.phone || '', dept: u.dept || u.office || '',
    status: u.status || 'active', blockedReason: u.status === 'blocked' ? u.blockedReason || '' : '',
    hasPassword: !!u.passwordHash, locked: throttle.isLocked(req.inst.id, u.email, u) || (u.sid ? throttle.isLocked(req.inst.id, u.sid) : false),
    devices: sessions.listFor(u.id).length, needsHelp: !!(u.helpAskedAt && Date.now() - new Date(u.helpAskedAt).getTime() < 7 * 86400e3),
  };
}

// GET /api/support/people?q=  Search by name, ID or email. Without a search: people who asked for help, are blocked or locked.
router.get('/people', (req, res) => {
  const q = clean(req.query.q, 60).toLowerCase();
  const all = store.db.users.filter((u) => u.institutionId === req.inst.id && canHelp(req, u) && u.status !== 'rejected');
  let list;
  if (q.length >= 2) {
    list = all.filter((u) => [u.name, u.sid, u.email].some((v) => v && v.toLowerCase().includes(q))).slice(0, 40);
  } else {
    list = all.map((u) => personOut(req, u)).filter((p) => p.needsHelp || p.status === 'blocked' || p.locked || !p.hasPassword);
    return res.json({ people: list.slice(0, 60), attention: true });
  }
  res.json({ people: list.map((u) => personOut(req, u)), attention: false });
});

// POST /api/support/people/:id/send-code  Emails the person a code to choose a new password.
router.post('/people/:id/send-code', ah(async (req, res) => {
  const u = target(req);
  if (!u.email) throw new HttpError(400, 'This account has no email. Check the person face to face, then add their email first.');
  if (u.status === 'blocked') throw new HttpError(400, 'Unblock the account first.');
  if (require('../utils/users').isDemoAccount(u)) throw new HttpError(400, 'This is a demo account with a made-up email. It keeps its demo password.');
  const sent = await otp.send(`reset:${u.id}`, {
    email: u.email, subject: 'Your Campusly password code',
    heading: `Hi ${u.name.split(' ')[0]}, here is your code`,
    lines: [`${req.inst.name}'s account support sent you this code.`,
      'Open Campusly, choose Sign in, enter your ID or email, then "First time or forgot password?" and enter this code.'],
  });
  delete u.helpAskedAt;
  audit(req, 'Sent a password code', u);
  store.save();
  res.json({ message: `Code sent to ${sent.sentTo}. ${u.name.split(' ')[0]} uses it on the sign-in page to choose a new password.` });
}));

// POST /api/support/people/:id/unlock  Ends the lock after too many wrong passwords.
router.post('/people/:id/unlock', (req, res) => {
  const u = target(req);
  throttle.clear(req.inst.id, (u.email || '').toLowerCase(), u);
  if (u.sid) throttle.clear(req.inst.id, u.sid.toLowerCase());
  audit(req, 'Unlocked sign-in', u);
  store.save();
  res.json({ person: personOut(req, u), message: `${u.name} can try to sign in again.` });
});

// POST /api/support/people/:id/unblock  { note }  The helper read why it was blocked and spoke to the person.
router.post('/people/:id/unblock', (req, res) => {
  const u = target(req);
  if (u.status !== 'blocked') throw new HttpError(400, 'This account is not blocked.');
  const note = clean((req.body || {}).note);
  if (note.length < 5) throw new HttpError(400, 'Write a short note about why you are unblocking it.');
  audit(req, 'Unblocked the account', u, `Was blocked for: ${u.blockedReason || 'no reason given'}. Note: ${note}`);
  u.status = 'active';
  u.unblockedAt = store.now();
  delete u.blockedReason;
  notify(u.id, 'Your account was unblocked. Please follow the message rules: no links or offensive words.', '/messages');
  store.save();
  res.json({ person: personOut(req, u), message: `${u.name} is unblocked.` });
});

// POST /api/support/people/:id/email  { email, checked }  After checking the person face to face.
router.post('/people/:id/email', (req, res) => {
  const u = target(req);
  const email = clean((req.body || {}).email, 120).toLowerCase();
  if (!(req.body || {}).checked) throw new HttpError(400, 'Confirm that you checked who this person is (ID card, face to face).');
  if (!EMAIL_RE.test(email)) throw new HttpError(400, 'Please fix the highlighted fields.', { email: 'Enter a valid email.' });
  if (store.db.users.some((x) => x.id !== u.id && x.institutionId === u.institutionId && (x.email || '').toLowerCase() === email)) {
    throw new HttpError(400, 'Please fix the highlighted fields.', { email: 'Another account here already uses this email.' });
  }
  const old = u.email || '(none)';
  u.email = email;
  u.emailVerified = false; // they confirm it with a code at their next sign-in
  devices.forgetAll(u);
  sessions.revokeAll(u.id);
  audit(req, 'Changed the email', u, `${old} -> ${email}`);
  store.save();
  res.json({ person: personOut(req, u), message: `Email changed. ${u.name.split(' ')[0]} can now use "First time or forgot password?" to get a code there.` });
});

// POST /api/support/people/:id/sign-out  Ends every session (lost phone, shared computer).
router.post('/people/:id/sign-out', (req, res) => {
  const u = target(req);
  const n = sessions.revokeAll(u.id);
  devices.forgetAll(u);
  audit(req, 'Signed out of all devices', u);
  store.save();
  res.json({ person: personOut(req, u), message: n ? `${u.name} was signed out of ${n} device${n === 1 ? '' : 's'}.` : `${u.name} was not signed in anywhere.` });
});

// GET /api/support/log  The latest account help, newest first.
router.get('/log', (req, res) => {
  const list = store.db.audit.filter((a) => a.institutionId === req.inst.id && (a.kind || 'accounts') === 'accounts').slice(-200).reverse();
  res.json({ entries: list.map((a) => ({ id: a.id, byName: a.byName, action: a.action, targetName: a.targetName, note: a.note, createdAt: a.createdAt })) });
});

module.exports = router;
