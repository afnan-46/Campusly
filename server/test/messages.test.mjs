// Run with: npm test --prefix server   (MongoDB must be running)
// Uses its own temporary database (campusly_test_...) and drops only that one at the end.
import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const DB_NAME = `campusly_test_${process.pid}_${Date.now()}`;
const URI = `mongodb://127.0.0.1:27017/${DB_NAME}`;
Object.assign(process.env, { SMS_PROVIDER: 'simulated', SMS_API_URL: '', QUIET: 'true', CAMPUS_MODE: 'false' });

const app = require('../src/index.js');
const store = require('../src/store.js');
const { seedDatabase } = require('../src/seed.js');
const { signToken } = require('../src/middleware/auth.js');
const { localAddresses, withoutWebFonts } = require('../src/utils/campus.js');
const { MongoClient } = require('mongodb');

let server;
let base;
let ewu;
let p; // people by short name
let n = 0;

before(async () => {
  await store.load(URI);
  await seedDatabase();
  server = app.listen(0);
  await new Promise((r) => { server.once('listening', r); });
  base = `http://127.0.0.1:${server.address().port}/api`;
  const { db } = store;
  ewu = db.institutions.find((i) => i.shortName === 'EWU');
  const by = (field, value) => db.users.find((u) => u[field] === value);
  p = {
    nusrat: by('sid', '2023-1-60-145'), // advisor Mahfuz, all four courses
    arif: by('sid', '2022-3-60-021'),
    mim: by('sid', '2023-2-60-110'), // advisor Farhana, courses CSE302 (Farhana) and CSE347 (Mahfuz)
    pending: by('sid', '2024-1-60-310'),
    mahfuz: by('email', 'mahfuz.rahman@ewubd.edu'),
    farhana: by('email', 'farhana.akter@ewubd.edu'),
    tanvir: by('email', 'tanvir.hasan@ewubd.edu'),
    admin: by('email', 'admin@ewubd.edu'),
    staff: by('email', 'itsupport@ewubd.edu'),
    otherAdmin: db.users.find((u) => u.role === 'admin' && u.institutionId !== ewu.id),
    otherStudent: db.users.find((u) => u.role === 'student' && u.institutionId !== ewu.id),
    owner: by('email', 'owner@campusly.com.bd'),
  };
  Object.entries(p).forEach(([k, u]) => assert.ok(u, `demo account ${k}`));
});

after(async () => {
  if (server) { server.closeAllConnections(); server.close(); }
  await store.close();
  const c = await new MongoClient(URI, { serverSelectionTimeoutMS: 3000 }).connect();
  await c.db(DB_NAME).dropDatabase();
  await c.close();
});

beforeEach(() => {
  store.db.messages = [];
  store.db.notifications = [];
  store.db.smsLog = [];
  ewu.suspended = false;
  ewu.sms = { enabled: false };
  process.env.CAMPUS_MODE = 'false';
  process.env.SMS_PROVIDER = 'simulated';
});

