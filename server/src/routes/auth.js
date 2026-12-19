const express = require('express');
const crypto = require('crypto');
const rateLimit = require('express-rate-limit');
const store = require('../store');
const { notify, notifyCompany } = require('../utils/notify');
const { isDemoAccount } = require('../utils/users');
const otp = require('../utils/otp');
const devices = require('../utils/devices');
const { dutyPeople } = require('../utils/duties');
const { hashPassword, checkPassword, checkMissingUser, passwordProblem, toPublic, instPublic, instAccess } = require('../utils/users');
const sessions = require('../utils/sessions');
const throttle = require('../utils/throttle');
const { planByKey } = require('../config/plans');
const { requireAuth, signToken } = require('../middleware/auth');
const { HttpError, ah } = require('../utils/http');
const { normalisePhone, setPhone } = require('../utils/sms');
const { TERMS } = require('../config/terms');

const router = express.Router();
const ROLES = ['student', 'faculty', 'staff', 'admin', 'parent'];
const roleLabel = (role, t) => ({ student: 'Student', faculty: t.teacher, staff: 'Office staff', admin: 'Admin', parent: 'Guardian' }[role]);
const DEMO_PASSWORDS = { student: 'student123', faculty: 'faculty123', staff: 'staff123', admin: 'admin123', parent: 'parent123' };
const demoMode = () => String(process.env.DEMO_MODE).toLowerCase() !== 'false';
const SID_RE = /^[A-Za-z0-9][A-Za-z0-9\-/. ]{1,23}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

// Slow down password guessing.
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, limit: 40, standardHeaders: true, legacyHeaders: false,
  message: { message: 'Too many attempts. Please wait a few minutes and try again.' },
});

function needInst(id) {
  const inst = store.instById(id);
  if (!inst) throw new HttpError(400, 'Choose your institution first.');
  return inst;
}
// Finds a member of one institution by email or student ID / roll.
const findMember = (inst, id) => store.db.users.find((u) => u.institutionId === inst.id
  && ((u.email && u.email.toLowerCase() === id) || (u.sid && u.sid.toLowerCase() === id)));

// POST /api/auth/lookup  { identifier }  Step 1 of sign-in: which institution(s) is this email or ID at?
router.post('/lookup', authLimiter, (req, res) => {
  const id = String((req.body || {}).identifier || '').trim().toLowerCase();
  if (id.length < 3) throw new HttpError(400, 'Enter your email or student ID.');
  const matches = store.db.users
    .filter((u) => u.institutionId && ((u.email && u.email.toLowerCase() === id) || (u.sid && u.sid.toLowerCase() === id)))
    .map((u) => {
      const inst = store.instById(u.institutionId);
      return inst && { institution: { ...instPublic(inst), access: instAccess(inst) }, role: u.role, roleLabel: roleLabel(u.role, TERMS[inst.type]), status: u.status || 'active', setup: !u.passwordHash };
    })
    .filter(Boolean)
    .sort((a, b) => a.institution.name.localeCompare(b.institution.name));
  const company = store.db.users.some((u) => (u.role === 'superadmin' || u.role === 'company') && u.email === id);
  if (!matches.length && !company) throw new HttpError(404, 'We could not find an account with this email or ID. Check it, or visit your institution\'s account support office.');
  res.json({ matches, company });
});

// ---------- Email codes at sign-in ----------
// After the right password, some sign-ins need one more step: a 6-digit code sent to the person's email.
//  - Everyone, once: the first sign-in proves the email is really theirs.
//  - Admins, registrars, the fees office and the Campusly team: on every device they have not confirmed before.
// Demo accounts (in demo mode) skip the code, because their emails are not real.
const PRIVILEGED = ['admin', 'superadmin', 'company'];
function codeReason(user, deviceKey) {
  if (isDemoAccount(user)) return null;
  if (!otp.canDeliver()) return null; // email is not set up (a warning is printed when the server starts)
  if (!user.email || !user.emailVerified) return 'verify';
  if (isPrivileged(user) && !devices.trusted(user, deviceKey)) return 'device';
  return null;
}
// Registrars and the fees office handle records and money, so they confirm new devices too.
function isPrivileged(user) {
  if (PRIVILEGED.includes(user.role)) return true;
  const inst = user.institutionId && store.instById(user.institutionId);
  if (!inst) return false;
  const { hasDuty } = require('../utils/duties');
  return require('../utils/registration').registrarDepts(user, inst).length > 0 || hasDuty(user, inst, 'fees');
}
const codeMail = (user, reason) => ({
  subject: `Your Campusly sign-in code`,
  heading: reason === 'verify' ? `Hi ${user.name.split(' ')[0]}, confirm your email` : `Hi ${user.name.split(' ')[0]}, confirm it is you`,
  lines: [reason === 'verify'
    ? 'Enter this code in Campusly to confirm this email belongs to you. You only do this once.'
    : 'Someone (hopefully you) signed in to your Campusly account on a new device. Enter this code to continue.'],
});

