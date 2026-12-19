// The Campusly company portal: the owner and company office staff.
// Staff review applications and payments. Only the owner can pause institutions,
// change subscriptions by hand and manage the company team.
const express = require('express');
const store = require('../store');
const { requireAuth, requireRole } = require('../middleware/auth');
const otp = require('../utils/otp');
const sessions = require('../utils/sessions');
const { welcomeEmail } = require('../utils/welcome');
const { HttpError, ah } = require('../utils/http');
const { notify } = require('../utils/notify');
const { instAccess } = require('../utils/users');
const { planByKey, cycleByKey, METHOD_LABEL, addDays, PLANS, portalOf } = require('../config/plans');
const {
  clean, EMAIL_RE, paymentOut, extendSubscription, approveApplication,
} = require('../utils/company');

const router = express.Router();
router.use(requireAuth, requireRole('superadmin', 'company'));
const ownerOnly = requireRole('superadmin');

const newestFirst = (a, b) => String(b.createdAt).localeCompare(String(a.createdAt));
const adminsOf = (instId) => store.db.users.filter((u) => u.institutionId === instId && u.role === 'admin');
const notifyAdmins = (instId, text, link = '/billing') => adminsOf(instId).forEach((u) => notify(u.id, text, link));

function appOut(a) {
  const plan = planByKey(a.payment.plan);
  const cycle = cycleByKey(a.payment.cycle);
  const { proof, ...rest } = a;
  return {
    ...rest,
    proof: proof ? { fileName: proof.fileName, type: proof.type, size: proof.size } : null,
    needsCheck: a.listed === false,
    planName: plan ? plan.name : '', cycleName: cycle ? cycle.name : '',
    methodLabel: METHOD_LABEL[a.payment.method] || '',
  };
}

function instOut(i) {
  const users = store.db.users.filter((u) => u.institutionId === i.id);
  const count = (role) => users.filter((u) => u.role === role).length;
  const paid = store.db.payments.filter((p) => p.institutionId === i.id && p.status === 'verified').reduce((s, p) => s + p.amount, 0);
  return {
    id: i.id, type: i.type, name: i.name, shortName: i.shortName, city: i.city, createdAt: i.createdAt,
    subscription: i.subscription || null, access: instAccess(i), suspendReason: i.suspendReason || null, totalPaid: paid,
    counts: {
      student: count('student'), faculty: count('faculty'), staff: count('staff'),
      openReports: store.db.reports.filter((r) => r.institutionId === i.id && r.status !== 'Resolved').length,
    },
    admins: users.filter((u) => u.role === 'admin').map((u) => ({ id: u.id, name: u.name, email: u.email, phone: u.phone || '' })),
  };
}

// ---------- Dashboard ----------

// GET /api/company/dashboard
router.get('/dashboard', (req, res) => {
  const { db } = store;
  const verified = db.payments.filter((p) => p.status === 'verified');
  const now = new Date();
  const sumWhere = (fn) => verified.filter((p) => fn(new Date(p.decidedAt || p.createdAt))).reduce((s, p) => s + p.amount, 0);
  const months = [];
  for (let k = 5; k >= 0; k -= 1) {
    const d = new Date(now.getFullYear(), now.getMonth() - k, 1);
    months.push({
      label: d.toLocaleString('en-GB', { month: 'short' }),
      amount: sumWhere((x) => x.getFullYear() === d.getFullYear() && x.getMonth() === d.getMonth()),
    });
  }
  const states = db.institutions.map((i) => ({ i, a: instAccess(i) }));
  res.json({
    revenue: {
      month: months[months.length - 1].amount,
      year: sumWhere((x) => x.getFullYear() === now.getFullYear()),
      total: verified.reduce((s, p) => s + p.amount, 0),
      months,
    },
    institutions: {
      total: db.institutions.length,
      active: states.filter((x) => x.a.state === 'active' && !x.a.trial).length,
      trial: states.filter((x) => x.a.state === 'active' && x.a.trial).length,
      expired: states.filter((x) => x.a.state === 'expired').length,
      suspended: states.filter((x) => x.a.state === 'suspended').length,
    },
    people: {
      students: db.users.filter((u) => u.role === 'student').length,
      teachers: db.users.filter((u) => u.role === 'faculty').length,
    },
    pending: {
      applications: db.applications.filter((a) => ['new', 'reviewing'].includes(a.status)).length,
      payments: db.payments.filter((p) => p.status === 'pending').length,
    },
    expiringSoon: states
      .filter((x) => x.a.state === 'active' && x.a.daysLeft !== null && x.a.daysLeft <= 14)
      .sort((x, y) => x.a.daysLeft - y.a.daysLeft)
      .map((x) => ({ id: x.i.id, name: x.i.name, daysLeft: x.a.daysLeft, plan: x.a.plan, trial: x.a.trial })),
    recentApplications: [...db.applications].sort(newestFirst).slice(0, 5).map(appOut),
  });
});

