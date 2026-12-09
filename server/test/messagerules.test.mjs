// Run with: npm test --prefix server   (MongoDB must be running)
// Message rules: no links or offensive words (students get blocked), one emergency message a month
// between students, a send-rate limit, and reporting a message to the admins.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const DB_NAME = `campusly_test_${process.pid}_${Date.now()}_rules`;
const URI = `mongodb://127.0.0.1:27017/${DB_NAME}`;
Object.assign(process.env, { SMS_PROVIDER: 'simulated', SMS_API_URL: '', QUIET: 'true', CAMPUS_MODE: 'false', DEMO_MODE: 'true' });

const app = require('../src/index.js');
const store = require('../src/store.js');
const { seedDatabase } = require('../src/seed.js');
const { checkMessage } = require('../src/utils/moderation.js');
const { MongoClient } = require('mongodb');

let server; let base; let ewu;
before(async () => {
  await store.load(URI);
  await seedDatabase();
  server = app.listen(0);
  await new Promise((r) => { server.once('listening', r); });
  base = `http://127.0.0.1:${server.address().port}/api`;
  ewu = store.db.institutions.find((i) => i.shortName === 'EWU');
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
const login = async (identifier, password) => (await call('POST', '/auth/login', { body: { institutionId: ewu.id, identifier, password } })).data.token;
const user = (k) => store.db.users.find((u) => u.institutionId === ewu.id && (u.sid === k || u.email === k));
let n = 0;
const send = (token, to, text) => call('POST', '/messages', { token, body: { to: user(to).id, text, clientId: `rules-test-${(n += 1)}-abcdef` } });

test('the filter spots links and offensive words but not normal study talk', () => {
  for (const bad of ['see https://x.com', 'www.site.org now', 'join t.me/abc', 'go to facebook.com/abc', 'f u c k you', 'f.u.c.k', 'fuuuuck', 'tui ekta magi', 'kuttar bachcha', 'shala harAmjada', 'I will kill you']) {
    assert.ok(checkMessage(bad), `should catch: ${bad}`);
  }
  for (const ok of ['Can we meet about CSE347 at 10:30?', 'My email is nusrat@std.ewubd.edu', 'Assignment 2 page replacement', 'Room 431 projector', 'I passed the class assessment', 'Dr. Mahfuz said B.Sc. results come next week', 'Sussex University scholarship']) {
    assert.equal(checkMessage(ok), null, `should allow: ${ok}`);
  }
});

test('a teacher sending a link is stopped but not blocked', async () => {
  const t = await login('mahfuz.rahman@ewubd.edu', 'faculty123');
  const r = await send(t, '2023-1-60-145', 'Notes here: https://drive.example.com/file');
  assert.equal(r.status, 400);
  assert.equal(user('mahfuz.rahman@ewubd.edu').status || 'active', 'active');
});

test('a student sending an offensive word is blocked, signed out and reported to the admin', async () => {
  const t = await login('2022-1-60-087', 'student123');
  const r = await send(t, 'tanvir.hasan@ewubd.edu', 'sir you are a bastard');
  assert.equal(r.status, 403);
  assert.match(r.data.message, /blocked/);
  const u = user('2022-1-60-087');
  assert.equal(u.status, 'blocked');
  assert.equal((await call('GET', '/auth/me', { token: t })).status, 401, 'signed out');
  const again = await call('POST', '/auth/login', { body: { institutionId: ewu.id, identifier: '2022-1-60-087', password: 'student123' } });
  assert.equal(again.status, 403);
  const admin = user('admin@ewubd.edu');
  assert.ok(store.db.notifications.some((x) => x.to === admin.id && /was blocked/.test(x.text)));
  // The admin sees it and unblocks.
  const a = await login('admin@ewubd.edu', 'admin123');
  const people = await call('GET', '/admin/people?role=student', { token: a });
  assert.ok(JSON.stringify(people.data).includes('"blocked":true'));
  assert.equal((await call('POST', `/admin/people/${u.id}/unblock`, { token: a })).status, 200);
  assert.ok(await login('2022-1-60-087', 'student123'));
});

test('students may send one emergency message a month to a classmate', async () => {
  const t = await login('2023-2-60-110', 'student123');
  const first = await send(t, '2023-1-60-145', 'Emergency: the CSE302 lab test moved to 9 am tomorrow.');
  assert.equal(first.status, 201, first.data.message);
  assert.equal(first.data.message.emergency, true);
  const second = await send(t, '2023-1-60-145', 'Also bring your ID card.');
  assert.equal(second.status, 429);
  const thread = await call('GET', `/messages/${user('2023-1-60-145').id}`, { token: t });
  assert.equal(thread.data.canSend, false);
  // Messages to teachers are not limited.
  assert.equal((await send(t, 'farhana.akter@ewubd.edu', 'Ma\'am, I will be late to the lab.')).status, 201);
});

test('a received message can be reported to the admins', async () => {
  const t = await login('2023-1-60-145', 'student123');
  const m = store.db.messages.find((x) => x.toId === user('2023-1-60-145').id);
  const r = await call('POST', `/messages/${m.id}/report`, { token: t });
  assert.equal(r.status, 200);
  assert.ok(m.reportedAt);
  const other = store.db.messages.find((x) => x.fromId === user('2023-1-60-145').id);
  if (other) assert.equal((await call('POST', `/messages/${other.id}/report`, { token: t })).status, 404, 'only messages you received');
});

test('sending too fast is slowed down', async () => {
  const t = await login('mahfuz.rahman@ewubd.edu', 'faculty123');
  let last;
  for (let i = 0; i < 31; i += 1) last = await send(t, '2023-1-60-145', `Reminder number ${i + 1} about the meeting.`);
  assert.equal(last.status, 429);
});
