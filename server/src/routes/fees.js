// Fees: what each student owes the institution, what they have paid, and receipts.
// The money is paid to the institution (its own bank, bKash merchant or payment page). Campusly never holds it:
// "Pay now" opens the institution's own payment link, and the fees office records the payment here.
// Overdue fees can put a hold on registration (universities) when the institution switches it on.
const express = require('express');
const store = require('../store');
const { requireAuth } = require('../middleware/auth');
const { HttpError } = require('../utils/http');
const { notify } = require('../utils/notify');
const { hasDuty } = require('../utils/duties');
const { audit } = require('../utils/audit');

const router = express.Router();
router.use(requireAuth);
const clean = (v, max = 120) => String(v == null ? '' : v).trim().replace(/\s+/g, ' ').slice(0, max);
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const today = () => new Date(Date.now() + 6 * 3600e3).toISOString().slice(0, 10);
const office = (req) => { if (!hasDuty(req.user, req.inst, 'fees')) throw new HttpError(403, 'Only the fees office can do this.'); };
const feesOf = (instId, studentId) => store.db.fees.filter((f) => f.institutionId === instId && f.studentId === studentId);
const paidOf = (f) => (f.payments || []).reduce((n, p) => n + p.amount, 0);
const dueOf = (f) => Math.max(0, f.amount - (f.waived || 0) - paidOf(f));

function accountOf(inst, s) {
  const items = feesOf(inst.id, s.id).sort((a, b) => String(b.dueDate).localeCompare(String(a.dueDate)));
  const balance = items.reduce((n, f) => n + dueOf(f), 0);
  const overdue = items.filter((f) => dueOf(f) > 0 && f.dueDate < today()).reduce((n, f) => n + dueOf(f), 0);
  const receipts = items.flatMap((f) => (f.payments || []).map((p) => ({ ...p, fee: f.title }))).sort((a, b) => b.at.localeCompare(a.at));
  return {
    student: { id: s.id, name: s.name, sid: s.sid, group: s.dept }, balance, overdue,
    items: items.map((f) => ({ id: f.id, title: f.title, amount: f.amount, waived: f.waived || 0, paid: paidOf(f), due: dueOf(f), dueDate: f.dueDate, status: dueOf(f) === 0 ? 'paid' : f.dueDate < today() ? 'overdue' : 'open' })),
    receipts,
  };
}
// A computed hold for overdue fees (used by course registration).
function feeHold(inst, s) {
  const f = inst.fees || {};
  if (!f.holdOnOverdue) return null;
  const over = feesOf(inst.id, s.id).filter((x) => dueOf(x) > 0 && x.dueDate < today()).reduce((n, x) => n + dueOf(x), 0);
  return over > 0 ? { id: 'fees', kind: 'fees', reason: `Pay your overdue fees (৳${over.toLocaleString('en-IN')}) to register.`, at: null, auto: true } : null;
}
const payInfo = (inst) => ({ payLink: (inst.fees || {}).payLink || '', payNote: (inst.fees || {}).payNote || '' });

// GET /api/fees/me  A student's own account, or a guardian's children.
router.get('/me', (req, res) => {
  const u = req.user;
  let kids;
  if (u.role === 'student') kids = [u];
  else if (u.role === 'parent') kids = (u.childIds || []).map((id) => store.userById(id)).filter(Boolean);
  else throw new HttpError(403, 'This page is for students and guardians.');
  res.json({ ...payInfo(req.inst), accounts: kids.map((s) => accountOf(req.inst, s)) });
});

// ---- Fees office ----

// GET /api/fees/office?q=&group=  Students with balances.
router.get('/office', (req, res) => {
  office(req);
  const q = clean(req.query.q, 60).toLowerCase();
  const group = req.query.group || '';
  const list = store.db.users.filter((u) => u.institutionId === req.inst.id && u.role === 'student' && (u.status || 'active') === 'active'
    && (!group || u.dept === group) && (!q || `${u.name} ${u.sid}`.toLowerCase().includes(q)));
  const rows = list.map((s) => { const a = accountOf(req.inst, s); return { ...a.student, balance: a.balance, overdue: a.overdue, items: a.items.length }; })
    .sort((a, b) => b.overdue - a.overdue || b.balance - a.balance || String(a.sid).localeCompare(String(b.sid)));
  const all = store.db.fees.filter((f) => f.institutionId === req.inst.id);
  res.json({
    groups: req.inst.groups, settings: { ...payInfo(req.inst), holdOnOverdue: !!(req.inst.fees || {}).holdOnOverdue },
    totals: { billed: all.reduce((n, f) => n + f.amount, 0), collected: all.reduce((n, f) => n + paidOf(f), 0), outstanding: all.reduce((n, f) => n + dueOf(f), 0) },
    rows: rows.slice(0, 300),
  });
});

// GET /api/fees/office/students/:id
router.get('/office/students/:id', (req, res) => {
  office(req);
  const s = store.db.users.find((u) => u.id === req.params.id && u.institutionId === req.inst.id && u.role === 'student');
  if (!s) throw new HttpError(404, 'Student not found.');
  res.json(accountOf(req.inst, s));
});