// Either signs the person in, or starts the email-code step.
async function finishSignIn(req, res, user) {
  const deviceKey = (req.body || {}).deviceKey;
  const reason = codeReason(user, deviceKey);
  if (!reason) return res.json({ token: signToken(user, req), user: toPublic(user) });
  const challenge = otp.openChallenge({ userId: user.id, reason });
  if (!user.email) return res.json({ step: 'email', challenge, name: user.name });
  const sent = await otp.send(`login:${user.id}`, { email: user.email, ...codeMail(user, reason) });
  return res.json({ step: 'code', challenge, reason, ...sent });
}

// POST /api/auth/login  { institutionId, identifier, password, role?, deviceKey? }
router.post('/login', authLimiter, ah(async (req, res) => {
  const { institutionId, role, identifier, password } = req.body || {};
  const inst = needInst(institutionId);
  const t = TERMS[inst.type];
  const id = String(identifier || '').trim().toLowerCase();
  if (!id || !password) throw new HttpError(400, 'Enter your ID or email and your password.');
  const user = findMember(inst, id);
  throttle.check(inst.id, id, user);
  if (user && !user.passwordHash) {
    throw new HttpError(400, 'You have not chosen a password yet. Use "First time or forgot password?" to get a code by email.');
  }
  if (!user || !(await (user ? checkPassword(user, password) : checkMissingUser(password)))) {
    throttle.fail(inst.id, id, user);
    throw new HttpError(401, `That password is not correct for ${inst.name}.`);
  }
  throttle.clear(inst.id, id, user);
  statusCheck(user, inst);
  if (role && user.role !== role) {
    throw new HttpError(400, `This is ${user.role === 'admin' ? 'an' : 'a'} ${roleLabel(user.role, t).toLowerCase()} account.`);
  }
  await finishSignIn(req, res, user);
}));

function statusCheck(user, inst) {
  if (user.status === 'pending') throw new HttpError(403, `Your account is waiting for approval by ${inst.name}'s admin. You can sign in once it is approved.`);
  if (user.status === 'blocked') throw new HttpError(403, `Your account is blocked${user.blockedReason ? `: ${user.blockedReason}` : ''}. Please visit ${inst.name}'s account support office.`);
  if (user.status === 'rejected') throw new HttpError(403, `${inst.name}'s admin did not approve this account. Please contact your institution.`);
}

// POST /api/auth/otp/email  { challenge, email }  An account without an email adds one now.
router.post('/otp/email', authLimiter, ah(async (req, res) => {
  const c = otp.getChallenge((req.body || {}).challenge);
  const user = store.userById(c.userId);
  if (!user) throw new HttpError(400, 'Please start again.');
  const email = String((req.body || {}).email || '').trim().toLowerCase();
  if (!EMAIL_RE.test(email)) throw new HttpError(400, 'Please fix the highlighted fields.', { email: 'Enter a valid email, for example name@gmail.com.' });
  const taken = store.db.users.some((u) => u.id !== user.id && u.email && u.email.toLowerCase() === email
    && (user.institutionId ? u.institutionId === user.institutionId : !u.institutionId));
  if (taken) throw new HttpError(400, 'Please fix the highlighted fields.', { email: 'Another account already uses this email.' });
  c.newEmail = email;
  const sent = await otp.send(`login:${user.id}`, { email, ...codeMail(user, 'verify') });
  res.json({ step: 'code', challenge: (req.body || {}).challenge, reason: 'verify', ...sent });
}));