// ---------- Applications ----------

// GET /api/company/applications?status=open|new|reviewing|approved|rejected|all
router.get('/applications', (req, res) => {
  const status = req.query.status || 'open';
  let list = store.db.applications;
  if (status === 'open') list = list.filter((a) => ['new', 'reviewing'].includes(a.status));
  else if (status !== 'all') list = list.filter((a) => a.status === status);
  const counts = {};
  ['new', 'reviewing', 'approved', 'rejected'].forEach((s) => { counts[s] = store.db.applications.filter((a) => a.status === s).length; });
  res.json({ applications: [...list].sort(newestFirst).map(appOut), counts });
});

const findApp = (id) => {
  const a = store.db.applications.find((x) => x.id === id);
  if (!a) throw new HttpError(404, 'Application not found.');
  return a;
};
const mustBeOpen = (a) => {
  if (!['new', 'reviewing'].includes(a.status)) throw new HttpError(400, `This application is already ${a.status}.`);
};

// POST /api/company/applications/:id/review  Mark as being reviewed.
router.post('/applications/:id/review', (req, res) => {
  const a = findApp(req.params.id);
  mustBeOpen(a);
  a.status = 'reviewing';
  a.notes.push({ by: req.user.name, at: store.now(), text: 'Started reviewing.' });
  store.save();
  res.json({ application: appOut(a) });
});

// POST /api/company/applications/:id/note  { text }  Internal note, never shown to the institution.
router.post('/applications/:id/note', (req, res) => {
  const a = findApp(req.params.id);
  const text = clean((req.body || {}).text, 500);
  if (!text) throw new HttpError(400, 'Write a note first.');
  a.notes.push({ by: req.user.name, at: store.now(), text });
  store.save();
  res.json({ application: appOut(a) });
});

// GET /api/company/applications/:id/proof  The proof file an unlisted institution sent.
router.get('/applications/:id/proof', (req, res) => {
  const a = findApp(req.params.id);
  if (!a.proof) throw new HttpError(404, 'This application has no proof file.');
  res.setHeader('Content-Type', a.proof.type);
  res.setHeader('Content-Disposition', `inline; filename="${a.proof.fileName.replace(/[^\w.-]/g, '_')}"`);
  res.setHeader('Cache-Control', 'private, no-store');
  res.send(Buffer.from(a.proof.data, 'base64'));
});

