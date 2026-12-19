// Online payment for the institution's Campusly subscription (SSLCommerz: cards, bKash, Nagad, Rocket, net banking).
// The money goes to Campusly. When SSLCommerz confirms a payment, the plan is extended at once: nobody has to check it.
// It is switched on by setting SSLC_STORE_ID and SSLC_STORE_PASS (and SSLC_LIVE=true for real money).
// Without them, institutions pay with the bKash / Nagad send-money form and the Campusly team checks the transaction.
const store = require('../store');

const cfg = () => ({
  id: process.env.SSLC_STORE_ID || '',
  pass: process.env.SSLC_STORE_PASS || '',
  live: String(process.env.SSLC_LIVE).toLowerCase() === 'true',
});
const enabled = () => !!(cfg().id && cfg().pass);
const host = () => (cfg().live ? 'https://securepay.sslcommerz.com' : 'https://sandbox.sslcommerz.com');
const publicUrl = () => (process.env.PUBLIC_URL || process.env.CLIENT_URL || 'http://localhost:5000').replace(/\/$/, '');

// Starts a payment page. Returns the URL to send the admin to.
async function startCheckout(payment, inst, admin) {
  const c = cfg();
  const api = `${publicUrl()}/api/public/pay`;
  const form = new URLSearchParams({
    store_id: c.id, store_passwd: c.pass, total_amount: String(payment.amount), currency: 'BDT', tran_id: payment.id,
    success_url: `${api}/return`, fail_url: `${api}/return`, cancel_url: `${api}/return`, ipn_url: `${api}/ipn`,
    cus_name: admin.name.slice(0, 50), cus_email: admin.email || 'billing@campusly.app', cus_phone: admin.phone || '01700000000',
    cus_add1: inst.city || 'Bangladesh', cus_city: inst.city || 'Dhaka', cus_country: 'Bangladesh',
    shipping_method: 'NO', product_name: `Campusly ${payment.plan} (${payment.cycle})`, product_category: 'Software', product_profile: 'non-physical-goods',
    value_a: inst.id,
  });
  const r = await fetch(`${host()}/gwprocess/v4/api.php`, { method: 'POST', body: form });
  const d = await r.json().catch(() => ({}));
  if (d.status !== 'SUCCESS' || !d.GatewayPageURL) throw new Error(d.failedreason || 'The payment gateway did not answer.');
  return d.GatewayPageURL;
}

// Asks SSLCommerz whether a payment is real (never trusts what the browser or IPN post says by itself).
async function validate(valId) {
  const c = cfg();
  const u = `${host()}/validator/api/validationserverAPI.php?val_id=${encodeURIComponent(valId)}&store_id=${encodeURIComponent(c.id)}&store_passwd=${encodeURIComponent(c.pass)}&format=json`;
  const r = await fetch(u);
  return r.json();
}

// Confirms a gateway payment and extends the plan. Safe to call twice (IPN and return can both arrive).
async function confirm(body, { validator = validate } = {}) {
  const p = store.db.payments.find((x) => x.id === String(body.tran_id || ''));
  if (!p || p.method !== 'gateway') return { ok: false, reason: 'unknown payment' };
  if (p.status === 'verified') return { ok: true, already: true, payment: p };
  if (!body.val_id) return { ok: false, reason: 'no validation id' };
  const v = await validator(String(body.val_id));
  const good = v && (v.status === 'VALID' || v.status === 'VALIDATED') && String(v.tran_id) === p.id
    && Math.abs(Number(v.amount) - Number(p.amount)) < 1 && (v.currency_type || v.currency || 'BDT') === 'BDT';
  if (!good) {
    p.gatewayNote = `Not confirmed by the gateway (${(v && v.status) || 'no answer'}).`;
    store.save();
    return { ok: false, reason: 'not valid' };
  }
  const inst = store.instById(p.institutionId);
  const { extendSubscription } = require('./company');
  extendSubscription(inst, { plan: p.plan, cycle: p.cycle, trial: false });
  Object.assign(p, { status: 'verified', trxId: v.bank_tran_id || p.trxId, payerNumber: v.card_type || '', decidedAt: store.now(), decidedBy: 'Payment gateway' });
  const { notify } = require('./notify');
  store.db.users.filter((u) => u.institutionId === inst.id && u.role === 'admin')
    .forEach((u) => notify(u.id, `Payment received. ${inst.name} is paid until ${new Date(inst.subscription.endsAt).toDateString()}.`, '/billing'));
  require('./notify').notifyCompany(`${inst.name} paid ৳${p.amount} online. The plan was extended automatically.`, '/payments');
  store.save();
  return { ok: true, payment: p };
}

module.exports = { enabled, startCheckout, confirm };