// POST /api/auth/otp/resend  { challenge }
router.post('/otp/resend', authLimiter, ah(async (req, res) => {
  const c = otp.getChallenge((req.body || {}).challenge);
  const user = store.userById(c.userId);
  if (!user) throw new HttpError(400, 'Please start again.');
  const email = c.newEmail || user.email;
  const sent = await otp.send(`login:${user.id}`, { email, ...codeMail(user, c.reason) });
  res.json({ step: 'code', challenge: (req.body || {}).challenge, reason: c.reason, ...sent });
}));

// POST /api/auth/otp/verify  { challenge, code, deviceKey, trust }  Finishes the sign-in.
router.post('/otp/verify', authLimiter, ah(async (req, res) => {
  const { challenge, code, deviceKey } = req.body || {};
  const c = otp.getChallenge(challenge);
  const user = store.userById(c.userId);
  if (!user) throw new HttpError(400, 'Please start again.');
  const got = otp.check(`login:${user.id}`, code);
  otp.closeChallenge(challenge);
  if (c.newEmail && got.email === c.newEmail) user.email = c.newEmail;
  user.emailVerified = true;
  user.emailVerifiedAt = store.now();
  if ((req.body || {}).trust !== false) devices.trust(user, deviceKey, req);
  store.save();
  res.json({ token: signToken(user, req), user: toPublic(user) });
}));

// POST /api/auth/company-login  { email, password, deviceKey }  Campusly owner and company staff.
router.post(['/company-login', '/owner-login'], authLimiter, ah(async (req, res) => {
  const email = String((req.body || {}).email || '').trim().toLowerCase();
  const user = store.db.users.find((u) => (u.role === 'superadmin' || u.role === 'company') && u.email === email);
  throttle.check('company', email, user);
  if (user && !user.passwordHash) throw new HttpError(400, 'You have not chosen a password yet. Use "First time or forgot password?" to get a code by email.');
  if (!user || !(await (user ? checkPassword(user, (req.body || {}).password || '') : checkMissingUser((req.body || {}).password || '')))) {
    throttle.fail('company', email, user);
    throw new HttpError(401, 'That email or password is not correct.');
  }
  throttle.clear('company', email, user);
  await finishSignIn(req, res, user);
}));

