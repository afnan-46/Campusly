// Run with: npm test --prefix server   (MongoDB must be running)
// Results: exams for schools (draft, teacher entry, publish class-wise), course grades for universities
// (GPA, CGPA, credits, degree checklist, import), switching the section off; plus notices, waitlist,
// reminders, report rating and closing, and booking limits.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const DB_NAME = `campusly_test_${process.pid}_${Date.now()}_results`;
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

test('a school: the results office names an exam, teachers enter marks, the office publishes the class', async () => {
  const head = await login(shs, 'headoffice@sunrise.edu.bd', 'staff123');
  const math = await login(shs, 'rokeya@sunrise.edu.bd', 'faculty123');
  const ayan = await login(shs, '8A-07', 'student123');
  const setup = await call('GET', '/results/setup', { token: head });
  assert.equal(setup.data.mode, 'exams');
  assert.equal(setup.data.canPublish, true);
  assert.equal((await call('POST', '/results/exams', { token: math, body: { name: 'Annual', group: 'Class 8', subjects: ['MATH-8'] } })).status, 403, 'teachers cannot create exams');
  const ex = await call('POST', '/results/exams', { token: head, body: { name: '1st Term', group: 'Class 8', total: 100, passMark: 33, subjects: ['MATH-8', 'SCI-8'] } });
  assert.equal(ex.status, 201, ex.data.message);
  const id = ex.data.exam.id;
  // The maths teacher sees the exam and only their own sheet.
  const mine = await call('GET', '/results/exams', { token: math });
  assert.ok(mine.data.exams.some((e) => e.id === id));
  assert.equal((await call('GET', `/results/exams/${id}/sheet/SCI-8`, { token: math })).status, 404);
  const preview = await call('PUT', `/results/exams/${id}/sheet/MATH-8`, { token: math, body: { mode: 'preview', rows: [{ sid: '8A-07', marks: 72 }, { sid: '8A-15', marks: 140 }, { sid: '9Z-99', marks: 50 }] } });
  assert.equal(preview.data.valid, 1);
  assert.equal(preview.data.invalid, 2);
  const save = await call('PUT', `/results/exams/${id}/sheet/MATH-8`, { token: math, body: { rows: [{ sid: '8A-07', marks: 72 }, { sid: '8A-15', marks: 'AB' }], submit: true } });
  assert.equal(save.data.saved, 2);
  // Students see nothing before publishing.
  const before = await call('GET', '/results/me', { token: ayan });
  assert.ok(!before.data.exams.some((e) => e.name === '1st Term'));
  const sci = await login(shs, store.db.users.find((u) => u.institutionId === shs.id && u.role === 'faculty' && store.db.courses.some((c) => c.code === 'SCI-8' && c.facultyId === u.id)).email, 'faculty123');
  await call('PUT', `/results/exams/${id}/sheet/SCI-8`, { token: sci, body: { rows: [{ sid: '8A-07', marks: 81 }, { sid: '8A-15', marks: 90 }], submit: true } });
  assert.equal((await call('POST', `/results/exams/${id}/publish`, { token: math })).status, 403);
  assert.equal((await call('POST', `/results/exams/${id}/publish`, { token: head })).status, 200);
  const res = await call('GET', '/results/me', { token: ayan });
  const term = res.data.exams.find((e) => e.name === '1st Term');
  assert.deepEqual(term.subjects.map((s) => [s.code, s.grade]), [['MATH-8', 'A'], ['SCI-8', 'A+']]);
  assert.equal(term.gpa, 4.5);
  // An absent student fails that subject, so the GPA is 0.
  const nabila = await login(shs, '8A-15', 'student123');
  const nt = (await call('GET', '/results/me', { token: nabila })).data.exams.find((e) => e.name === '1st Term');
  assert.equal(nt.passed, false);
  assert.equal(nt.gpa, 0);
  // Changing published marks needs a reason, and is logged.
  assert.equal((await call('PUT', `/results/exams/${id}/sheet/MATH-8`, { token: math, body: { rows: [{ sid: '8A-15', marks: 55 }] } })).status, 400);
  assert.equal((await call('PUT', `/results/exams/${id}/sheet/MATH-8`, { token: math, body: { rows: [{ sid: '8A-15', marks: 55 }], reason: 'She sat the exam late with permission.' } })).status, 200);
  assert.ok(store.db.audit.some((a) => a.action === 'Changed published marks'));
});

