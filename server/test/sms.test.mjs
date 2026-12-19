// Run with: npm test --prefix server   (MongoDB must be running)
// Uses its own temporary database (campusly_test_...) and drops only that one at the end.
import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const DB_NAME = `campusly_test_${process.pid}_${Date.now()}`;
const URI = `mongodb://127.0.0.1:27017/${DB_NAME}`;
Object.assign(process.env, { SMS_PROVIDER: 'simulated', SMS_API_URL: '', SMS_API_KEY: '', SMS_SENDER_ID: '', QUIET: 'true', DEMO_SCHOOLS: 'true' });

const app = require('../src/index.js');
const store = require('../src/store.js');
const { seedDatabase } = require('../src/seed.js');
const { signToken } = require('../src/middleware/auth.js');
const { notify } = require('../src/utils/notify.js');
const { warnExpiringPlans } = require('../src/utils/expiry.js');
const { normalisePhone, closeInterrupted, DAILY_LIMIT } = require('../src/utils/sms.js');
const { MongoClient } = require('mongodb');

const PHONE = '8801712345678';
let server;
let base;
let inst;
let admin;
let student;
let teacher;
const printed = [];
const realLog = console.log;
const realError = console.error;

before(async () => {
  await store.load(URI);
  await seedDatabase();
  server = app.listen(0);
  await new Promise((r) => { server.once('listening', r); });
  base = `http://127.0.0.1:${server.address().port}/api`;
  console.log = (...a) => printed.push(a.join(' '));
  console.error = (...a) => printed.push(a.join(' '));
});

after(async () => {
  console.log = realLog;
  console.error = realError;
  if (server) { server.closeAllConnections(); server.close(); }
  await store.close();
  const c = await new MongoClient(URI, { serverSelectionTimeoutMS: 3000 }).connect();
  await c.db(DB_NAME).dropDatabase();
  await c.close();
});

// Every test starts with SMS on for EWU, and one student with a number.
beforeEach(() => {
  process.env.SMS_PROVIDER = 'simulated';
  process.env.SMS_API_URL = '';
  const { db } = store;
  inst = db.institutions.find((i) => i.shortName === 'EWU');
  const member = (role) => db.users.find((u) => u.institutionId === inst.id && u.role === role);
  admin = member('admin');
  student = db.users.find((u) => u.sid === '2023-1-60-145');
  teacher = member('faculty');
  inst.sms = { enabled: true };
  inst.suspended = false;
  [admin, teacher].forEach((u) => { u.phone = ''; });
  Object.assign(student, { phone: PHONE, smsAlerts: true });
  db.smsLog = [];
  printed.length = 0;
});

