// Shared logic for plans, applications, payments and subscriptions.
const store = require('../store');
const { welcomeEmail } = require('./welcome');
const { notify } = require('./notify');
const { PHONE_RE, normalisePhone } = require('./sms');
const { defaultsFor } = require('../config/terms');
const {
  planByKey, cycleByKey, priceFor, addMonths, addDays, accessOf, TRIAL_DAYS, METHOD_LABEL, portalOf,
} = require('../config/plans');

const clean = (v, max = 80) => String(v == null ? '' : v).trim().replace(/\s+/g, ' ').slice(0, max);
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const TRX_RE = /^[A-Za-z0-9]{8,12}$/;

const trxTaken = (trx) => {
  const t = String(trx || '').toUpperCase();
  return !!t && (store.db.payments.some((p) => p.trxId === t && p.status !== 'rejected')
    || store.db.applications.some((a) => a.payment && a.payment.trxId === t && a.status !== 'rejected'));
};

// Checks the payment part of an application or renewal.
// type: the institution's type, so a school cannot pick a university plan and the other way round.
function readPayment(b, errs, { type } = {}) {
  const plan = planByKey(b.plan);
  const cycle = cycleByKey(b.cycle);
  if (!plan) errs.plan = 'Choose a plan.';
  else if (type && plan.portal !== portalOf(type)) errs.plan = type === 'university' ? 'Choose one of the university plans.' : 'Choose one of the school and college plans.';
  if (!cycle) errs.cycle = 'Choose how long to pay for.';
  const out = { plan: plan && plan.key, cycle: cycle && cycle.key, trial: false, amount: plan && cycle ? priceFor(plan.key, cycle.key) : null };
  // A custom (Enterprise) plan has no fixed price: the Campusly team agrees the price and sends an invoice.
  if (plan && plan.custom) return { ...out, method: 'invoice', trxId: null, payerNumber: null };
  const method = ['bkash', 'nagad'].includes(b.method) ? b.method : null;
  if (!method) errs.method = 'Choose bKash or Nagad.';
  const trxId = clean(b.trxId, 20).toUpperCase().replace(/\s/g, '');
  if (!TRX_RE.test(trxId)) errs.trxId = 'Enter the transaction ID from your payment SMS (8 to 12 letters and numbers).';
  else if (trxTaken(trxId)) errs.trxId = 'This transaction ID has already been used.';
  const payerNumber = clean(b.payerNumber, 16).replace(/[\s-]/g, '');
  if (!PHONE_RE.test(payerNumber)) errs.payerNumber = 'Enter the number you paid from, for example 01712345678.';
  return { ...out, method, trxId, payerNumber };
}

function paymentOut(p) {
  const inst = store.instById(p.institutionId);
  return {
    ...p,
    methodLabel: METHOD_LABEL[p.method] || p.method,
    planName: (planByKey(p.plan) || {}).name,
    cycleName: (cycleByKey(p.cycle) || {}).name,
    institutionName: inst ? inst.name : p.institutionName || '',
  };
}

// Starts or extends an institution's subscription after a payment is verified.
// trialDays: only for a free trial the Campusly team gives by hand.
function extendSubscription(inst, { plan, cycle, trial, trialDays }) {
  const c = cycleByKey(cycle) || cycleByKey('monthly');
  const s = inst.subscription;
  const stillRunning = s && accessOf(inst).state === 'active' && !s.trial;
  const from = stillRunning ? s.endsAt : store.now();
  inst.subscription = {
    plan, cycle, trial: !!trial,
    startsAt: stillRunning ? s.startsAt : store.now(),
    endsAt: trial ? addDays(store.now(), Math.max(1, Math.min(90, Number(trialDays) || TRIAL_DAYS))) : addMonths(from, c.months),
  };
  inst.suspended = false;
  inst.expiryNotified = null;
}

// Approving an application creates the institution, its first admin and the payment record.
async function approveApplication(app, by) {
  const a = app.institution;
  const inst = {
    id: store.newId(), type: a.type, name: a.name,
    shortName: a.shortName || a.name.split(' ').map((w) => w[0]).join('').toUpperCase().slice(0, 6),
    city: a.city, address: a.address || '', createdAt: store.now(), applicationId: app.id,
    ...defaultsFor(a.type),
  };
  extendSubscription(inst, { ...app.payment, trialDays: app.payment.trialDays });
  store.db.institutions.push(inst);

  // No password: the applicant chooses it with a code sent to the email they confirmed when applying.
  const admin = {
    id: store.newId(), institutionId: inst.id, role: 'admin', name: app.contact.name, email: app.contact.email,
    phone: normalisePhone(app.contact.phone), smsAlerts: true, title: app.contact.designation || 'Administrator', status: 'active',
    passwordHash: null, emailVerified: !!app.emailVerified, isDemo: false, createdAt: store.now(),
  };
  store.db.users.push(admin);
  welcomeEmail(admin, inst);
  notify(admin.id, `Welcome to Campusly. ${inst.name} is ready: start by adding teachers, students and offices.`, '/');

  if (!app.payment.trial && app.payment.method !== 'invoice') {
    store.db.payments.push({
      id: store.newId(), institutionId: inst.id, applicationId: app.id, kind: 'new',
      plan: app.payment.plan, cycle: app.payment.cycle, amount: app.payment.amount,
      method: app.payment.method, trxId: app.payment.trxId, payerNumber: app.payment.payerNumber,
      status: 'verified', createdAt: app.createdAt, decidedAt: store.now(), decidedBy: by.name,
    });
  }
  Object.assign(app, { status: 'approved', institutionId: inst.id, decidedAt: store.now(), decidedBy: by.name });
  return { inst, admin };
}

module.exports = {
  clean, EMAIL_RE, PHONE_RE, readPayment, paymentOut, extendSubscription, approveApplication, trxTaken,
};
