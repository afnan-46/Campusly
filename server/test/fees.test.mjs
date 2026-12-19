// Run with: npm test --prefix server   (MongoDB must be running)
// Fees paid to the institution (Campusly never holds the money), fee holds, and online subscription payments.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const DB_NAME = `campusly_test_${process.pid}_${Date.now()}_fees`;
const URI = `mongodb://127.0.0.1:27017/${DB_NAME}`;
Object.assign(process.env, { SMS_PROVIDER: 'simulated', SMS_API_URL: '', QUIET: 'true', CAMPUS_MODE: 'false', DEMO_MODE: 'true', DEMO_SCHOOLS: 'true' });

const app = require('../src/index.js');
const store = require('../src/store.js');
const { seedDatabase } = require('../src/seed.js');
const { MongoClient } = require('mongodb');

let server; let base; let ewu; let shs;
before(async () => {
  await store.load(URI);
  await seedDatabase();
  server = app.listen(0);
  await new Promise((r) => { server.once('listening', r); });
  base = `http://127.0.0.1:${server.address().port}/api`;
  ewu = store.db.institutions.find((i) => i.shortName === 'EWU');
  shs = store.db.institutions.find((i) => i.shortName === 'SHS');
});
after(async () => {
  if (server) { server.closeAllConnections(); server.close(); }
  await store.close();
  const c = await new MongoClient(URI, { serverSelectionTimeoutMS: 3000 }).connect();
  await c.db(DB_NAME).dropDatabase();
  await c.close();
});
async function call(method, path, { token, body } = {}) {
  const res = await fetch(base + path, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: res.status, data: await res.json().catch(() => ({})) };
}
const login = async (inst, identifier, password) => {
  const r = await call('POST', '/auth/login', { body: { institutionId: inst.id, identifier, password } });
  assert.ok(r.data.token, `${identifier}: ${r.data.message}`);
  return r.data.token;
};




test('the fees office charges a class, records a payment with a receipt; students and guardians see it', async () => {
  const office = await login(ewu, 'accounts@ewubd.edu', 'staff123');
  const o = await call('GET', '/fees/office', { token: office });
  assert.equal(o.status, 200, o.data.message);
  assert.ok(o.data.totals.outstanding > 0);
  const c = await call('POST', '/fees/office/charge', { token: office, body: { title: 'Lab fee', amount: 2500, dueDate: '2027-01-15', group: 'CSE' } });
  assert.equal(c.status, 201, c.data.message);
  const nusrat = await login(ewu, '2023-1-60-145', 'student123');
  const me = await call('GET', '/fees/me', { token: nusrat });
  const lab = me.data.accounts[0].items.find((i) => i.title === 'Lab fee');
  assert.ok(lab && me.data.payLink.startsWith('https://'));
  const p = await call('POST', `/fees/office/fees/${lab.id}/payment`, { token: office, body: { amount: 2500, method: 'bkash', ref: '8N7A6B' } });
  assert.equal(p.status, 200, p.data.message);
  assert.ok(p.data.receipts[0].no.startsWith('EWU-'));
  assert.equal((await call('GET', '/fees/office', { token: nusrat })).status, 403);
  const dad = await login(shs, 'guardian@sunrise.edu.bd', 'parent123');
  assert.ok((await call('GET', '/fees/me', { token: dad })).data.accounts[0].balance > 0);
});

test('overdue fees block registration when the university turns the fee hold on', async () => {
  const arif = await login(ewu, '2022-3-60-021', 'student123');
  const me = await call('GET', '/registration/me', { token: arif });
  assert.ok(me.data.holds.some((h) => h.kind === 'fees'));
});

test('an online subscription payment extends the plan only after the gateway confirms it', async () => {
  const gw = require('../src/utils/gateway.js');
  const p = { id: store.newId(), institutionId: shs.id, kind: 'renew', plan: 'standard', cycle: 'monthly', amount: 5000, method: 'gateway', trxId: '', status: 'pending', createdAt: store.now() };
  store.db.payments.push(p);
  const before = shs.subscription && shs.subscription.endsAt;
  const bad = await gw.confirm({ tran_id: p.id, val_id: 'x' }, { validator: async () => ({ status: 'VALID', tran_id: p.id, amount: '10', currency_type: 'BDT' }) });
  assert.equal(bad.ok, false, 'wrong amount is refused');
  const ok = await gw.confirm({ tran_id: p.id, val_id: 'x' }, { validator: async () => ({ status: 'VALID', tran_id: p.id, amount: '5000.00', currency_type: 'BDT', bank_tran_id: 'BT1' }) });
  assert.equal(ok.ok, true);
  assert.equal(p.status, 'verified');
  assert.notEqual(shs.subscription.endsAt, before);
  assert.equal((await gw.confirm({ tran_id: p.id, val_id: 'x' }, { validator: async () => ({}) })).already, true);
});
