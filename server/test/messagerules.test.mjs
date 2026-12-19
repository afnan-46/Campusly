// Run with: npm test --prefix server   (MongoDB must be running)
// Message rules: no links or offensive words (students get blocked), no student-to-student messages,
// at most 3 unanswered messages to a teacher, teacher holds, a send-rate limit, and reporting a message.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const DB_NAME = `campusly_test_${process.pid}_${Date.now()}_rules`;
const URI = `mongodb://127.0.0.1:27017/${DB_NAME}`;
Object.assign(process.env, { SMS_PROVIDER: 'simulated', SMS_API_URL: '', QUIET: 'true', CAMPUS_MODE: 'false', DEMO_MODE: 'true', DEMO_SCHOOLS: 'true' });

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
  // The account support office (Student Services in the demo) hears about it.
  const helper = user('studentservices@ewubd.edu');
  assert.ok(store.db.notifications.some((x) => x.to === helper.id && /was blocked/.test(x.text)));
  // The admin sees it and unblocks from Accounts, with a note.
  const a = await login('admin@ewubd.edu', 'admin123');
  const people = await call('GET', '/support/people', { token: a });
  assert.ok(people.data.people.some((p) => p.id === u.id && p.status === 'blocked' && /bastard/.test(p.blockedReason)));
  assert.equal((await call('POST', `/support/people/${u.id}/unblock`, { token: a, body: { note: '' } })).status, 400, 'a note is needed');
  assert.equal((await call('POST', `/support/people/${u.id}/unblock`, { token: a, body: { note: 'Spoke to him, he apologised.' } })).status, 200);
  assert.ok(await login('2022-1-60-087', 'student123'));
  assert.ok(store.db.audit.some((x) => x.targetId === u.id && x.action === 'Unblocked the account'));
});

test('students cannot message other students at all', async () => {
  const t = await login('2023-2-60-110', 'student123');
  const r = await send(t, '2023-1-60-145', 'Emergency: the CSE302 lab test moved to 9 am tomorrow.');
  assert.equal(r.status, 403);
  assert.match(r.data.message, /cannot message other students/);
  const contacts = await call('GET', '/messages/contacts', { token: t });
  assert.ok(!contacts.data.contacts.some((c) => c.role === 'student'));
});

test('a student can send a teacher 3 messages without a reply, then waits', async () => {
  const t = await login('2023-2-60-110', 'student123');
  const teacher = 'farhana.akter@ewubd.edu';
  const tid = user(teacher).id;
  // Start clean: the teacher writes first.
  const f = await login(teacher, 'faculty123');
  assert.equal((await send(f, '2023-2-60-110', 'Mim, please see me about the lab report.')).status, 201);
  for (let i = 1; i <= 3; i += 1) assert.equal((await send(t, teacher, `Ma'am, question number ${i} about the lab report.`)).status, 201);
  const thread = await call('GET', `/messages/${tid}`, { token: t });
  assert.equal(thread.data.canSend, false);
  assert.match(thread.data.reason, /3 messages without a reply/);
  assert.equal((await send(t, teacher, 'One more question.')).status, 429);
  // The teacher answers: the student can write again.
  assert.equal((await send(f, '2023-2-60-110', 'Come at 11.')).status, 201);
  assert.equal((await send(t, teacher, 'Thank you, ma\'am.')).status, 201);
  const again = await call('GET', `/messages/${tid}`, { token: t });
  assert.match(again.data.note, /2 more messages/);
});

test('a teacher can put a student on hold with a reason; the holds office gets it and can lift it', async () => {
  const teacher = 'farhana.akter@ewubd.edu';
  const f = await login(teacher, 'faculty123');
  const sid = user('2023-2-60-110').id;
  // Office for holds: Student Welfare.
  const a = await login('admin@ewubd.edu', 'admin123');
  assert.equal((await call('PATCH', '/admin/settings', { token: a, body: { duties: { holds: 'Student Welfare' } } })).status, 200);
  assert.equal((await call('POST', `/messages/${sid}/hold`, { token: f, body: { reason: 'short' } })).status, 400, 'reason too short');
  const r = await call('POST', `/messages/${sid}/hold`, { token: f, body: { reason: 'Sends the same question many times a day after being answered.' } });
  assert.equal(r.status, 200, r.data.message);
  assert.match(r.data.message, /Student Welfare/);
  const welfare = store.db.users.filter((u) => u.institutionId === ewu.id && u.role === 'staff' && u.office === 'Student Welfare');
  assert.ok(welfare.length);
  assert.ok(store.db.notifications.some((x) => x.to === welfare[0].id && /many times a day/.test(x.text)), 'the office got the reason');
  const t = await login('2023-2-60-110', 'student123');
  const thread = await call('GET', `/messages/${user(teacher).id}`, { token: t });
  assert.equal(thread.data.canSend, false);
  assert.match(thread.data.reason, /on hold/);
  assert.ok(!/many times a day/.test(thread.data.reason), 'the student is pointed to the office');
  // Another teacher cannot see the holds list; the office can, and lifts it with a note.
  assert.equal((await call('GET', '/messages/holds/all', { token: await login('mahfuz.rahman@ewubd.edu', 'faculty123') })).status, 403);
  const w = (await call('POST', '/auth/login', { body: { institutionId: ewu.id, identifier: welfare[0].email, password: 'staff123' } })).data.token;
  const holds = await call('GET', '/messages/holds/all', { token: w });
  assert.ok(holds.data.holds.some((h) => h.studentId === sid));
  assert.equal((await call('POST', '/messages/holds/lift', { token: w, body: { studentId: sid, teacherId: user(teacher).id, note: 'Talked with the student.' } })).status, 200);
  assert.equal((await call('GET', `/messages/${user(teacher).id}`, { token: t })).data.reason.includes('on hold'), false);
  // The teacher can hold and lift by themselves too.
  assert.equal((await call('POST', `/messages/${sid}/hold`, { token: f, body: { reason: 'Again sending too many messages late at night.' } })).status, 200);
  assert.equal((await call('DELETE', `/messages/${sid}/hold`, { token: f })).status, 200);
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