// ---------- Sign in with Google ----------
// The browser gets a signed Google ID token; Google confirms it, and we match its (verified) email.
async function googleEmail(credential) {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  if (!clientId) throw new HttpError(400, 'Google sign-in is not set up on this server.');
  if (typeof credential !== 'string' || credential.length > 4096) throw new HttpError(400, 'Google sign-in failed. Please try again.');
  let info;
  try {
    const r = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(credential)}`);
    info = r.ok ? await r.json() : null;
  } catch { info = null; }
  const okIssuer = info && ['accounts.google.com', 'https://accounts.google.com'].includes(info.iss);
  if (!info || info.aud !== clientId || !okIssuer || String(info.email_verified) !== 'true' || Number(info.exp) * 1000 < Date.now()) {
    throw new HttpError(401, 'Google could not confirm this sign-in. Please try again.');
  }
  return String(info.email).toLowerCase();
}

// POST /api/auth/google  { credential, institutionId? }  Without an institution: the Campusly team.
router.post('/google', authLimiter, ah(async (req, res) => {
  const { credential, institutionId } = req.body || {};
  const email = await googleEmail(credential);
  let user;
  if (institutionId) {
    const inst = needInst(institutionId);
    user = store.db.users.find((u) => u.institutionId === inst.id && u.email && u.email.toLowerCase() === email);
    if (!user) throw new HttpError(404, `${email} is not used by any account at ${inst.name}. Sign in with your password, or ask your institution to add this email.`);
    statusCheck(user, inst);
  } else {
    user = store.db.users.find((u) => (u.role === 'superadmin' || u.role === 'company') && u.email === email);
    if (!user) throw new HttpError(404, `${email} is not a Campusly team account.`);
  }
  // Google has already confirmed the email, so no code is needed.
  user.emailVerified = true;
  devices.trust(user, (req.body || {}).deviceKey, req);
  store.save();
  res.json({ token: signToken(user, req), user: toPublic(user) });
}));

// ---------- First password, or a forgotten one ----------
// The person asks for a code, it goes to the account's email, and with it they choose a new password.
// There are no temporary passwords: nobody else ever knows the password.
const codeLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, limit: 20, standardHeaders: true, legacyHeaders: false,
  message: { message: 'Too many requests. Please try again later.' },
});
function findForCode(body) {
  const id = String(body.identifier || '').trim().toLowerCase();
  if (id.length < 3) throw new HttpError(400, 'Enter your email or student ID.');
  if (body.institutionId) {
    const inst = store.instById(body.institutionId);
    return inst ? findMember(inst, id) || null : null;
  }
  return store.db.users.find((u) => (u.role === 'superadmin' || u.role === 'company') && u.email === id) || null;
}
// Who helps a person whose account has no working email.
function askForHelp(user) {
  const who = user.sid ? `${user.name} (${user.sid})` : `${user.name} (${user.email || 'no email'})`;
  if (user.role === 'admin') {
    notifyCompany(`${who}, an admin of ${(store.instById(user.institutionId) || {}).name || 'an institution'}, cannot get into their account (no working email). Please contact them.`, '/institutions');
  } else if (user.institutionId) {
    const inst = store.instById(user.institutionId);
    dutyPeople(inst, 'accounts').forEach((p) => notify(p.id, `${who} cannot get into their account: it has no email. Check who they are in person, then add their email in Accounts.`, '/accounts'));
  }
}

// POST /api/auth/code/send  { identifier, institutionId? }  Always answers the same, so it does not reveal accounts.
router.post(['/code/send', '/forgot'], codeLimiter, ah(async (req, res) => {
  const body = req.body || {};
  const user = findForCode(body);
  // Demo accounts keep their demo password: their emails are made up, so no code can prove who is asking.
  if (isDemoAccount(user)) throw new HttpError(400, 'This is a demo account. It cannot reset its password; use the demo password you were given.');
  const out = { message: 'If this account has an email, a 6-digit code is on its way. It works for 10 minutes. No email? Visit your institution\'s account support office.' };
  if (!user || !['active', undefined].includes(user.status)) return res.json(out);
  if (!user.email) {
    if (!user.helpAskedAt || Date.now() - new Date(user.helpAskedAt).getTime() > 30 * 60e3) {
      user.helpAskedAt = store.now();
      askForHelp(user);
      store.save();
    }
    return res.json(out);
  }
  const sent = await otp.send(`reset:${user.id}`, {
    email: user.email, subject: 'Your Campusly password code',
    heading: `Hi ${user.name.split(' ')[0]}, here is your code`,
    lines: ['Enter this code in Campusly to choose your password.'],
  });
  res.json({ ...out, devCode: sent.devCode }); // devCode only exists on a computer without email set up
}));

// POST /api/auth/code/reset  { identifier, institutionId?, code, password, deviceKey }  Sets the password and signs in.
router.post('/code/reset', codeLimiter, ah(async (req, res) => {
  const body = req.body || {};
  const user = findForCode(body);
  if (!user || isDemoAccount(user)) throw new HttpError(400, 'This code has expired. Ask for a new one.');
  const problem = passwordProblem(body.password);
  if (problem) throw new HttpError(400, 'Please fix the highlighted fields.', { password: problem });
  otp.check(`reset:${user.id}`, body.code);
  if (user.status && user.status !== 'active') throw new HttpError(403, 'This account cannot sign in right now. Please visit your institution\'s account support office.');
  user.passwordHash = await hashPassword(body.password);
  user.emailVerified = true;
  user.mustChangePassword = false;
  user.passwordSetAt = store.now();
  sessions.revokeAll(user.id); // any old sign-ins end
  devices.trust(user, body.deviceKey, req); // this device just proved the email
  throttle.clear(user.institutionId || 'company', (user.email || '').toLowerCase(), user);
  if (user.sid) throttle.clear(user.institutionId, user.sid.toLowerCase());
  store.save();
  res.json({ token: signToken(user, req), user: toPublic(user), message: 'Your password is saved.' });
}));

// GET /api/auth/join/:code  Public: which institution and class a join code belongs to.
router.get('/join/:code', authLimiter, (req, res) => {
  const jc = findJoinCode(req.params.code);
  if (!jc) throw new HttpError(404, 'This join code is not valid. Check it with your teacher or admin.');
  const inst = store.instById(jc.institutionId);
  const adv = jc.advisorId ? store.userById(jc.advisorId) : null;
  res.json({ code: jc.code, institution: instPublic(inst), group: jc.group, advisor: adv ? adv.name : null, terms: TERMS[inst.type] });
});

function findJoinCode(code) {
  const c = String(code || '').trim().toUpperCase();
  const jc = c && store.db.joinCodes.find((j) => j.code === c && j.active);
  if (!jc || (jc.expiresAt && new Date(jc.expiresAt) < new Date())) return null;
  return store.instById(jc.institutionId) ? jc : null;
}

// Which institution a sign-up is for: from the join code, or chosen from the list.
function signupInst(body) {
  const jc = body.joinCode ? findJoinCode(body.joinCode) : null;
  if (body.joinCode && !jc) throw new HttpError(400, 'Please fix the highlighted fields.', { joinCode: 'This join code is not valid or has expired.' });
  return { jc, inst: jc ? store.instById(jc.institutionId) : needInst(body.institutionId) };
}

// POST /api/auth/register/code  { joinCode | institutionId, email }  Step 1 of signing up: prove the email.
router.post('/register/code', codeLimiter, ah(async (req, res) => {
  const body = req.body || {};
  const { inst } = signupInst(body);
  const email = String(body.email || '').trim().toLowerCase();
  if (!EMAIL_RE.test(email)) throw new HttpError(400, 'Please fix the highlighted fields.', { email: 'Enter a valid email, for example name@gmail.com.' });
  if (findMember(inst, email)) throw new HttpError(400, 'Please fix the highlighted fields.', { email: 'This email already has an account here. Sign in instead.' });
  const sent = await otp.send(`reg:${inst.id}:${email}`, {
    email, fallback: demoMode(), subject: 'Confirm your email for Campusly',
    heading: `Your code for ${inst.name}`, lines: ['Enter this code on the sign-up page to confirm your email.'],
  });
  res.json(sent);
}));

// POST /api/auth/register  Students sign themselves up.
// With a join code they are in at once; without one, the admin approves them first.
router.post('/register', authLimiter, ah(async (req, res) => {
  const { name = '', sid = '', email = '', dept, advisorId, password = '', password2 = '', emailCode } = req.body || {};
  const { jc, inst } = signupInst(req.body || {});
  const t = TERMS[inst.type];
  const { db } = store;
  if (instAccess(inst).state !== 'active') throw new HttpError(403, `${inst.name} is not accepting new sign-ups right now. Please contact your admin.`);
  const plan = planByKey(inst.subscription && inst.subscription.plan);
  const studentCount = db.users.filter((u) => u.institutionId === inst.id && u.role === 'student' && u.status !== 'rejected').length;
  if (plan && plan.limits.students && studentCount >= plan.limits.students) {
    throw new HttpError(403, `${inst.name} has reached its student limit. Please contact your admin.`);
  }
  const errs = {};
  const cleanName = String(name).trim().replace(/\s+/g, ' ');
  const cleanSid = String(sid).trim();
  const cleanEmail = String(email).trim().toLowerCase();
  if (cleanName.split(' ').length < 2) errs.name = 'Enter your full name, first and last.';
  if (!SID_RE.test(cleanSid)) errs.sid = `Enter your ${t.sid.toLowerCase()} (letters, numbers and dashes).`;
  else if (findMember(inst, cleanSid.toLowerCase())) errs.sid = `An account with this ${t.sid.toLowerCase()} already exists. Sign in instead.`;
  if (!EMAIL_RE.test(cleanEmail)) errs.email = 'Enter a valid email. Your sign-in codes go there.';
  else if (findMember(inst, cleanEmail)) errs.email = 'This email is already used by another account.';
  const group = jc ? jc.group : dept;
  if (!inst.groups.includes(group)) errs.dept = `Choose your ${t.group.toLowerCase()}.`;
  let advisor = null;
  const advId = jc ? jc.advisorId : advisorId;
  if (advId) {
    advisor = db.users.find((u) => u.id === advId && u.role === 'faculty' && u.institutionId === inst.id);
    if (!advisor && !jc) errs.advisor = `Choose your ${t.advisorLong.toLowerCase()} from the list.`;
  }
  if (passwordProblem(password)) errs.pw = passwordProblem(password);
  if (password2 !== password) errs.pw2 = 'The passwords do not match.';
  if (Object.keys(errs).length) throw new HttpError(400, 'Please fix the highlighted fields.', errs);
  try {
    otp.check(`reg:${inst.id}:${cleanEmail}`, emailCode);
  } catch (e) {
    throw new HttpError(400, 'Please fix the highlighted fields.', { emailCode: e.message });
  }

  const passwordHash = await hashPassword(password);
  // Check again: another sign-up with the same ID may have finished while hashing.
  if (findMember(inst, cleanSid.toLowerCase())) {
    throw new HttpError(400, 'Please fix the highlighted fields.', { sid: `An account with this ${t.sid.toLowerCase()} already exists. Sign in instead.` });
  }
  const user = {
    id: store.newId(), institutionId: inst.id, role: 'student', name: cleanName, sid: cleanSid, email: cleanEmail,
    passwordHash, emailVerified: true, emailVerifiedAt: store.now(), dept: group, advisorId: advisor ? advisor.id : null,
    courses: db.courses.filter((c) => c.institutionId === inst.id).map((c) => c.code),
    status: jc ? 'active' : 'pending', joinedWith: jc ? jc.code : null, isDemo: false, createdAt: store.now(),
  };
  db.users.push(user);
  if (jc) {
    jc.uses = (jc.uses || 0) + 1;
    notify(user.id, `Welcome to Campusly at ${inst.name}.${advisor ? ` Your ${t.advisor.toLowerCase()} is ${advisor.name}.` : ''}`, '/');
    // Anyone with the code can join, so the teacher checks the new name is really in the class.
    if (advisor) notify(advisor.id, `${cleanName} (${cleanSid}) joined ${group} with class code ${jc.code}. If you do not know this student, tell your admin.`, '/');
    store.save();
    return res.status(201).json({ token: signToken(user, req), user: toPublic(user) });
  }
  devices.trust(user, (req.body || {}).deviceKey, req);
  db.users.filter((u) => u.institutionId === inst.id && u.role === 'admin')
    .forEach((a) => notify(a.id, `${cleanName} (${cleanSid}) signed up and is waiting for your approval.`, '/people?tab=pending'));
  store.save();
  res.status(201).json({ pending: true, institution: inst.name, message: `Your account is waiting for approval by ${inst.name}'s admin. You can sign in once it is approved.` });
}));

