// Run with: npm test --prefix server   (MongoDB must be running)
// Course registration for universities: departments open at their own time, prerequisites, seats and
// waitlists, clashes, credit limits, holds, Schedule Builder options, saved builds, drop and swap, registrars.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const DB_NAME = `campusly_test_${process.pid}_${Date.now()}_registration`;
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


const sec = (code, s) => store.db.sections.find((x) => x.institutionId === ewu.id && x.code === code && x.sec === s);

test('a student plans timetables with no clash, saves a build and registers it', async () => {
  const nusrat = await login(ewu, '2023-1-60-145', 'student123');
  const me = await call('GET', '/registration/me', { token: nusrat });
  assert.equal(me.status, 200, me.data.message);
  assert.equal(me.data.term.name, 'Spring 2027');
  assert.equal(me.data.window.open, true, 'CSE is open');
  assert.equal(me.data.rule.max, 15);
  const courses = await call('GET', '/registration/courses?q=cse', { token: nusrat });
  const net = courses.data.courses.find((c) => c.code === 'CSE405');
  assert.deepEqual(net.missing, ['CSE325'], 'networks needs operating systems first');
  const gen = await call('POST', '/registration/generate', { token: nusrat, body: { codes: ['CSE345', 'CSE360', 'ENG102'] } });
  assert.equal(gen.status, 200, gen.data.message);
  assert.ok(gen.data.options.length >= 2);
  gen.data.options.forEach((o) => {
    const meets = o.sections.flatMap((s) => s.meetings);
    meets.forEach((m, i) => meets.slice(i + 1).forEach((n) => assert.ok(!(m.day === n.day && m.start < n.end && n.start < m.end), 'no clash')));
  });
  // A personal time removes sections that meet then.
  const busy = await call('POST', '/registration/generate', { token: nusrat, body: { codes: ['ENG102'], personal: [{ day: 'Thu', start: '11:00', end: '14:00' }] } });
  assert.ok(busy.data.options.every((o) => o.sections[0].sec === '1'));
  const pick = gen.data.options[0].sections.map((s) => s.id);
  const saved = await call('POST', '/registration/builds', { token: nusrat, body: { name: 'Build A', sectionIds: pick } });
  assert.equal(saved.status, 201);
  const reg = await call('POST', '/registration/enroll', { token: nusrat, body: { sectionIds: pick } });
  assert.equal(reg.status, 200, reg.data.message);
  assert.equal(reg.data.credits, 9);
  // A missing prerequisite and going over the credit limit are refused.
  const bad = await call('POST', '/registration/enroll', { token: nusrat, body: { sectionIds: [sec('CSE405', '1').id] } });
  assert.match(bad.data.message, /needs CSE325/);
  const over = await call('POST', '/registration/enroll', { token: nusrat, body: { sectionIds: [sec('CSE420', '1').id, sec('ECO101', '2').id] } });
  assert.equal(over.status, 400, JSON.stringify(over.data));
  assert.match((over.data.problems || [over.data.message]).join(' '), /at most 15|same time|credits/);
});

test('a full section has a waitlist; a dropped seat goes to the next student', async () => {
  const nusrat = await login(ewu, '2023-1-60-145', 'student123');
  const full = sec('CSE366', '1');
  assert.equal(full.enrolled.length, full.seats);
  const refuse = await call('POST', '/registration/enroll', { token: nusrat, body: { sectionIds: [full.id] } });
  assert.match(refuse.data.message, /full/);
  // Nusrat's CSE345/CSE360 may clash with section 1 (Mon/Wed 10:10): she joins anyway if free at that time.
  const wl = await call('POST', '/registration/enroll', { token: nusrat, body: { sectionIds: [full.id], waitlist: true } });
  if (wl.status === 200) {
    assert.ok(full.waitlist.length >= 1);
    const arif = await login(ewu, '2022-3-60-021', 'student123');
    await call('POST', '/registration/drop', { token: arif, body: { sectionId: full.id } });
    const nid = store.db.users.find((u) => u.sid === '2023-1-60-145').id;
    assert.ok(full.enrolled.includes(nid), 'the waitlisted student got the seat');
  } else {
    assert.match(wl.data.message, /same time|at most/);
  }
});

test('departments open at their own time and holds block registration', async () => {
  const eee = store.db.users.find((u) => u.institutionId === ewu.id && u.role === 'student' && u.dept !== 'CSE' && u.status !== 'blocked');
  if (eee) {
    const { signToken } = require('../src/middleware/auth.js');
    const t = signToken(eee);
    const me = await call('GET', '/registration/me', { token: t });
    if (me.data.term) assert.equal(me.data.window.open, false);
  }
  const held = store.db.users.find((u) => u.sid === '2024-3-60-019');
  const { signToken } = require('../src/middleware/auth.js');
  const r = await call('POST', '/registration/enroll', { token: signToken(held), body: { sectionIds: [sec('ECO101', '1').id] } });
  assert.match((r.data.problems || [r.data.message]).join(' '), /hold/, JSON.stringify(r.data));
});