async function call(user, method, path, body) {
  const res = await fetch(base + path, {
    method, headers: { ...(user ? { Authorization: `Bearer ${signToken(user)}` } : {}), 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, data: await res.json() };
}
const send = (from, to, text = 'Hello', clientId = `client-id-${n += 1}`) => call(from, 'POST', '/messages', { to: to.id, text, clientId });

test('allowed pairs can message each other', async () => {
  for (const [from, to] of [
    ['nusrat', 'mahfuz'], // advisor
    ['nusrat', 'tanvir'], // course instructor
    ['mahfuz', 'nusrat'], ['mahfuz', 'mim'], ['tanvir', 'nusrat'], // own students
    ['staff', 'nusrat'], ['staff', 'mahfuz'], ['staff', 'admin'], ['admin', 'mim'], ['admin', 'tanvir'],
  ]) {
    const r = await send(p[from], p[to]);
    assert.equal(r.status, 201, `${from} to ${to}: ${r.data.message}`);
  }
});

test('forbidden pairs get a clear error, and nothing is stored', async () => {
  for (const [from, to, status, words] of [
    ['mim', 'tanvir', 403, /your own advisor/], // not their teacher
    ['nusrat', 'admin', 403, /your own advisor/], ['nusrat', 'staff', 403, /your own advisor/],
    ['tanvir', 'mim', 403, /your own students/], ['mahfuz', 'farhana', 403, /your own students/], ['mahfuz', 'admin', 403, /your own students/],
    ['admin', 'admin', 403, /cannot message/], ['admin', 'pending', 403, /cannot message/],
  ]) {
    const r = await send(p[from], p[to]);
    assert.equal(r.status, status, `${from} to ${to}`);
    assert.match(r.data.message, words);
  }
  assert.equal((await call(null, 'GET', '/messages')).status, 401);
  assert.equal((await call(p.owner, 'GET', '/messages')).status, 403);
  assert.equal(store.db.messages.length, 0);
});

test('students and teachers can answer an office or admin that wrote first', async () => {
  for (const [office, user, other] of [['staff', 'nusrat', 'mim'], ['admin', 'mahfuz', 'tanvir']]) {
    const ids = async (u) => (await call(p[u], 'GET', '/messages/contacts')).data.contacts.map((c) => c.id);
    assert.equal((await send(p[user], p[office])).status, 403, `${user} before`);
    assert.ok(!(await ids(user)).includes(p[office].id));
    assert.equal((await send(p[office], p[user])).status, 201);
    assert.equal((await call(p[user], 'GET', `/messages/${p[office].id}`)).data.canSend, true);
    assert.ok((await ids(user)).includes(p[office].id));
    assert.equal((await send(p[user], p[office], 'Thank you')).status, 201, `${user} after`);
    assert.equal((await send(p[other], p[office])).status, 403, `${other} was not written to`);
  }
});

test('the contact list holds exactly the people you may write to', async () => {
  const names = async (u) => (await call(u, 'GET', '/messages/contacts')).data.contacts.map((c) => c.id).sort();
  // Teachers, plus classmates for an emergency message (students of the same department or course).
  const classmates = store.db.users.filter((u) => u.institutionId === ewu.id && u.role === 'student' && u.status === 'active' && u.id !== p.mim.id
    && (u.dept === p.mim.dept || (u.courses || []).some((c) => (p.mim.courses || []).includes(c)))).map((u) => u.id);
  assert.deepEqual(await names(p.mim), [p.mahfuz.id, p.farhana.id, ...classmates].sort());
  assert.ok(!(await names(p.tanvir)).includes(p.mim.id));
  const all = store.db.users.filter((u) => u.institutionId === ewu.id && u.id !== p.admin.id && u.status === 'active').map((u) => u.id).sort();
  assert.deepEqual(await names(p.admin), all);
});

test('the same clientId never makes a second message, also when sent at the same moment', async () => {
  const results = await Promise.all([1, 2, 3].map(() => send(p.nusrat, p.mahfuz, 'Once', 'same-client-id')));
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 200, 201]);
  assert.equal(new Set(results.map((r) => r.data.message.id)).size, 1);
  assert.equal(store.db.messages.length, 1);
  // Another person may use the same id.
  assert.equal((await send(p.arif, p.mahfuz, 'Mine', 'same-client-id')).status, 201);
});

test('bad input is refused', async () => {
  assert.equal((await send(p.nusrat, p.mahfuz, '   ')).status, 400);
  assert.equal((await send(p.nusrat, p.mahfuz, 'x'.repeat(1001))).status, 400);
  assert.equal((await send(p.nusrat, p.mahfuz, 'x'.repeat(1000))).status, 201);
  assert.equal((await send(p.nusrat, p.mahfuz, { $gt: '' })).status, 400);
  assert.equal((await send(p.nusrat, p.mahfuz, 'no id', '')).status, 400);
  assert.equal((await send(p.nusrat, { id: 'nobody' })).status, 404);
  assert.equal((await call(p.nusrat, 'GET', `/messages/${p.mahfuz.id}?after=nonsense`)).status, 400);
});

test('unread counts, read marks and conversation order', async () => {
  await send(p.nusrat, p.mahfuz, 'one');
  await send(p.nusrat, p.mahfuz, 'two');
  await send(p.arif, p.mahfuz, 'three');
  let d = (await call(p.mahfuz, 'GET', '/messages')).data;
  assert.equal(d.unread, 3);
  assert.deepEqual(d.conversations.map((c) => [c.person.name, c.unread, c.last.text]), [['Arif Hossain', 1, 'three'], ['Nusrat Jahan', 2, 'two']]);
  assert.equal((await call(p.nusrat, 'GET', '/messages')).data.unread, 0, 'your own messages are not unread');
  assert.equal((await call(p.mahfuz, 'POST', `/messages/${p.nusrat.id}/read`)).data.read, 2);
  d = (await call(p.mahfuz, 'GET', '/messages')).data;
  assert.equal(d.unread, 1);
  assert.ok(store.db.messages.filter((m) => m.fromId === p.nusrat.id).every((m) => m.readAt));
});

