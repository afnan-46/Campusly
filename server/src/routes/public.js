// Public pages: plans and prices, and applications from institutions.
const express = require('express');
const rateLimit = require('express-rate-limit');
const store = require('../store');
const { HttpError } = require('../utils/http');
const { notifyCompany } = require('../utils/notify');
const { TYPES } = require('../config/terms');
const { PLANS, CYCLES, TRIAL_DAYS, PAY_TO, priceFor, planByKey, cycleByKey, METHOD_LABEL } = require('../config/plans');
const { clean, EMAIL_RE, PHONE_RE, readPayment } = require('../utils/company');
const { normalisePhone } = require('../utils/sms');
const { hashPassword, passwordProblem } = require('../utils/users');
const sessions = require('../utils/sessions');
const throttle = require('../utils/throttle');
const { ah } = require('../utils/http');

const router = express.Router();
const applyLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, limit: 30, standardHeaders: true, legacyHeaders: false,
  message: { message: 'Too many applications from this network. Please try again later.' },
});

// GET /api/public/plans
router.get('/plans', (req, res) => {
  res.json({
    plans: PLANS.map((p) => ({ ...p, prices: Object.fromEntries(CYCLES.map((c) => [c.key, priceFor(p.key, c.key)])) })),
    cycles: CYCLES,
    trialDays: TRIAL_DAYS,
    payTo: PAY_TO,
  });
});

// GET /api/public/stats  Numbers for the home page.
router.get('/stats', (req, res) => {
  const { db } = store;
  res.json({
    institutions: db.institutions.length,
    students: db.users.filter((u) => u.role === 'student').length,
    teachers: db.users.filter((u) => u.role === 'faculty').length,
  });
});

// POST /api/public/apply  An institution asks to use Campusly.
router.post('/apply', applyLimiter, (req, res) => {
  const b = req.body || {};
  const errs = {};
  const inst = {
    type: b.type, name: clean(b.name, 90), shortName: clean(b.shortName, 12).toUpperCase(),
    city: clean(b.city, 40), address: clean(b.address, 160),
  };
  if (!TYPES.includes(inst.type)) errs.type = 'Choose school, college or university.';
  if (inst.name.length < 3) errs.name = 'Enter the full name of your institution.';
  else if (store.db.institutions.some((i) => i.name.toLowerCase() === inst.name.toLowerCase())) errs.name = 'This institution already uses Campusly. Its admin can sign in.';
  else if (store.db.applications.some((a) => ['new', 'reviewing'].includes(a.status) && a.institution.name.toLowerCase() === inst.name.toLowerCase())) errs.name = 'An application for this institution is already being reviewed.';
  if (inst.city.length < 2) errs.city = 'Enter the city or district.';

  const contact = {
    name: clean(b.contactName), designation: clean(b.designation, 60),
    email: clean(b.email, 120).toLowerCase(), phone: clean(b.phone, 16).replace(/[\s-]/g, ''),
  };
  if (contact.name.length < 3) errs.contactName = 'Enter the full name of the contact person.';
  if (!EMAIL_RE.test(contact.email)) errs.email = 'Enter a valid email. The admin account will use it.';
  if (!PHONE_RE.test(contact.phone)) errs.phone = 'Enter a Bangladeshi mobile number, for example 01712345678.';
  const students = Number(b.students);
  if (!(students > 0 && students < 200000)) errs.students = 'Enter roughly how many students you have.';
  const payment = readPayment(b, errs, { allowTrial: true });
  const plan = planByKey(payment.plan);
  if (plan && plan.limits.students && students > plan.limits.students && !errs.students) {
    errs.plan = `${plan.name} allows up to ${plan.limits.students} students. Choose a bigger plan.`;
  }
  if (Object.keys(errs).length) throw new HttpError(400, 'Please fix the highlighted fields.', errs);

  const { db } = store;
  db.counters.application = (db.counters.application || 1000) + 1;
  const app = {
    id: store.newId(), code: `APP-${db.counters.application}`, status: 'new',
    institution: inst, contact, students, message: clean(b.message, 600),
    payment, notes: [], createdAt: store.now(),
  };
  db.applications.push(app);
  const what = payment.trial ? 'free trial' : `${plan.name}, ${cycleByKey(payment.cycle).name}, ৳${payment.amount} by ${METHOD_LABEL[payment.method]}`;
  notifyCompany(`New application ${app.code}: ${inst.name} (${what}).`, '/applications');
  store.save();
  res.status(201).json({ code: app.code, status: app.status });
});

const statusLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: true, legacyHeaders: false,
  message: { message: 'Too many tries. Please wait a few minutes and try again.' },
});
const SETUP_DAYS = 14; // how long after approval the first admin may set a password from the status page
const sameMobile = (a, b) => { const x = normalisePhone(a); return !!x && x === normalisePhone(b); };

// The application and its first admin, if the number, email and (optionally) mobile all match.
function findForApplicant(code, email) {
  const app = store.db.applications.find((a) => a.code === String(code || '').toUpperCase().trim());
  if (!app || app.contact.email !== String(email || '').trim().toLowerCase()) return null;
  return app;
}
// The first admin can still claim the account: approved recently, and the temporary password was never replaced.
function claimableAdmin(app) {
  if (app.status !== 'approved' || app.claimedAt) return null;
  if (app.decidedAt && Date.now() - new Date(app.decidedAt).getTime() > SETUP_DAYS * 86400e3) return null;
  const inst = store.db.institutions.find((i) => i.applicationId === app.id);
  if (!inst) return null;
  const admin = store.db.users.find((u) => u.institutionId === inst.id && u.role === 'admin' && u.email === app.contact.email);
  return admin && admin.mustChangePassword ? admin : null;
}

// GET /api/public/apply/:code?email=...&phone=...  Check an application's progress.
// With the mobile number used in the application as well, an approved applicant learns whether they can set their password here.
router.get('/apply/:code', statusLimiter, (req, res) => {
  const app = findForApplicant(req.params.code, req.query.email);
  if (!app) throw new HttpError(404, 'No application matches this number and email.');
  const phoneOk = req.query.phone ? sameMobile(req.query.phone, app.contact.phone) : false;
  res.json({
    code: app.code, status: app.status, institution: app.institution.name, createdAt: app.createdAt,
    decidedAt: app.decidedAt || null, rejectReason: app.status === 'rejected' ? app.rejectReason : null,
    adminEmail: app.status === 'approved' ? app.contact.email : null,
    canSetPassword: !!(phoneOk && claimableAdmin(app)),
    setupNeedsPhone: app.status === 'approved' && !phoneOk && !!claimableAdmin(app),
  });
});

// POST /api/public/apply/:code/password  { email, phone, password }
// The approved applicant chooses the admin password themselves, once, instead of waiting for the temporary one.
router.post('/apply/:code/password', statusLimiter, ah(async (req, res) => {
  const { email = '', phone = '', password = '' } = req.body || {};
  const key = String(req.params.code).toUpperCase();
  throttle.check('apply', key);
  const app = findForApplicant(req.params.code, email);
  if (!app || !sameMobile(phone, app.contact.phone)) {
    throttle.fail('apply', key);
    throw new HttpError(404, 'The application number, email and mobile number do not match.');
  }
  const admin = claimableAdmin(app);
  if (!admin) throw new HttpError(400, 'The admin password for this institution was already set. Sign in, or use "Forgot password", or contact Campusly.');
  const problem = passwordProblem(password);
  if (problem) throw new HttpError(400, problem);
  admin.passwordHash = await hashPassword(password);
  admin.mustChangePassword = false;
  sessions.revokeAll(admin.id);
  throttle.clear('apply', key);
  app.claimedAt = store.now();
  app.notes = app.notes || [];
  app.notes.push({ by: 'Applicant', at: store.now(), text: 'The admin set their own password from the status page.' });
  store.save();
  res.json({ message: 'Your password is set. Sign in with your email and the new password.', email: admin.email });
}));

module.exports = router;