// GET /api/auth/me
router.get('/me', requireAuth, (req, res) => res.json({ user: toPublic(req.user) }));

// POST /api/auth/logout  Ends this session on the server, so the token cannot be used again.
router.post('/logout', requireAuth, (req, res) => {
  sessions.revoke(req.session.id);
  res.json({ message: 'Signed out.' });
});

// POST /api/auth/logout-all  Ends every session of this account, on all devices (including this one).
router.post('/logout-all', requireAuth, (req, res) => {
  const ended = sessions.revokeAll(req.user.id);
  res.json({ message: 'Signed out everywhere.', ended });
});

// GET /api/auth/sessions  Your signed-in devices.
router.get('/sessions', requireAuth, (req, res) => {
  res.json({
    sessions: sessions.listFor(req.user.id).map((s) => ({
      id: s.id, device: s.device, ip: s.ip, createdAt: s.createdAt, lastSeenAt: s.lastSeenAt, expiresAt: s.expiresAt, current: s.id === req.session.id,
    })),
  });
});

// DELETE /api/auth/sessions/:id  Signs one of your devices out.
router.delete('/sessions/:id', requireAuth, (req, res) => {
  const s = sessions.listFor(req.user.id).find((x) => x.id === req.params.id);
  if (!s) throw new HttpError(404, 'That device is not signed in.');
  sessions.revoke(s.id);
  res.json({ message: 'Device signed out.' });
});