test('a thread is oldest first, and ?after= returns only newer messages, even within one millisecond', async () => {
  const sent = [];
  for (let i = 0; i < 12; i += 1) sent.push((await send(p.nusrat, p.mahfuz, `m${i}`)).data.message);
  const path = `/messages/${p.nusrat.id}`;
  const all = (await call(p.mahfuz, 'GET', path)).data;
  assert.deepEqual(all.messages.map((m) => m.text), sent.map((m) => m.text));
  assert.equal(all.canSend, true);
  const later = (await call(p.mahfuz, 'GET', `${path}?after=${sent[4].createdAt}`)).data.messages;
  assert.deepEqual(later.map((m) => m.text), sent.slice(5).map((m) => m.text));
});

test('institutions are isolated, and nobody reads a thread they are not part of', async () => {
  await send(p.nusrat, p.mahfuz, 'private');
  assert.equal((await send(p.otherAdmin, p.nusrat)).status, 404);
  assert.equal((await send(p.admin, p.otherStudent)).status, 404);
  assert.equal((await call(p.otherAdmin, 'GET', `/messages/${p.nusrat.id}`)).status, 404);
  assert.equal((await call(p.otherAdmin, 'GET', '/messages')).data.conversations.length, 0);
  assert.ok(!(await call(p.otherAdmin, 'GET', '/messages/contacts')).data.contacts.some((c) => c.id === p.nusrat.id));
  // Even the institution's own admin only sees their own conversations.
  assert.equal((await call(p.admin, 'GET', `/messages/${p.nusrat.id}`)).data.messages.length, 0);
  assert.equal((await call(p.arif, 'GET', `/messages/${p.mahfuz.id}`)).data.messages.length, 0);
});

test('an old thread with a teacher who no longer teaches the student can be read, but not answered, and says why', async () => {
  await send(p.nusrat, p.mahfuz, 'Hello');
  store.db.messages[0].toId = p.farhana.id; // a teacher Nusrat may not write to now
  const { advisorId, courses } = p.nusrat;
  Object.assign(p.nusrat, { advisorId: null, courses: [] });
  const d = (await call(p.nusrat, 'GET', `/messages/${p.farhana.id}`)).data;
  Object.assign(p.nusrat, { advisorId, courses });
  assert.equal(d.messages.length, 1);
  assert.equal(d.canSend, false);
  assert.match(d.reason, /your own advisor/);
});

test('a paused institution can read but not send', async () => {
  await send(p.nusrat, p.mahfuz);
  ewu.suspended = true;
  assert.equal((await call(p.mahfuz, 'GET', `/messages/${p.nusrat.id}`)).data.messages.length, 1);
  assert.equal((await send(p.mahfuz, p.nusrat)).status, 403);
  assert.equal(store.db.messages.length, 1);
});

test('the receiver gets one notification and one SMS until they read it, without the message text', async () => {
  ewu.sms = { enabled: true };
  Object.assign(p.mahfuz, { phone: '8801712345678', smsAlerts: true });
  await send(p.nusrat, p.mahfuz, 'secret words');
  await send(p.nusrat, p.mahfuz, 'more');
  assert.deepEqual(store.db.notifications.map((x) => [x.to, x.text, x.link]), [[p.mahfuz.id, 'New message from Nusrat Jahan.', `/messages?with=${p.nusrat.id}`]]);
  assert.equal(store.db.smsLog.length, 1);
  assert.ok(!store.db.smsLog[0].text.includes('secret'));
  await call(p.mahfuz, 'POST', `/messages/${p.nusrat.id}/read`);
  assert.equal(store.db.notifications[0].read, true);
  await send(p.nusrat, p.mahfuz, 'again');
  assert.equal(store.db.notifications.length, 2);
});

test('campus mode never uses the internet SMS gateway', async () => {
  ewu.sms = { enabled: true };
  Object.assign(p.mahfuz, { phone: '8801712345678', smsAlerts: true });
  process.env.CAMPUS_MODE = 'true';
  process.env.SMS_PROVIDER = 'http';
  await send(p.nusrat, p.mahfuz);
  assert.equal(store.db.smsLog[0].status, 'offline');
});

test('campus mode lists usable addresses and removes web fonts from the page', () => {
  const v4 = (address, internal = false) => ({ family: 'IPv4', address, internal });
  assert.deepEqual(localAddresses({
    Wifi: [{ family: 'IPv6', address: 'fe80::1', internal: false }, v4('192.168.0.12')], Ethernet: [v4('169.254.1.2')], Loopback: [v4('127.0.0.1', true)],
  }), [{ name: 'Wifi', address: '192.168.0.12' }]);
  const page = withoutWebFonts('<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />\n<link href="https://fonts.googleapis.com/css2?family=Inter" rel="stylesheet" />\n<link rel="stylesheet" href="/assets/a.css">');
  assert.equal(page.trim(), '<link rel="stylesheet" href="/assets/a.css">');
});