async function call(user, method, path, body) {
  const res = await fetch(base + path, {
    method, headers: { Authorization: `Bearer ${signToken(user)}`, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, data: await res.json() };
}
async function settled(ms = 2000) {
  const end = Date.now() + ms;
  while (store.db.smsLog.some((s) => s.status === 'queued')) {
    if (Date.now() > end) throw new Error('SMS still queued');
    await new Promise((r) => { setTimeout(r, 20); });
  }
  return store.db.smsLog;
}
function pendingAppt() {
  const a = {
    id: store.newId(), institutionId: inst.id, studentId: student.id, facultyId: teacher.id, type: 'Advising', course: null,
    date: '2099-01-04', time: '10:00', mode: 'In person', agenda: 'Test', status: 'Pending', note: '', createdAt: store.now(),
  };
  store.db.appointments.push(a);
  return a;
}
async function gateway(handler) {
  const s = http.createServer(handler).listen(0);
  await new Promise((r) => { s.once('listening', r); });
  return { url: `http://127.0.0.1:${s.address().port}`, close: () => { s.closeAllConnections(); s.close(); } };
}

test('numbers are normalised, and invalid ones are rejected', () => {
  ['01712345678', '+8801712345678', '8801712345678', '01712-345 678'].forEach((n) => assert.equal(normalisePhone(n), PHONE, n));
  ['', null, undefined, '0171234567', '017123456789', '01212345678', '+919812345678', 'abc', '1712345678'].forEach((n) => assert.equal(normalisePhone(n), '', String(n)));
});

test('a person can set their number and switch, and sees an error for a bad number', async () => {
  let r = await call(student, 'PATCH', '/auth/me', { phone: '+8801811111111', smsAlerts: false });
  assert.equal(r.status, 200);
  assert.deepEqual([r.data.user.phone, r.data.user.smsAlerts], ['8801811111111', false]);
  r = await call(student, 'PATCH', '/auth/me', { phone: '12345' });
  assert.equal(r.status, 400);
  assert.ok(r.data.fields.phone);
  assert.equal(student.phone, '8801811111111');
  r = await call(student, 'PATCH', '/auth/me', { phone: '' });
  assert.equal(r.data.user.phone, '');
  // Adding a number again does not undo an earlier "off".
  r = await call(student, 'PATCH', '/auth/me', { phone: '01712345678' });
  assert.equal(r.data.user.smsAlerts, false);
  // A first number switches alerts on.
  delete teacher.smsAlerts;
  r = await call(teacher, 'PATCH', '/auth/me', { phone: '01912345678' });
  assert.equal(r.data.user.smsAlerts, true);
});

test('confirming, declining and cancelling send an SMS; booking does not; numbers are masked in the console', async () => {
  teacher.phone = '8801912345678';
  teacher.smsAlerts = true;
  for (const [user, action] of [[teacher, 'accept'], [teacher, 'decline'], [student, 'cancel']]) {
    const a = pendingAppt();
    assert.equal((await call(user, 'PATCH', `/appointments/${a.id}/${action}`, {})).status, 200);
  }
  notify(student.id, 'An ordinary notification');
  const log = await settled();
  assert.deepEqual(log.map((s) => [s.userId, s.status]), [[student.id, 'simulated'], [student.id, 'simulated'], [teacher.id, 'simulated']]);
  assert.deepEqual(log.map((s) => s.text.match(/confirmed|declined|cancelled/)[0]), ['confirmed', 'declined', 'cancelled']);
  log.forEach((s) => assert.ok(s.text.length < 160, s.text));
  assert.ok(printed.some((l) => l.includes('88017*****678')));
  assert.ok(!printed.some((l) => l.includes(PHONE)));
});

test('attempts are saved in the smsLog collection', async () => {
  notify(student.id, 'x', '/', { sms: 'saved?' });
  await settled();
  await store.save();
  const c = await new MongoClient(URI).connect();
  const doc = await c.db(DB_NAME).collection('smsLog').findOne({ text: 'saved?' });
  await c.close();
  assert.equal(doc.to, PHONE);
  assert.equal(doc.status, 'simulated');
  assert.equal(doc.provider, 'simulated');
  assert.ok(doc.createdAt);
});

test('opt-out is respected, and the app notification still arrives', () => {
  student.smsAlerts = false;
  notify(student.id, 'opt-out check', '/', { sms: 'no' });
  assert.equal(store.db.smsLog.length, 0);
  assert.ok(store.db.notifications.some((n) => n.to === student.id && n.text === 'opt-out check'));
});

test('nothing is sent while the institution switch is off, which is the default', async () => {
  delete inst.sms;
  notify(student.id, 'x', '/', { sms: 'no' });
  assert.equal(store.db.smsLog.length, 0);
  assert.equal((await call(admin, 'GET', '/admin/settings')).data.settings.sms.enabled, false);
  const r = await call(admin, 'PATCH', '/admin/settings', { sms: { enabled: true } });
  assert.equal(r.data.settings.sms.enabled, true);
  notify(student.id, 'x', '/', { sms: 'yes' });
  assert.equal(store.db.smsLog.length, 1);
});

test('a suspended or expired institution sends nothing', () => {
  inst.suspended = true;
  notify(student.id, 'x', '/', { sms: 'no' });
  inst.suspended = false;
  const { endsAt } = inst.subscription;
  inst.subscription.endsAt = new Date(Date.now() - 1000).toISOString();
  notify(student.id, 'x', '/', { sms: 'no' });
  inst.subscription.endsAt = endsAt;
  assert.equal(store.db.smsLog.length, 0);
});

test('at most 20 SMS per person per day, and yesterday does not count', async () => {
  for (let i = 0; i < DAILY_LIMIT + 2; i += 1) notify(student.id, 'x', '/', { sms: `n${i}` });
  const log = await settled();
  assert.equal(log.filter((s) => s.status === 'simulated').length, 20);
  assert.equal(log.filter((s) => s.status === 'limit').length, 2);
  log.forEach((s) => { s.createdAt = new Date(Date.now() - 48 * 36e5).toISOString(); });
  notify(student.id, 'x', '/', { sms: 'next day' });
  assert.equal((await settled()).at(-1).status, 'simulated');
});

test('a failing gateway does not break confirming an appointment', async () => {
  const broken = await gateway((req, res) => { res.statusCode = 500; res.end('no'); });
  process.env.SMS_PROVIDER = 'http';
  // An error answer, a dead address, no address at all, and an unknown provider name.
  for (const [provider, url] of [['http', broken.url], ['http', 'http://127.0.0.1:1/?n={to}&k={key}'], ['http', ''], ['typo', '']]) {
    process.env.SMS_PROVIDER = provider;
    process.env.SMS_API_URL = url;
    const a = pendingAppt();
    const r = await call(teacher, 'PATCH', `/appointments/${a.id}/accept`, {});
    assert.equal(r.status, 200);
    assert.equal(r.data.appointment.status, 'Confirmed');
    assert.equal((await settled(6000)).at(-1).status, 'failed');
  }
  broken.close();
  assert.ok(!printed.some((l) => l.includes(PHONE)));
});

test('a gateway that never answers is given up after 8 seconds, and the request does not wait for it', async () => {
  const silent = await gateway(() => {});
  process.env.SMS_PROVIDER = 'http';
  process.env.SMS_API_URL = silent.url;
  const started = Date.now();
  const r = await call(teacher, 'PATCH', `/appointments/${pendingAppt().id}/accept`, {});
  assert.equal(r.status, 200);
  assert.ok(Date.now() - started < 2000);
  assert.equal((await settled(10000)).at(-1).status, 'failed');
  assert.ok(Date.now() - started >= 7500);
  silent.close();
});

test('the http provider works as GET with placeholders and as JSON POST', async () => {
  const seen = [];
  const gw = await gateway((req, res) => {
    let body = '';
    req.on('data', (d) => { body += d; });
    req.on('end', () => { seen.push({ method: req.method, url: req.url, auth: req.headers.authorization, body }); res.end('ok'); });
  });
  Object.assign(process.env, { SMS_PROVIDER: 'http', SMS_API_KEY: 'test-key', SMS_SENDER_ID: 'CAMPUSLY' });
  process.env.SMS_API_URL = `${gw.url}/send?api_key={key}&senderid={sender}&number={to}&message={text}`;
  notify(student.id, 'x', '/', { sms: 'A & B' });
  await settled();
  process.env.SMS_API_URL = `${gw.url}/send`;
  notify(student.id, 'x', '/', { sms: 'A & B' });
  const log = await settled();
  gw.close();
  Object.assign(process.env, { SMS_API_KEY: '', SMS_SENDER_ID: '' });
  assert.deepEqual(log.map((s) => s.status), ['sent', 'sent']);
  assert.equal(seen[0].method, 'GET');
  assert.equal(seen[0].url, `/send?api_key=test-key&senderid=CAMPUSLY&number=${PHONE}&message=A%20%26%20B`);
  assert.equal(seen[1].method, 'POST');
  assert.equal(seen[1].auth, 'Bearer test-key');
  assert.deepEqual(JSON.parse(seen[1].body), { to: PHONE, text: 'A & B', sender: 'CAMPUSLY' });
});

test('report updates send an SMS, and an anonymous reporter never shows in the admin log', async () => {
  const add = (code, anonymous) => store.db.reports.push({
    institutionId: inst.id, code, title: 'Test report', category: inst.categories[0].name, location: 'Lab', description: 'Testing the SMS alert.',
    priority: 'Normal', anonymous, reporterId: student.id, reporterName: student.name, dept: inst.offices[0], photo: null,
    status: 'Submitted', createdAt: store.now(), history: [],
  });
  add('CP-9001', false);
  add('CP-9002', true);
  for (const code of ['CP-9001', 'CP-9002']) assert.equal((await call(admin, 'POST', `/reports/${code}/advance`, {})).status, 200);
  assert.equal((await settled()).length, 2);
  const { entries } = (await call(admin, 'GET', '/admin/sms-log')).data;
  assert.equal(entries.length, 1);
  assert.match(entries[0].text, /CP-9001 is now acknowledged/);
});

test('the SMS log is for admins only, and only shows their own institution', async () => {
  notify(student.id, 'x', '/', { sms: 'EWU only' });
  assert.equal((await call(student, 'GET', '/admin/sms-log')).status, 403);
  const other = store.db.users.find((u) => u.role === 'admin' && u.institutionId !== inst.id);
  assert.equal((await call(other, 'GET', '/admin/sms-log')).data.entries.length, 0);
});

test('an admin can add and edit a phone; no password is made or sent', async () => {
  const body = { role: 'staff', name: 'Sms Tester', email: 'sms.tester@ewubd.edu', office: inst.offices[0], phone: '01612345678' };
  let r = await call(admin, 'POST', '/admin/people', body);
  assert.equal(r.status, 201);
  assert.equal(r.data.person.phone, '8801612345678');
  assert.equal(r.data.person.smsAlerts, true);
  assert.equal(r.data.temporaryPassword, undefined);
  const id = r.data.person.id;
  assert.equal(store.userById(id).passwordHash, null, 'they choose their own password with an email code');
  assert.equal((await call(admin, 'POST', `/admin/people/${id}/password`, {})).status, 404, 'the temporary-password route is gone');
  assert.equal((await settled()).length, 0, 'no SMS about passwords');
  r = await call(admin, 'PATCH', `/admin/people/${id}`, { ...body, phone: 'nope' });
  assert.ok(r.data.fields.phone);
  const { phone, ...noPhone } = body;
  r = await call(admin, 'PATCH', `/admin/people/${id}`, noPhone);
  assert.equal(r.data.person.phone, '8801612345678', 'an edit without a phone field keeps the number');
});

test('the Excel import saves phones, repairs the missing 0, and reports bad numbers', async () => {
  const row = (n, Phone) => ({ Name: `Import Person ${n}`, 'Student ID': `IMP-00${n}`, Email: `imp${n}@std.ewubd.edu`, Department: inst.groups[0], Phone });
  const rows = [row(1, '01512345678'), row(2, '1512345679'), row(3, 'bad'), row(4, '')];
  const r = await call(admin, 'POST', '/admin/people/import', { role: 'student', mode: 'commit', rows });
  assert.equal(r.data.created, 3);
  assert.match(r.data.errors[0].errors[0], /Mobile number/);
  const phoneOf = (sid) => store.db.users.find((u) => u.sid === sid).phone;
  assert.deepEqual([phoneOf('IMP-001'), phoneOf('IMP-002'), phoneOf('IMP-004')], ['8801512345678', '8801512345679', '']);
  assert.equal(r.data.credentials, undefined, 'no passwords are made');
  assert.equal((await settled()).length, 0);
});

test('admins are told once when the plan ends in 3 days, and again only after a new end date', async () => {
  Object.assign(admin, { phone: '8801812345678', smsAlerts: true });
  const old = inst.subscription.endsAt;
  const inDays = (d) => new Date(Date.now() + d * 864e5 - 60000).toISOString();
  inst.subscription.endsAt = inDays(4);
  warnExpiringPlans();
  assert.equal(store.db.smsLog.length, 0);
  inst.subscription.endsAt = inDays(3);
  warnExpiringPlans();
  warnExpiringPlans();
  assert.equal(store.db.smsLog.length, 1);
  assert.match(store.db.smsLog[0].text, /ends in 3 days/);
  inst.subscription.endsAt = inDays(2);
  warnExpiringPlans();
  assert.equal(store.db.smsLog.length, 2);
  inst.subscription.endsAt = old;
  await settled();
});

test('texts interrupted by a restart are marked failed, not sent twice', () => {
  store.db.smsLog.push({ id: store.newId(), institutionId: inst.id, userId: student.id, to: PHONE, text: 'x', status: 'queued', provider: 'simulated', createdAt: store.now() });
  closeInterrupted();
  assert.equal(store.db.smsLog[0].status, 'failed');
});
