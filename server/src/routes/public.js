// Public pages: plans and prices, and applications from institutions.
const express = require('express');
const rateLimit = require('express-rate-limit');
const store = require('../store');
const { HttpError } = require('../utils/http');
const { notifyCompany } = require('../utils/notify');
const { TYPES } = require('../config/terms');
const { PLANS, CYCLES, PAY_TO, priceFor, planByKey, cycleByKey, METHOD_LABEL } = require('../config/plans');
const { clean, EMAIL_RE, PHONE_RE, readPayment } = require('../utils/company');
const otp = require('../utils/otp');
const { ah } = require('../utils/http');
const places = require('../utils/places');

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

const demoMode = () => String(process.env.DEMO_MODE).toLowerCase() !== 'false';

// POST /api/public/apply/email-code  { email }  Step 1 of applying: confirm the contact email.
// The first admin account uses this email, so it must really belong to the applicant.
router.post('/apply/email-code', applyLimiter, ah(async (req, res) => {
  const email = clean((req.body || {}).email, 120).toLowerCase();
  if (!EMAIL_RE.test(email)) throw new HttpError(400, 'Please fix the highlighted fields.', { email: 'Enter a valid email. The admin account will use it.' });
  const sent = await otp.send(`apply:${email}`, {
    email, fallback: demoMode(), subject: 'Confirm your email for your Campusly application',
    heading: 'Confirm your email', lines: ['Enter this code on the application form. The admin account of your institution will use this email.'],
  });
  res.json(sent);
}));

// GET /api/public/places?q=BRAC University&country=bd  Schools, colleges and universities only, for the application form.
router.get('/places', applyLimiter, ah(async (req, res) => {
  res.json({ places: await places.search(String(req.query.q || ''), String(req.query.country || 'bd')) });
}));

const PROOF_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
const PROOF_MAX = 1.5 * 1024 * 1024;
// A proof file sent as a data URL ("data:application/pdf;base64,..."). Returns null if missing or not allowed.
function readProof(v, fileName) {
  const m = /^data:([a-z/+.-]+);base64,([A-Za-z0-9+/=]+)$/.exec(String(v || ''));
  if (!m || !PROOF_TYPES.includes(m[1])) return null;
  const size = Math.floor((m[2].length * 3) / 4);
  if (size > PROOF_MAX) return { tooBig: true };
  const head = Buffer.from(m[2].slice(0, 16), 'base64');
  const magicOk = m[1] === 'application/pdf' ? head.slice(0, 4).toString() === '%PDF'
    : m[1] === 'image/png' ? head[0] === 0x89 && head[1] === 0x50
      : m[1] === 'image/jpeg' ? head[0] === 0xff && head[1] === 0xd8
        : head.slice(0, 4).toString() === 'RIFF';
  if (!magicOk) return null;
  return { fileName: clean(fileName, 80) || 'proof', type: m[1], size, data: m[2] };
}

