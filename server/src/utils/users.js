const bcrypt = require('bcryptjs');
const store = require('../store');
const { accessOf, planByKey } = require('../config/plans');

const hashPassword = (plain) => bcrypt.hash(String(plain), 11);
const checkPassword = (user, plain) => bcrypt.compare(String(plain), user.passwordHash);
// Used when the account does not exist, so a wrong ID takes as long to answer as a wrong password.
const DUMMY_HASH = bcrypt.hashSync('campusly-not-a-real-password', 11);
const checkMissingUser = (plain) => bcrypt.compare(String(plain), DUMMY_HASH).then(() => false);

// Rules for a new password. Returns a message, or '' when the password is fine.
// bcrypt only reads the first 72 bytes, so longer passwords are refused instead of silently cut.
const COMMON = new Set(['password', 'password1', 'password123', '12345678', '123456789', '1234567890', 'qwertyuiop', 'qwerty123',
  'iloveyou', '11111111', '00000000', 'abc12345', 'abcd1234', 'admin123', 'student123', 'faculty123', 'staff123', 'owner123', 'company123',
  'campusly', 'campusly123', 'bangladesh', 'welcome1', 'letmein123']);
function passwordProblem(pw) {
  const s = String(pw == null ? '' : pw);
  if (s.length < 8) return 'Use at least 8 characters.';
  if (Buffer.byteLength(s) > 72) return 'Use at most 72 characters.';
  if (COMMON.has(s.toLowerCase())) return 'This password is too common. Choose a different one.';
  if (/^(.)\1+$/.test(s)) return 'Do not repeat one character. Choose a different password.';
  return '';
}
const isAdmin = (u) => u.role === 'admin';

// The institution summary sent with every signed-in user.
const FEATURE_DEFAULTS = { results: false, notices: true, waitlist: true };
const featuresOf = (i) => ({ ...FEATURE_DEFAULTS, ...((i && i.features) || {}) });
const instPublic = (i) => (i ? { id: i.id, type: i.type, name: i.name, shortName: i.shortName, city: i.city, features: featuresOf(i) } : null);

// The institution's plan and whether it is usable right now.
function instAccess(i) {
  if (!i) return null;
  const a = accessOf(i);
  const s = i.subscription || {};
  const plan = planByKey(s.plan);
  return { ...a, plan: plan ? plan.name : null, planKey: s.plan || null, endsAt: s.endsAt || null, trial: !!s.trial };
}

// What the browser is allowed to see about a user (never the password hash).
function toPublic(u) {
  const out = { id: u.id, role: u.role, name: u.name, email: u.email || '', emailVerified: !!u.emailVerified, mustChangePassword: !!u.mustChangePassword };
  if (u.role === 'superadmin' || u.role === 'company') {
    out.title = u.title || (u.role === 'superadmin' ? 'Owner' : 'Company staff');
    return out;
  }
  out.phone = u.phone || '';
  out.smsAlerts = !!u.phone && u.smsAlerts !== false;
  const inst = store.instById(u.institutionId);
  out.institution = instPublic(inst);
  out.access = instAccess(inst);
  if (u.role === 'student') {
    Object.assign(out, { sid: u.sid, dept: u.dept, advisorId: u.advisorId || null, courses: u.courses || [] });
  }
  if (u.role === 'parent') Object.assign(out, { children: (u.childIds || []).map((id) => store.userById(id)).filter(Boolean).map((c) => ({ id: c.id, name: c.name, sid: c.sid, group: c.dept })) });
  if (u.role === 'faculty') Object.assign(out, { title: u.title || '', room: u.room || '', hours: u.hours || [] });
  if (u.role === 'staff') Object.assign(out, { title: u.title || '', office: u.office, isAdmin: false });
  if (u.role === 'admin') Object.assign(out, { title: u.title || 'Administrator', isAdmin: true });
  // Extra jobs this person does for the institution (account support, results, message holds).
  if (u.role === 'staff' || u.role === 'admin') out.duties = require('./duties').dutiesOf(u, inst);
  // Departments this person runs course registration for (universities only).
  if (u.role !== 'student') out.registrarDepts = require('./registration').registrarDepts(u, inst);
  return out;
}

// A demo account: made-up email, public practice data. Never the Campusly owner or team, whatever the flag says.
const isDemoAccount = (u) => !!(u && u.isDemo && String(process.env.DEMO_MODE).toLowerCase() !== 'false'
  && u.role !== 'superadmin' && u.role !== 'company');

module.exports = { isDemoAccount, featuresOf, hashPassword, checkPassword, checkMissingUser, passwordProblem, isAdmin, toPublic, instPublic, instAccess };