test('a university: grades, GPA, CGPA (retakes count once), credits and the degree checklist', async () => {
  const exam = await login(ewu, 'exam@ewubd.edu', 'staff123');
  const farhana = await login(ewu, 'farhana.akter@ewubd.edu', 'faculty123');
  const sheets = await call('GET', '/results/sheets', { token: farhana });
  assert.ok(sheets.data.sheets.every((s) => s.mine));
  const s = await call('PUT', `/results/sheets/${encodeURIComponent('Fall 2026')}/CSE302`, { token: farhana, body: { rows: [{ sid: '2023-1-60-145', grade: 'A+' }, { sid: '2023-2-60-110', grade: '72' }, { sid: '2022-1-60-087', grade: 'Z' }] } });
  assert.equal(s.data.saved, 2);
  assert.equal((await call('POST', `/results/sheets/${encodeURIComponent('Fall 2026')}/CSE302/publish`, { token: farhana })).status, 403);
  assert.equal((await call('POST', `/results/sheets/${encodeURIComponent('Fall 2026')}/CSE302/publish`, { token: exam })).status, 200);
  const nusrat = await login(ewu, '2023-1-60-145', 'student123');
  const t = (await call('GET', '/results/me', { token: nusrat })).data;
  assert.equal(t.mode, 'university');
  assert.equal(t.semesters[0].semester, 'Fall 2026');
  assert.equal(t.semesters[0].courses[0].grade, 'A+');
  assert.ok(t.cgpa > 3 && t.cgpa <= 4);
  assert.equal(t.creditsDone, 12 * 3);
  assert.equal(t.degree.totalCredits, 140);
  assert.deepEqual(t.degree.required.find((r) => r.code === 'CSE302'), { code: 'CSE302', done: true });
  // Arif failed CSE302 and retook it: only the retake counts.
  const arif = await login(ewu, '2022-3-60-021', 'student123');
  const a = (await call('GET', '/results/me', { token: arif })).data;
  assert.equal(a.creditsDone, 12);
  assert.equal(a.degree.required.find((r) => r.code === 'CSE302').done, true);
});

test('the exam controller imports grades from the university system after matching columns', async () => {
  const exam = await login(ewu, 'exam@ewubd.edu', 'staff123');
  const rows = [
    { sid: '2023-2-60-110', course: 'CSE207', semester: 'Fall 2025', grade: 'B', credits: 3, title: 'Data Structures' },
    { sid: '2023-2-60-110', course: 'CSE209', semester: 'Fall 2025', grade: 'X', credits: 3 },
    { sid: 'nobody', course: 'CSE207', semester: 'Fall 2025', grade: 'A', credits: 3 },
  ];
  const p = await call('POST', '/results/import', { token: exam, body: { rows, mode: 'preview' } });
  assert.equal(p.data.valid, 1);
  assert.equal(p.data.invalid, 2);
  const r = await call('POST', '/results/import', { token: exam, body: { rows, publish: true } });
  assert.equal(r.data.saved, 1);
  assert.equal(r.data.published, 1);
  const farhana = await login(ewu, 'farhana.akter@ewubd.edu', 'faculty123');
  assert.equal((await call('POST', '/results/import', { token: farhana, body: { rows } })).status, 403);
});

test('the admin can switch Results off; nothing is deleted', async () => {
  const admin = await login(shs, 'admin@sunrise.edu.bd', 'admin123');
  assert.equal((await call('PATCH', '/admin/settings', { token: admin, body: { features: { results: false } } })).status, 200);
  const ayan = await login(shs, '8A-07', 'student123');
  assert.equal((await call('GET', '/results/me', { token: ayan })).status, 403);
  const me = await call('GET', '/auth/me', { token: ayan });
  assert.equal(me.data.user.institution.features.results, false);
  await call('PATCH', '/admin/settings', { token: admin, body: { features: { results: true } } });
  assert.ok((await call('GET', '/results/me', { token: ayan })).data.exams.length >= 3);
});

test('notices: staff post to all or a class, teachers to their course, students only read what is theirs', async () => {
  const admin = await login(ewu, 'admin@ewubd.edu', 'admin123');
  const teacher = await login(ewu, 'mahfuz.rahman@ewubd.edu', 'faculty123');
  const mim = await login(ewu, '2023-2-60-110', 'student123');
  assert.equal((await call('POST', '/notices', { token: teacher, body: { title: 'Everyone', body: 'This goes to the whole university.', audience: { kind: 'all' } } })).status, 400);
  assert.equal((await call('POST', '/notices', { token: teacher, body: { title: 'CSE405 quiz', body: 'Quiz 3 is on Sunday in class.', audience: { kind: 'course', code: 'CSE405' } } })).status, 400, 'not their course');
  const ok = await call('POST', '/notices', { token: admin, body: { title: 'Library hours', body: 'The library stays open until 10 pm this week.', audience: { kind: 'all' }, pinned: true } });
  assert.equal(ok.status, 201);
  assert.equal((await call('POST', '/notices', { token: mim, body: { title: 'Hi', body: 'Students cannot post here at all.', audience: { kind: 'all' } } })).status, 403);
  const list = (await call('GET', '/notices', { token: mim })).data;
  assert.equal(list.notices[0].title, 'Library hours');
  assert.ok(list.notices.some((n) => n.title.includes('CSE347')), 'Mim takes CSE347');
  const rafiq = await login(ewu, '2022-1-60-087', 'student123');
  assert.ok(!(await call('GET', '/notices', { token: rafiq })).data.notices.some((n) => n.title.includes('CSE347')), 'Rafiq does not take CSE347');
});