// PATCH /api/auth/me  { phone, smsAlerts }  Your own mobile number and SMS switch. An empty phone removes it.
router.patch('/me', requireAuth, (req, res) => {
  const u = req.user;
  const { phone, smsAlerts } = req.body || {};
  if (!u.institutionId) throw new HttpError(403, 'SMS alerts are for institution accounts.');
  if (smsAlerts !== undefined && typeof smsAlerts !== 'boolean') throw new HttpError(400, 'Choose on or off for SMS alerts.');
  if (phone !== undefined) {
    const clean = normalisePhone(phone);
    if (String(phone || '').trim() && !clean) {
      throw new HttpError(400, 'Please fix the highlighted fields.', { phone: 'Enter a Bangladeshi mobile number, for example 01712345678.' });
    }
    setPhone(u, clean);
  }
  if (smsAlerts !== undefined) u.smsAlerts = smsAlerts;
  store.save();
  res.json({ user: toPublic(u) });
});

// POST /api/auth/password  { current, password }  Change your own password.
router.post('/password', requireAuth, ah(async (req, res) => {
  const { current = '', password = '' } = req.body || {};
  if (!(await checkPassword(req.user, current))) throw new HttpError(400, 'Your current password is not correct.');
  if (passwordProblem(password)) throw new HttpError(400, passwordProblem(password));
  if (String(password) === String(current)) throw new HttpError(400, 'Choose a new password that is different from the current one.');
  req.user.passwordHash = await hashPassword(password);
  req.user.mustChangePassword = false;
  const ended = sessions.revokeAll(req.user.id, req.session.id); // other devices must sign in again
  store.save();
  res.json({ message: ended ? `Password changed. ${ended} other device${ended === 1 ? ' was' : 's were'} signed out.` : 'Password changed.', user: toPublic(req.user) });
}));