// POST /api/fees/office/charge  { title, amount, dueDate, group | studentIds }  Adds a fee to many students at once.
router.post('/office/charge', (req, res) => {
  office(req);
  const b = req.body || {};
  const errs = {};
  const title = clean(b.title, 80);
  const amount = Math.round(Number(b.amount));
  if (title.length < 3) errs.title = 'Name the fee, for example "Spring 2027 tuition" or "January monthly fee".';
  if (!(amount > 0 && amount <= 10000000)) errs.amount = 'Enter the amount in taka.';
  if (!DATE_RE.test(b.dueDate || '')) errs.dueDate = 'Choose the due date.';
  let targets = [];
  if (Array.isArray(b.studentIds) && b.studentIds.length) targets = store.db.users.filter((u) => u.institutionId === req.inst.id && u.role === 'student' && b.studentIds.includes(u.id));
  else if (b.group === '*' || req.inst.groups.includes(b.group)) targets = store.db.users.filter((u) => u.institutionId === req.inst.id && u.role === 'student' && (u.status || 'active') === 'active' && (b.group === '*' || u.dept === b.group));
  if (!targets.length) errs.group = 'Choose who pays this fee.';
  if (Object.keys(errs).length) throw new HttpError(400, 'Please fix the highlighted fields.', errs);
  const batch = store.newId();
  targets.forEach((s) => {
    store.db.fees.push({ id: store.newId(), institutionId: req.inst.id, studentId: s.id, title, amount, dueDate: b.dueDate, payments: [], waived: 0, batch, by: req.user.id, createdAt: store.now() });
    notify(s.id, `New fee: ${title}, ৳${amount.toLocaleString('en-IN')}, due ${b.dueDate}.`, '/fees');
    store.db.users.filter((p) => p.role === 'parent' && (p.childIds || []).includes(s.id)).forEach((p) => notify(p.id, `New fee for ${s.name}: ${title}, ৳${amount.toLocaleString('en-IN')}, due ${b.dueDate}.`, '/fees'));
  });
  audit(req, 'fee-charge', { id: batch, name: title }, `${targets.length} students × ৳${amount}`, 'fees');
  store.save();
  res.status(201).json({ added: targets.length });
});

const feeOr404 = (req) => {
  const f = store.db.fees.find((x) => x.id === req.params.id && x.institutionId === req.inst.id);
  if (!f) throw new HttpError(404, 'Fee not found.');
  return f;
};

// POST /api/fees/office/fees/:id/payment  { amount, method, ref }  Records money the institution received. Sends a receipt.
router.post('/office/fees/:id/payment', (req, res) => {
  office(req);
  const f = feeOr404(req);
  const b = req.body || {};
  const amount = Math.round(Number(b.amount));
  if (!(amount > 0 && amount <= dueOf(f))) throw new HttpError(400, `Enter an amount up to ৳${dueOf(f)}.`, { amount: 'Too much or zero.' });
  const ref = clean(b.ref, 40);
  const method = ['cash', 'bank', 'bkash', 'nagad', 'card', 'other'].includes(b.method) ? b.method : 'cash';
  const n = store.db.fees.filter((x) => x.institutionId === req.inst.id).reduce((k, x) => k + (x.payments || []).length, 0) + 1;
  const receipt = { id: store.newId(), no: `${(req.inst.shortName || 'R').toUpperCase()}-${String(n).padStart(6, '0')}`, amount, method, ref, at: store.now(), by: req.user.name };
  (f.payments || (f.payments = [])).push(receipt);
  const s = store.userById(f.studentId);
  const text = `Payment received: ৳${amount.toLocaleString('en-IN')} for ${f.title}. Receipt ${receipt.no}.`;
  notify(s.id, text, '/fees');
  store.db.users.filter((p) => p.role === 'parent' && (p.childIds || []).includes(s.id)).forEach((p) => notify(p.id, `${s.name}: ${text}`, '/fees'));
  audit(req, 'fee-payment', s, `${receipt.no} ৳${amount}`, 'fees');
  store.save();
  res.json(accountOf(req.inst, s));
});

// POST /api/fees/office/fees/:id/waive  { amount, reason }  Scholarship or discount.
router.post('/office/fees/:id/waive', (req, res) => {
  office(req);
  const f = feeOr404(req);
  const b = req.body || {};
  const amount = Math.round(Number(b.amount));
  if (!(amount > 0 && amount <= dueOf(f))) throw new HttpError(400, `Enter an amount up to ৳${dueOf(f)}.`);
  const reason = clean(b.reason, 120);
  if (reason.length < 3) throw new HttpError(400, 'Write the reason (for example: 50% merit scholarship).');
  f.waived = (f.waived || 0) + amount;
  f.waivers = [...(f.waivers || []), { amount, reason, by: req.user.name, at: store.now() }];
  audit(req, 'fee-waive', store.userById(f.studentId), `৳${amount}: ${reason}`, 'fees');
  store.save();
  res.json(accountOf(req.inst, store.userById(f.studentId)));
});

// DELETE /api/fees/office/fees/:id  Only a fee with no payments.
router.delete('/office/fees/:id', (req, res) => {
  office(req);
  const f = feeOr404(req);
  if ((f.payments || []).length) throw new HttpError(400, 'This fee has payments. Waive the rest instead.');
  store.db.fees = store.db.fees.filter((x) => x !== f);
  store.save();
  res.json({ ok: true });
});

// PUT /api/fees/office/settings  { payLink, payNote, holdOnOverdue }
router.put('/office/settings', (req, res) => {
  office(req);
  const b = req.body || {};
  const payLink = clean(b.payLink, 300);
  if (payLink && !/^https:\/\/\S+$/i.test(payLink)) throw new HttpError(400, 'The payment link must start with https://', { payLink: 'Must start with https://' });
  req.inst.fees = { ...(req.inst.fees || {}), payLink, payNote: clean(b.payNote, 300), holdOnOverdue: !!b.holdOnOverdue && req.inst.type === 'university' };
  store.save();
  res.json({ settings: req.inst.fees });
});

module.exports = router;
module.exports.feeHold = feeHold;