test('registrars: central office sets terms and holds; a department registrar runs only their department', async () => {
  const reg = await login(ewu, 'registrar@ewubd.edu', 'staff123');
  const mahfuz = await login(ewu, 'mahfuz.rahman@ewubd.edu', 'faculty123');
  const me = await call('GET', '/auth/me', { token: mahfuz });
  assert.deepEqual(me.data.user.registrarDepts, ['CSE']);
  const ov = await call('GET', '/registration/admin/overview', { token: reg });
  assert.equal(ov.data.central, true);
  const term = ov.data.terms[0];
  // The CSE registrar adds a course and a section; not for another department.
  const c = await call('POST', '/registration/admin/catalog', { token: mahfuz, body: { code: 'CSE411', title: 'Software Engineering', credits: 3, dept: 'CSE', prereqs: 'CSE207' } });
  assert.equal(c.status, 201, c.data.message);
  const other = await call('POST', '/registration/admin/catalog', { token: mahfuz, body: { code: 'ECO299', title: 'Macroeconomics', credits: 3, dept: 'Economics' } });
  assert.equal(other.status, 403);
  const s = await call('POST', '/registration/admin/sections', { token: mahfuz, body: { termId: term.id, code: 'CSE411', seats: 30, room: 'Room 431', meetings: [{ day: 'Thu', start: '08:30', end: '11:30' }] } });
  assert.equal(s.status, 201, s.data.message);
  const w = await call('PATCH', `/registration/admin/terms/${term.id}/depts/CSE`, { token: mahfuz, body: { opensAt: new Date(Date.now() - 3600e3).toISOString(), min: 6, max: 18 } });
  assert.equal(w.status, 200, w.data.message);
  assert.equal((await call('PATCH', `/registration/admin/terms/${term.id}`, { token: mahfuz, body: { status: 'closed' } })).status, 403, 'only the central office changes the term');
  // Holds.
  const h = await call('POST', '/registration/admin/holds', { token: reg, body: { student: '2022-1-60-087', kind: 'fees', reason: 'Pay the Fall 2026 balance at Accounts.' } });
  assert.equal(h.status, 201, h.data.message);
  const list = await call('GET', '/registration/admin/holds', { token: reg });
  const hold = list.data.holds.find((x) => x.student.sid === '2022-1-60-087');
  assert.ok(hold);
  assert.equal((await call('POST', `/registration/admin/holds/${hold.student.id}/${hold.id}/lift`, { token: reg })).status, 200);
});

test('schools have no course registration', async () => {
  const ayan = await login(shs, '8A-07', 'student123');
  assert.equal((await call('GET', '/registration/me', { token: ayan })).status, 403);
});

test('the Account Center shows tasks and the degree audit, with a What-If for another program', async () => {
  const nusrat = await login(ewu, '2023-1-60-145', 'student123');
  const c = await call('GET', '/account/center', { token: nusrat });
  assert.equal(c.status, 200, c.data.message);
  assert.ok(c.data.audit.program.name.includes('Computer Science'));
  assert.ok(c.data.advisor);
  const a = await call('GET', '/account/audit', { token: nusrat });
  const core = a.data.blocks.find((b) => b.id === 'core');
  assert.equal(core.courses.find((x) => x.code === 'CSE207').status, 'done');
  assert.equal(core.courses.find((x) => x.code === 'CSE325').status, 'progress');
  assert.equal(a.data.blocks.find((b) => b.id === 'cap').status, 'needed');
  const w = await call('GET', '/account/audit?dept=EEE', { token: nusrat });
  assert.equal(w.data.whatIf, true);
  const reg = await login(ewu, 'registrar@ewubd.edu', 'staff123');
  const p = await call('PUT', '/account/programs/EEE', { token: reg, body: { name: 'B.Sc. in EEE', totalCredits: 148, minCgpa: 2.5, blocks: [{ name: 'EEE core', kind: 'all', courses: 'EEE101, EEE102' }] } });
  assert.equal(p.status, 200, p.data.message);
  const mahfuz = await login(ewu, 'mahfuz.rahman@ewubd.edu', 'faculty123');
  assert.equal((await call('PUT', '/account/programs/EEE', { token: mahfuz, body: {} })).status, 403);
});
