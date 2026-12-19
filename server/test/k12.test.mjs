// Run with: npm test --prefix server   (MongoDB must be running)
// Schools: class teacher attendance with absence SMS, guardians, leave applications, routine, principal overview.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const DB_NAME = `campusly_test_${process.pid}_${Date.now()}_k12`;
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




test('a class teacher takes attendance; the guardian of an absent child gets an SMS', async () => {
  const rokeya = await login(shs, 'rokeya@sunrise.edu.bd', 'faculty123');
  const cl = await call('GET', '/k12/classes', { token: rokeya });
  assert.ok(cl.data.classes.some((c) => c.group === 'Class 8' && c.mine));
  const sheet = await call('GET', '/k12/attendance/Class%208', { token: rokeya });
  const ayan = sheet.data.students.find((s) => s.sid === '8A-07');
  assert.equal(ayan.guardians, 1);
  shs.sms = { ...(shs.sms || {}), enabled: true };
  const smsBefore = store.db.smsLog.length;
  const r = await call('PUT', '/k12/attendance/Class%208', { token: rokeya, body: { marks: { [ayan.id]: 'A' } } });
  assert.equal(r.status, 200, r.data.message);
  assert.equal(r.data.texted, 1);
  assert.ok(store.db.smsLog.length > smsBefore);
  // Saving again does not text twice.
  assert.equal((await call('PUT', '/k12/attendance/Class%208', { token: rokeya, body: { marks: { [ayan.id]: 'A' } } })).data.texted, 0);
});

test('a guardian sees the family page, applies for leave; the class teacher approves', async () => {
  const dad = await login(shs, 'guardian@sunrise.edu.bd', 'parent123');
  const me = await call('GET', '/auth/me', { token: dad });
  assert.equal(me.data.user.role, 'parent');
  const fam = await call('GET', '/k12/family', { token: dad });
  assert.equal(fam.data.children[0].sid, '8A-07');
  assert.ok(fam.data.children[0].attendance.percent < 100);
  assert.ok(fam.data.children[0].routine.length > 10);
  const kid = fam.data.children[0].id;
  const other = store.db.users.find((u) => u.sid === '8A-15');
  assert.equal((await call('POST', '/k12/leaves', { token: dad, body: { studentId: other.id, from: '2027-01-02', to: '2027-01-03', reason: 'Fever and cold' } })).status, 403);
  const l = await call('POST', '/k12/leaves', { token: dad, body: { studentId: kid, from: '2027-01-02', to: '2027-01-03', reason: 'Fever and cold' } });
  assert.equal(l.status, 201, l.data.message);
  const rokeya = await login(shs, 'rokeya@sunrise.edu.bd', 'faculty123');
  const list = await call('GET', '/k12/leaves', { token: rokeya });
  assert.ok(list.data.leaves.some((x) => x.id === l.data.leave.id));
  assert.equal((await call('POST', `/k12/leaves/${l.data.leave.id}/decide`, { token: rokeya, body: { approve: true } })).data.leave.status, 'approved');
  assert.equal((await call('GET', '/k12/classes', { token: dad })).data.classes.length, 0);
});

test('guardians are added by the class teacher; routine clashes are refused; the admin sees the overview; no parents at universities', async () => {
  const rokeya = await login(shs, 'rokeya@sunrise.edu.bd', 'faculty123');
  const nabila = store.db.users.find((u) => u.sid === '8A-15');
  const g = await call('POST', '/k12/guardians', { token: rokeya, body: { studentId: nabila.id, name: 'Shirin Islam', relation: 'Mother', phone: '01812345678', email: 'shirin@example.com' } });
  assert.equal(g.status, 201, g.data.message);
  const admin = await login(shs, store.db.users.find((u) => u.institutionId === shs.id && u.role === 'admin').email, 'admin123');
  const bad = await call('PUT', '/k12/routine/Class%208', { token: admin, body: { periods: [{ day: 'Sun', start: '09:00', end: '10:00', subject: 'Maths' }, { day: 'Sun', start: '09:30', end: '10:30', subject: 'English' }] } });
  assert.equal(bad.status, 400);
  const ov = await call('GET', '/k12/overview', { token: admin });
  assert.ok(ov.data.rows.some((r) => r.group === 'Class 8' && r.taken));
  const nusrat = await login(ewu, '2023-1-60-145', 'student123');
  assert.equal((await call('GET', '/k12/family', { token: nusrat })).status, 403);
});