test('booking limits, the waitlist and the 10-minute reminder', async () => {
  const { runReminders } = require('../src/utils/reminders.js');
  const { workDays, slotsFor, isPast } = require('../src/utils/time.js');
  const nusrat = store.db.users.find((u) => u.sid === '2023-1-60-145');
  const mim = store.db.users.find((u) => u.sid === '2023-2-60-110');
  const teacher = store.db.users.find((u) => u.id === nusrat.advisorId);
  const mimAdv = store.db.users.find((u) => u.id === mim.advisorId);
  // Free slot of Mim's advisor.
  const day = workDays().find((d) => slotsFor(mimAdv.hours, d).filter((x) => !isPast(d, x)).length > 1 && !store.db.appointments.some((a) => a.facultyId === mimAdv.id && a.date === d));
  assert.ok(day, 'a free day');
  const time = slotsFor(mimAdv.hours, day).slice(-1)[0];
  // Someone else holds the slot.
  store.db.appointments.push({ id: store.newId(), institutionId: ewu.id, studentId: nusrat.id, facultyId: mimAdv.id, type: 'Advising', course: null, date: day, time, mode: 'In person', agenda: 'x', status: 'Confirmed', note: '', createdAt: store.now() });
  const t = await login(ewu, '2023-2-60-110', 'student123');
  const body = { facultyId: mimAdv.id, type: 'Advising', date: day, time, agenda: 'My course plan' };
  const full = await call('POST', '/appointments', { token: t, body });
  assert.equal(full.status, 409);
  assert.equal(full.data.fields.waitlist, 'yes');
  const w = await call('POST', '/appointments/waitlist', { token: t, body });
  assert.equal(w.status, 201, w.data.message);
  assert.equal(w.data.place, 1);
  // The booking is cancelled: Mim gets the slot.
  const ns = await login(ewu, '2023-1-60-145', 'student123');
  const held = store.db.appointments.find((a) => a.facultyId === mimAdv.id && a.date === day && a.time === time && a.studentId === nusrat.id);
  assert.equal((await call('PATCH', `/appointments/${held.id}/cancel`, { token: ns })).status, 200);
  const got = store.db.appointments.find((a) => a.studentId === mim.id && a.date === day && a.time === time && a.status === 'Pending');
  assert.ok(got && got.fromWaitlist);
  assert.equal(store.db.waitlist.length, 0);
  // Reminder 10 minutes before.
  got.status = 'Confirmed';
  const start = new Date(`${day}T${time}:00`).getTime();
  assert.equal(runReminders(start - 11 * 60e3), 0);
  assert.equal(runReminders(start - 9 * 60e3), 1);
  assert.equal(runReminders(start - 8 * 60e3), 0, 'only once');
  assert.ok(store.db.notifications.some((n) => n.to === mim.id && /Reminder/.test(n.text)));
  void teacher;
});

test('a reporter rates the fix; thumbs down reopens it. Staff can close a report that needs no fix', async () => {
  const r = store.db.reports.find((x) => x.institutionId === ewu.id && x.status === 'Resolved' && !x.outcome);
  const reporter = store.userById(r.reporterId);
  const tok = await login(ewu, reporter.sid || reporter.email, reporter.role === 'student' ? 'student123' : 'faculty123');
  assert.ok((await call('GET', `/reports/${r.code}`, { token: tok })).data.report.canRate);
  assert.equal((await call('POST', `/reports/${r.code}/rate`, { token: tok, body: { good: false } })).status, 400, 'say what is wrong');
  const bad = await call('POST', `/reports/${r.code}/rate`, { token: tok, body: { good: false, comment: 'Still broken on Monday.' } });
  assert.equal(bad.data.report.status, 'Acknowledged');
  const open = store.db.reports.find((x) => x.institutionId === ewu.id && x.status === 'Submitted');
  const admin = await login(ewu, 'admin@ewubd.edu', 'admin123');
  const c = await call('POST', `/reports/${open.code}/close`, { token: admin, body: { reason: 'duplicate', note: 'Same as CP-1041.' } });
  assert.equal(c.status, 200, c.data.message);
  assert.equal(c.data.report.closed.reason, 'Duplicate of another report');
  assert.equal(c.data.report.canRate, false);
});
