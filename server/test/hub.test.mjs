// Run with: npm test --prefix server   (MongoDB must be running)
// CourseHub (universities) and ClassHub (schools): posts, content, assignments, quizzes, discussions, grades.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const DB_NAME = `campusly_test_${process.pid}_${Date.now()}_hub`;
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



test('CourseHub: students see their course, hand in work, take a quiz once; the teacher marks and sees the gradebook', async () => {
  const nusrat = await login(ewu, '2023-1-60-145', 'student123');
  const mahfuz = await login(ewu, 'mahfuz.rahman@ewubd.edu', 'faculty123');
  const list = await call('GET', '/hub', { token: nusrat });
  assert.ok(list.data.courses.some((c) => c.code === 'CSE347'));
  assert.equal(list.data.k12, false);
  const hub = await call('GET', '/hub/CSE347', { token: nusrat });
  assert.equal(hub.data.teacher, false);
  const quiz = hub.data.items.find((i) => i.kind === 'quiz');
  assert.equal(quiz.questions[0].answer, undefined, 'answers are hidden before taking it');
  const take = await call('POST', `/hub/CSE347/items/${quiz.id}/attempt`, { token: nusrat, body: { answers: [1, 1, 1] } });
  assert.equal(take.data.item.mine.score, 5);
  assert.equal((await call('POST', `/hub/CSE347/items/${quiz.id}/attempt`, { token: nusrat, body: { answers: [0] } })).status, 400);
  // Students cannot post announcements, but can start a discussion.
  assert.equal((await call('POST', '/hub/CSE347/items', { token: nusrat, body: { kind: 'post', title: 'Hi' } })).status, 403);
  assert.equal((await call('POST', '/hub/CSE347/items', { token: nusrat, body: { kind: 'thread', title: 'Question about DFD levels' } })).status, 201);
  const a = await call('POST', '/hub/CSE347/items', { token: mahfuz, body: { kind: 'task', title: 'Assignment 3', due: new Date(Date.now() + 86400e3).toISOString(), points: 10 } });
  assert.equal(a.status, 201, a.data.message);
  const sub = await call('POST', `/hub/CSE347/items/${a.data.item.id}/submit`, { token: nusrat, body: { link: 'https://example.com/a3.pdf' } });
  assert.equal(sub.status, 200, sub.data.message);
  const nid = store.db.users.find((u) => u.sid === '2023-1-60-145').id;
  assert.equal((await call('POST', `/hub/CSE347/items/${a.data.item.id}/mark`, { token: mahfuz, body: { studentId: nid, score: 8, feedback: 'Good' } })).status, 200);
  const gb = await call('GET', '/hub/CSE347/grades', { token: mahfuz });
  assert.ok(gb.data.rows.length >= 2);
  const mine = await call('GET', '/hub/CSE347/grades', { token: nusrat });
  assert.equal(mine.data.rows.length, 1);
  assert.equal((await call('GET', '/hub/CSE302', { token: await login(ewu, '2022-3-60-021', 'student123') })).status, 404, 'not in that course');
});

test('ClassHub at a school: homework and notices; students cannot start discussions', async () => {
  const ayan = await login(shs, '8A-07', 'student123');
  const list = await call('GET', '/hub', { token: ayan });
  assert.equal(list.data.k12, true);
  assert.ok(list.data.courses.some((c) => c.code === 'MATH-8'));
  assert.equal((await call('POST', '/hub/MATH-8/items', { token: ayan, body: { kind: 'thread', title: 'Hello' } })).status, 403);
});

test('course attendance: the teacher marks today, students see their percentage, the sheet downloads', async () => {
  const mahfuz = await login(ewu, 'mahfuz.rahman@ewubd.edu', 'faculty123');
  const sh = await call('GET', '/hub/CSE347/attendance', { token: mahfuz });
  assert.equal(sh.data.teacher, true);
  assert.ok(sh.data.dates.length > 3, 'demo history');
  const nid = store.db.users.find((u) => u.sid === '2023-1-60-145').id;
  const put = await call('PUT', '/hub/CSE347/attendance', { token: mahfuz, body: { marks: { [nid]: 'A' } } });
  assert.equal(put.status, 200, put.data.message);
  assert.equal(put.data.absent, 1);
  const nusrat = await login(ewu, '2023-1-60-145', 'student123');
  const me = await call('GET', '/hub/CSE347/attendance', { token: nusrat });
  assert.equal(me.data.students.length, 1);
  assert.ok(me.data.students[0].percent < 100);
  assert.equal((await call('PUT', '/hub/CSE347/attendance', { token: nusrat, body: {} })).status, 403);
  const csv = await fetch(`${base}/hub/CSE347/attendance.csv`, { headers: { Authorization: `Bearer ${mahfuz}` } });
  assert.equal(csv.status, 200);
  assert.match(await csv.text(), /"ID","Name"/);
  const list = await call('GET', '/hub', { token: nusrat });
  assert.ok(list.data.courses.find((c) => c.code === 'CSE347').attendance != null);
});