// POST /api/company/applications/:id/approve  { trialDays? }  Creates the institution and its first admin.
// trialDays: start them on a free trial the team chose to give (needed for a custom-price plan until the invoice is paid).
router.post('/applications/:id/approve', ah(async (req, res) => {
  const a = findApp(req.params.id);
  mustBeOpen(a);
  const trialDays = Math.round(Number((req.body || {}).trialDays) || 0);
  if (trialDays && !(trialDays >= 1 && trialDays <= 90)) throw new HttpError(400, 'A free trial can be 1 to 90 days.');
  if (a.payment.method === 'invoice' && !trialDays) throw new HttpError(400, 'This is a custom-price plan. Give a free trial (for example 30 days) while the invoice is agreed.');
  if (trialDays) Object.assign(a.payment, { trial: true, trialDays });
  if (store.db.institutions.some((i) => i.name.toLowerCase() === a.institution.name.toLowerCase())) {
    throw new HttpError(400, 'An institution with this name already exists. Reject this application or ask them to use their existing account.');
  }
  const { inst, admin } = await approveApplication(a, req.user);
  a.notes.push({ by: req.user.name, at: store.now(), text: 'Approved. Institution and admin account created. The admin chooses a password with an email code.' });
  store.save();
  res.json({
    application: appOut(a),
    institution: instOut(inst),
    admin: { name: admin.name, email: admin.email, phone: admin.phone, institution: inst.name },
  });
}));

// POST /api/company/applications/:id/reject  { reason }
router.post('/applications/:id/reject', (req, res) => {
  const a = findApp(req.params.id);
  mustBeOpen(a);
  const reason = clean((req.body || {}).reason, 300);
  if (reason.length < 5) throw new HttpError(400, 'Give a short reason. The institution sees it when they check their application.');
  Object.assign(a, { status: 'rejected', rejectReason: reason, decidedAt: store.now(), decidedBy: req.user.name });
  a.notes.push({ by: req.user.name, at: store.now(), text: `Rejected: ${reason}` });
  store.save();
  res.json({ application: appOut(a) });
});

// ---------- Institutions ----------

// GET /api/company/institutions
router.get('/institutions', (req, res) => {
  const list = [...store.db.institutions].sort((a, b) => a.name.localeCompare(b.name));
  res.json({ institutions: list.map(instOut) });
});

const findInst = (id) => {
  const i = store.instById(id);
  if (!i) throw new HttpError(404, 'Institution not found.');
  return i;
};

// POST /api/company/institutions/:id/suspend  { reason }  Owner only.
router.post('/institutions/:id/suspend', ownerOnly, (req, res) => {
  const i = findInst(req.params.id);
  const reason = clean((req.body || {}).reason, 200);
  if (reason.length < 5) throw new HttpError(400, 'Give a short reason for pausing this institution.');
  i.suspended = true;
  i.suspendReason = reason;
  notifyAdmins(i.id, `Campusly paused ${i.name}'s access: ${reason}`);
  store.save();
  res.json({ institution: instOut(i) });
});

// POST /api/company/institutions/:id/reactivate  Owner only.
router.post('/institutions/:id/reactivate', ownerOnly, (req, res) => {
  const i = findInst(req.params.id);
  i.suspended = false;
  i.suspendReason = null;
  notifyAdmins(i.id, `${i.name}'s Campusly access is active again.`);
  store.save();
  res.json({ institution: instOut(i) });
});

// POST /api/company/institutions/:id/extend  { days }  Owner only: goodwill extension.
router.post('/institutions/:id/extend', ownerOnly, (req, res) => {
  const i = findInst(req.params.id);
  const days = Math.round(Number((req.body || {}).days));
  if (!(days >= 1 && days <= 365)) throw new HttpError(400, 'Enter between 1 and 365 days.');
  const base = i.subscription && new Date(i.subscription.endsAt) > new Date() ? i.subscription.endsAt : store.now();
  i.subscription = { ...(i.subscription || { plan: 'starter', cycle: 'monthly', startsAt: store.now() }), endsAt: addDays(base, days) };
  notifyAdmins(i.id, `Campusly extended ${i.name}'s plan by ${days} days.`);
  store.save();
  res.json({ institution: instOut(i) });
});