// POST /api/auth/email/code  { email }  Change your own email: a code goes to the new address first.
router.post('/email/code', requireAuth, codeLimiter, ah(async (req, res) => {
  const email = String((req.body || {}).email || '').trim().toLowerCase();
  if (!EMAIL_RE.test(email)) throw new HttpError(400, 'Please fix the highlighted fields.', { email: 'Enter a valid email.' });
  const u = req.user;
  const taken = store.db.users.some((x) => x.id !== u.id && x.email && x.email.toLowerCase() === email
    && (u.institutionId ? x.institutionId === u.institutionId : !x.institutionId));
  if (taken) throw new HttpError(400, 'Please fix the highlighted fields.', { email: 'Another account already uses this email.' });
  const sent = await otp.send(`chg:${u.id}`, { email, subject: 'Confirm your new Campusly email', heading: 'Confirm your new email', lines: ['Enter this code in Campusly to start using this email.'] });
  res.json(sent);
}));

// POST /api/auth/email  { code }
router.post('/email', requireAuth, codeLimiter, (req, res) => {
  const got = otp.check(`chg:${req.user.id}`, (req.body || {}).code);
  req.user.email = got.email;
  req.user.emailVerified = true;
  store.save();
  res.json({ user: toPublic(req.user), message: 'Your email is changed.' });
});

// GET /api/auth/demo-accounts?institution=ID&role=student  (only in demo mode)
router.get('/demo-accounts', (req, res) => {
  if (!demoMode()) return res.json({ enabled: false, accounts: [] });
  // The Campusly owner and office staff are never listed: their passwords are not public.
  if (req.query.role === 'company' || req.query.role === 'superadmin') return res.json({ enabled: false, accounts: [] });
  // Without an institution: a few accounts from each, for the sign-in page's demo list.
  if (!req.query.institution) {
    const pick = ['admin', 'faculty', 'student', 'staff', 'parent'];
    const groups = store.db.institutions.filter((i) => store.db.users.some((u) => u.institutionId === i.id && u.isDemo)).map((i) => ({
      institution: instPublic(i),
      accounts: pick.map((role) => store.db.users.find((u) => u.institutionId === i.id && u.role === role && u.isDemo)).filter(Boolean)
        .map((u) => ({ id: u.id, name: u.name, role: u.role, roleLabel: roleLabel(u.role, TERMS[i.type]), identifier: u.role === 'student' ? u.sid : u.email, password: DEMO_PASSWORDS[u.role] })),
    }));
    return res.json({ enabled: true, groups });
  }
  const inst = store.instById(req.query.institution);
  if (!inst) return res.json({ enabled: true, accounts: [] });
  const role = ROLES.includes(req.query.role) ? req.query.role : 'student';
  const users = store.db.users.filter((u) => u.institutionId === inst.id && u.role === role && u.isDemo);
  res.json({
    enabled: true,
    password: DEMO_PASSWORDS[role],
    accounts: users.map((u) => ({
      id: u.id,
      name: u.name,
      identifier: role === 'student' ? u.sid : u.email,
      sub: role === 'student' ? `${u.sid}, ${u.dept}` : role === 'faculty' ? `${u.email}, ${u.title}` : role === 'staff' ? `${u.email}, ${u.office}` : u.email,
    })),
  });
});

module.exports = router;