// POST /api/public/apply  An institution asks to use Campusly.
router.post('/apply', applyLimiter, (req, res) => {
  const b = req.body || {};
  const errs = {};
  const inst = {
    type: b.type, name: clean(b.name, 90), shortName: clean(b.shortName, 12).toUpperCase(),
    city: clean(b.city, 40), address: clean(b.address, 160), country: clean(b.country, 2).toLowerCase() || 'bd',
  };
  // listed: picked from the institution suggestions. Anything else needs proof that it is a real institution.
  const listed = b.listed === true || b.listed === 'true';
  const website = clean(b.website, 120);
  let proof = null;
  if (!TYPES.includes(inst.type)) errs.type = 'Choose school, college or university.';
  if (inst.name.length < 3) errs.name = 'Enter the full name of your institution.';
  else if (store.db.institutions.some((i) => i.name.toLowerCase() === inst.name.toLowerCase())) errs.name = 'This institution already uses Campusly. Its admin can sign in.';
  else if (store.db.applications.some((a) => ['new', 'reviewing'].includes(a.status) && a.institution.name.toLowerCase() === inst.name.toLowerCase())) errs.name = 'An application for this institution is already being reviewed.';
  if (inst.city.length < 2) errs.city = 'Enter the city or district.';
  if (!/^[a-z]{2}$/.test(inst.country)) errs.country = 'Choose your country.';
  if (!listed) {
    if (!/^(https?:\/\/)?[a-z0-9-]+(\.[a-z0-9-]+)+(\/\S*)?$/i.test(website)) errs.website = 'Enter your institution\'s official website, for example www.yourschool.edu.bd.';
    proof = readProof(b.proof, b.proofName);
    if (!proof) errs.proof = 'Upload a proof document: a registration certificate, licence or official letter (PDF or photo).';
    else if (proof.tooBig) errs.proof = 'The proof file is too big. Use a file under 1.5 MB.';
  }

  const contact = {
    name: clean(b.contactName), designation: clean(b.designation, 60),
    email: clean(b.email, 120).toLowerCase(), phone: clean(b.phone, 16).replace(/[\s-]/g, ''),
  };
  if (contact.name.length < 3) errs.contactName = 'Enter the full name of the contact person.';
  if (!EMAIL_RE.test(contact.email)) errs.email = 'Enter a valid email. The admin account will use it.';
  if (inst.country === 'bd' ? !PHONE_RE.test(contact.phone) : !/^\+?[0-9]{7,15}$/.test(contact.phone)) {
    errs.phone = inst.country === 'bd' ? 'Enter a Bangladeshi mobile number, for example 01712345678.' : 'Enter a phone number with the country code, for example +14155550123.';
  }
  const students = Number(b.students);
  if (!(students > 0 && students < 200000)) errs.students = 'Enter roughly how many students you have.';
  const payment = readPayment(b, errs, { type: inst.type });
  const plan = planByKey(payment.plan);
  if (plan && plan.limits.students && students > plan.limits.students && !errs.students) {
    errs.plan = `${plan.name} allows up to ${plan.limits.students} students. Choose a bigger plan.`;
  }
  if (Object.keys(errs).length) throw new HttpError(400, 'Please fix the highlighted fields.', errs);
  try {
    otp.check(`apply:${contact.email}`, b.emailCode);
  } catch (e) {
    throw new HttpError(400, 'Please fix the highlighted fields.', { emailCode: e.message });
  }

  const { db } = store;
  db.counters.application = (db.counters.application || 1000) + 1;
  const app = {
    id: store.newId(), code: `APP-${db.counters.application}`, status: 'new',
    institution: inst, contact, students, message: clean(b.message, 600),
    payment, notes: [], emailVerified: true, createdAt: store.now(),
    listed, website: website || null, proof: proof && !proof.tooBig ? proof : null,
  };
  db.applications.push(app);
  const what = payment.method === 'invoice' ? `${plan.name}, custom price to agree`
    : `${plan.name}, ${cycleByKey(payment.cycle).name}, ৳${payment.amount} by ${METHOD_LABEL[payment.method]}`;
  notifyCompany(`New application ${app.code}: ${inst.name} (${what})${listed ? '' : '. Not in the list: check the proof'}.`, '/applications');
  store.save();
  res.status(201).json({ code: app.code, status: app.status });
});

const statusLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: true, legacyHeaders: false,
  message: { message: 'Too many tries. Please wait a few minutes and try again.' },
});

// The application, if the number and email match.
function findForApplicant(code, email) {
  const app = store.db.applications.find((a) => a.code === String(code || '').toUpperCase().trim());
  if (!app || app.contact.email !== String(email || '').trim().toLowerCase()) return null;
  return app;
}

// GET /api/public/apply/:code?email=...  Check an application's progress.
router.get('/apply/:code', statusLimiter, (req, res) => {
  const app = findForApplicant(req.params.code, req.query.email);
  if (!app) throw new HttpError(404, 'No application matches this number and email.');
  const inst = app.status === 'approved' && store.db.institutions.find((i) => i.applicationId === app.id);
  const admin = inst && store.db.users.find((u) => u.institutionId === inst.id && u.role === 'admin' && u.email === app.contact.email);
  res.json({
    code: app.code, status: app.status, institution: app.institution.name, createdAt: app.createdAt,
    decidedAt: app.decidedAt || null, rejectReason: app.status === 'rejected' ? app.rejectReason : null,
    adminEmail: app.status === 'approved' ? app.contact.email : null,
    needsPassword: !!(admin && !admin.passwordHash),
  });
});

// ---- Online subscription payments (SSLCommerz) ----
const form = express.urlencoded({ extended: false, limit: '50kb' });
// POST /api/public/pay/ipn  The gateway's server-to-server notice. Checked with the gateway before anything changes.
router.post('/pay/ipn', form, ah(async (req, res) => {
  const r = await require('../utils/gateway').confirm(req.body || {});
  res.json({ ok: r.ok });
}));
// POST|GET /api/public/pay/return  The admin's browser comes back here; send them to Billing.
const back = ah(async (req, res) => {
  const b = { ...(req.query || {}), ...(req.body || {}) };
  const r = b.val_id ? await require('../utils/gateway').confirm(b) : { ok: false };
  res.redirect(303, `/billing?paid=${r.ok ? '1' : '0'}`);
});
router.post('/pay/return', form, back);
router.get('/pay/return', back);

module.exports = router;