// POST /api/company/institutions/:id/trial  { plan, days }  Give a chosen institution a free trial (there is no automatic trial).
router.post('/institutions/:id/trial', ownerOnly, (req, res) => {
  const i = findInst(req.params.id);
  const b = req.body || {};
  const days = Math.round(Number(b.days));
  const plan = planByKey(b.plan || (i.subscription || {}).plan);
  const errs = {};
  if (!(days >= 1 && days <= 90)) errs.days = 'A free trial can be 1 to 90 days.';
  if (!plan) errs.plan = 'Choose a plan.';
  else if (plan.portal !== portalOf(i.type)) errs.plan = 'Choose a plan made for this type of institution.';
  if (Object.keys(errs).length) throw new HttpError(400, 'Please fix the highlighted fields.', errs);
  extendSubscription(i, { plan: plan.key, cycle: 'monthly', trial: true, trialDays: days });
  notifyAdmins(i.id, `Campusly gave ${i.name} a free ${days}-day trial of the ${plan.name} plan.`);
  store.save();
  res.json({ institution: instOut(i) });
});

// POST /api/company/institutions/:id/admins  { name, email }  Adds another admin. They choose their password with an email code.
router.post('/institutions/:id/admins', (req, res) => {
  const i = findInst(req.params.id);
  const name = clean((req.body || {}).name);
  const email = clean((req.body || {}).email, 120).toLowerCase();
  const errs = {};
  if (name.length < 3) errs.name = "Enter the admin's full name.";
  if (!EMAIL_RE.test(email)) errs.email = 'Enter a valid email.';
  else if (store.db.users.some((u) => u.institutionId === i.id && u.email === email)) errs.email = 'Someone at this institution already uses this email.';
  if (Object.keys(errs).length) throw new HttpError(400, 'Please fix the highlighted fields.', errs);
  const admin = {
    id: store.newId(), institutionId: i.id, role: 'admin', name, email, title: 'Administrator', status: 'active',
    passwordHash: null, isDemo: false, createdAt: store.now(),
  };
  store.db.users.push(admin);
  welcomeEmail(admin, i);
  store.save();
  res.status(201).json({ institution: instOut(i), admin: { name, email, institution: i.name } });
});

// Emails a password code to an admin or team member who is locked out. Nobody at Campusly sees the code.
async function sendHelpCode(u, where) {
  if (!u.email) throw new HttpError(400, 'This account has no email.');
  sessions.revokeAll(u.id);
  return otp.send(`reset:${u.id}`, {
    email: u.email, subject: 'Your Campusly password code',
    heading: `Hi ${u.name.split(' ')[0]}, here is your code`,
    lines: [`The Campusly team sent you this code because you asked for help with your ${where} account.`,
      'Open Campusly, choose Sign in, enter your email, then "First time or forgot password?" and enter this code.'],
  });
}

// POST /api/company/institutions/:id/admins/:userId/send-code  An admin cannot get in: email them a code.
router.post('/institutions/:id/admins/:userId/send-code', ownerOnly, ah(async (req, res) => {
  const i = findInst(req.params.id);
  const u = store.db.users.find((x) => x.id === req.params.userId && x.institutionId === i.id && x.role === 'admin');
  if (!u) throw new HttpError(404, 'Admin not found.');
  const sent = await sendHelpCode(u, i.name);
  store.save();
  res.json({ message: `A code was emailed to ${sent.sentTo}. ${u.name} uses it to choose a new password.` });
}));

// ---------- Payments (renewals and upgrades) ----------

// GET /api/company/payments?status=pending|verified|rejected|all
router.get('/payments', (req, res) => {
  const status = req.query.status || 'pending';
  const list = store.db.payments.filter((p) => status === 'all' || p.status === status);
  res.json({ payments: [...list].sort(newestFirst).map(paymentOut) });
});

const findPayment = (id) => {
  const p = store.db.payments.find((x) => x.id === id);
  if (!p) throw new HttpError(404, 'Payment not found.');
  if (p.status !== 'pending') throw new HttpError(400, `This payment is already ${p.status}.`);
  return p;
};

// POST /api/company/payments/:id/verify  The money arrived: extend or upgrade the plan.
router.post('/payments/:id/verify', (req, res) => {
  const p = findPayment(req.params.id);
  const inst = findInst(p.institutionId);
  extendSubscription(inst, { plan: p.plan, cycle: p.cycle, trial: false });
  Object.assign(p, { status: 'verified', decidedAt: store.now(), decidedBy: req.user.name });
  const plan = planByKey(p.plan);
  notifyAdmins(inst.id, `Payment ${p.trxId} confirmed. ${inst.name} is on ${plan.name} until ${new Date(inst.subscription.endsAt).toDateString()}.`);
  store.save();
  res.json({ payment: paymentOut(p), institution: instOut(inst) });
});

// POST /api/company/payments/:id/reject  { reason }
router.post('/payments/:id/reject', (req, res) => {
  const p = findPayment(req.params.id);
  const reason = clean((req.body || {}).reason, 200);
  if (reason.length < 5) throw new HttpError(400, 'Give a short reason, for example "Transaction ID not found".');
  Object.assign(p, { status: 'rejected', rejectReason: reason, decidedAt: store.now(), decidedBy: req.user.name });
  notifyAdmins(p.institutionId, `Campusly could not confirm payment ${p.trxId}: ${reason}`);
  store.save();
  res.json({ payment: paymentOut(p) });
});

// ---------- Company team (owner only) ----------

const teamOut = (u) => ({ id: u.id, name: u.name, email: u.email, role: u.role, title: u.title || '', createdAt: u.createdAt });

// GET /api/company/team
router.get('/team', (req, res) => {
  const list = store.db.users.filter((u) => u.role === 'superadmin' || u.role === 'company').sort((a, b) => a.name.localeCompare(b.name));
  res.json({ team: list.map(teamOut), canManage: req.user.role === 'superadmin' });
});

// POST /api/company/team  { name, email, title }
router.post('/team', ownerOnly, (req, res) => {
  const name = clean((req.body || {}).name);
  const email = clean((req.body || {}).email, 120).toLowerCase();
  const title = clean((req.body || {}).title, 60) || 'Company staff';
  const errs = {};
  if (name.length < 3) errs.name = 'Enter their full name.';
  if (!EMAIL_RE.test(email)) errs.email = 'Enter a valid email.';
  else if (store.db.users.some((u) => (u.role === 'superadmin' || u.role === 'company') && u.email === email)) errs.email = 'This email is already on the team.';
  if (Object.keys(errs).length) throw new HttpError(400, 'Please fix the highlighted fields.', errs);
  const u = {
    id: store.newId(), role: 'company', name, email, title, status: 'active',
    passwordHash: null, isDemo: false, createdAt: store.now(),
  };
  store.db.users.push(u);
  store.save();
  res.status(201).json({ member: teamOut(u) });
});

// DELETE /api/company/team/:id
router.delete('/team/:id', ownerOnly, (req, res) => {
  const u = store.userById(req.params.id);
  if (!u || u.role !== 'company') throw new HttpError(404, 'Team member not found.');
  store.db.users = store.db.users.filter((x) => x.id !== u.id);
  store.db.notifications = store.db.notifications.filter((n) => n.to !== u.id);
  store.save();
  res.json({ ok: true });
});

// GET /api/company/plans
// POST /api/company/team/:id/send-code  A team member cannot get in: email them a code.
router.post('/team/:id/send-code', ownerOnly, ah(async (req, res) => {
  const u = store.db.users.find((x) => x.id === req.params.id && x.role === 'company');
  if (!u) throw new HttpError(404, 'Team member not found.');
  const sent = await sendHelpCode(u, 'Campusly team');
  store.save();
  res.json({ message: `A code was emailed to ${sent.sentTo}.` });
}));

router.get('/plans', (req, res) => res.json({ plans: PLANS }));

module.exports = router;
