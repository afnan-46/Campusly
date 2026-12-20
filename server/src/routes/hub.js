// CourseHub (universities) and ClassHub (schools and colleges): one space per course or subject.
// Items: post (announcement / notice), content (module / class note), task (assignment / homework),
// quiz (online quiz / class test with multiple-choice questions, marked automatically) and thread (discussion).
// Teachers of the course post; its students read, submit and take quizzes. Grades come from tasks and quizzes.
const express = require('express');
const store = require('../store');
const { requireAuth } = require('../middleware/auth');
const { HttpError } = require('../utils/http');
const { notify } = require('../utils/notify');

const router = express.Router();
router.use(requireAuth);
const KINDS = ['post', 'content', 'task', 'quiz', 'thread'];
const clean = (v, max = 200) => String(v == null ? '' : v).trim().slice(0, max);
const oneLine = (v, max = 120) => clean(v, max).replace(/\s+/g, ' ');
const isK12 = (inst) => inst && inst.type !== 'university';
const linkOk = (v) => !v || /^https:\/\/[^\s]{4,400}$/i.test(v);

const coursesOf = (inst) => store.db.courses.filter((c) => c.institutionId === inst.id);
// What this person can open: their courses (students), the courses they teach (teachers), everything (admin).
function myCourses(req) {
  const all = coursesOf(req.inst);
  const u = req.user;
  let codes;
  if (u.role === 'student') codes = new Set(u.courses || []);
  else if (u.role === 'faculty') codes = new Set(all.filter((c) => c.facultyId === u.id).map((c) => c.code));
  else if (u.role === 'admin') codes = new Set(all.map((c) => c.code));
  else codes = new Set();
  const seen = new Map();
  all.filter((c) => codes.has(c.code)).forEach((c) => { if (!seen.has(c.code)) seen.set(c.code, c); });
  return [...seen.values()];
}
function access(req, code) {
  const c = myCourses(req).find((x) => x.code === code);
  if (!c) throw new HttpError(404, 'You are not in this course.');
  const teacher = req.user.role === 'admin' || coursesOf(req.inst).some((x) => x.code === code && x.facultyId === req.user.id);
  return { course: c, teacher };
}
const itemsOf = (inst, code, kind) => store.db.hub.filter((h) => h.institutionId === inst.id && h.course === code && (!kind || h.kind === kind));
const studentsOf = (inst, code) => store.db.users.filter((u) => u.institutionId === inst.id && u.role === 'student' && (u.status || 'active') === 'active' && (u.courses || []).includes(code));
const nameOf = (id) => { const u = store.userById(id); return u ? u.name : 'Someone'; };

function quizScore(q, answers) {
  return q.questions.reduce((n, qq, i) => n + (Number(answers[i]) === qq.answer ? qq.points : 0), 0);
}
// What one viewer sees of an item.
function itemOut(h, me, teacher) {
  const base = { id: h.id, kind: h.kind, title: h.title, body: h.body || '', link: h.link || '', due: h.due || null, points: h.points || null,
    pinned: !!h.pinned, author: nameOf(h.authorId), createdAt: h.createdAt, unit: h.unit || '' };
  if (h.kind === 'task') {
    const subs = h.submissions || [];
    if (teacher) return { ...base, submitted: subs.length, marked: subs.filter((s) => s.score != null).length };
    const mine = subs.find((s) => s.studentId === me.id);
    return { ...base, mine: mine || null };
  }
  if (h.kind === 'quiz') {
    const total = h.questions.reduce((n, q) => n + q.points, 0);
    const out = { ...base, total, minutes: h.minutes || null, count: h.questions.length, opensAt: h.opensAt || null, closesAt: h.closesAt || null };
    if (teacher) return { ...out, attempts: (h.attempts || []).length, questions: h.questions };
    const mine = (h.attempts || []).find((a) => a.studentId === me.id);
    // Questions without answers until the student has finished; then with answers.
    return { ...out, mine: mine ? { score: mine.score, at: mine.at, answers: mine.answers } : null,
      questions: h.questions.map((q) => ({ text: q.text, options: q.options, points: q.points, ...(mine ? { answer: q.answer } : {}) })) };
  }
  if (h.kind === 'thread') return { ...base, replies: (h.replies || []).map((r) => ({ id: r.id, body: r.body, author: nameOf(r.userId), mine: r.userId === me.id, at: r.at })) };
  return base;
}

// GET /api/hub  My courses (university) or subjects (school), with what is new and what is due.
router.get('/', (req, res) => {
  const now = new Date();
  const list = myCourses(req).map((c) => {
    const items = itemsOf(req.inst, c.code);
    const due = items.filter((h) => h.kind === 'task' && h.due && new Date(h.due) > now && (req.user.role !== 'student' || !(h.submissions || []).some((s) => s.studentId === req.user.id)));
    const f = store.userById(c.facultyId);
    return { code: c.code, title: c.title, teacher: f ? f.name : '', meetings: c.meetings || [], room: c.room || '', students: studentsOf(req.inst, c.code).length,
      attendance: req.user.role === 'student' ? attendanceRow(req, c.code, req.user).percent : null,
      takenToday: req.user.role !== 'student' && store.db.attendance.some((a) => a.institutionId === req.inst.id && a.course === c.code && a.date === today()),
      toMark: req.user.role !== 'student' ? items.filter((h) => h.kind === 'task').reduce((n, h) => n + (h.submissions || []).filter((x) => x.score == null && x.at).length, 0) : 0, posts: items.filter((h) => h.kind === 'post').length,
      latest: items.filter((h) => h.kind === 'post').sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0]?.title || '',
      due: due.length, nextDue: due.sort((a, b) => a.due.localeCompare(b.due))[0] || null };
  });
  res.json({ k12: isK12(req.inst), courses: list.map((c) => ({ ...c, nextDue: c.nextDue ? { title: c.nextDue.title, due: c.nextDue.due } : null })) });
});

// ---- Class attendance (universities: per course; schools use /api/k12) ----
// One sheet per course: a column per class day, P or A for each student, and each student's percentage.
const today = () => new Date(Date.now() + 6 * 3600e3).toISOString().slice(0, 10);
const daysOf = (req, code) => store.db.attendance.filter((a) => a.institutionId === req.inst.id && a.course === code).sort((a, b) => a.date.localeCompare(b.date));
function attendanceRow(req, code, s) {
  const days = daysOf(req, code).filter((d) => d.marks[s.id]);
  const present = days.filter((d) => d.marks[s.id] === 'P').length;
  return { percent: days.length ? Math.round((present / days.length) * 100) : null, present, absent: days.length - present, classes: days.length };
}
function sheet(req, code, teacher) {
  const days = daysOf(req, code);
  const list = teacher ? studentsOf(req.inst, code).sort((a, b) => String(a.sid).localeCompare(String(b.sid))) : [req.user];
  return {
    today: today(), dates: days.map((d) => d.date),
    students: list.map((u) => ({ id: u.id, name: u.name, sid: u.sid, marks: days.map((d) => d.marks[u.id] || null), ...attendanceRow(req, code, u) })),
  };
}
router.get('/:code/attendance', (req, res) => {
  const { course, teacher } = access(req, req.params.code);
  res.json({ teacher, ...sheet(req, course.code, teacher) });
});
// PUT /api/hub/:code/attendance  { date, marks: { studentId: 'P'|'A' } }  Teacher; not for future days.
router.put('/:code/attendance', (req, res) => {
  const { course, teacher } = access(req, req.params.code);
  if (!teacher) throw new HttpError(403, 'Only the teacher takes attendance.');
  const b = req.body || {};
  const date = /^\d{4}-\d{2}-\d{2}$/.test(b.date || '') ? b.date : today();
  if (date > today()) throw new HttpError(400, 'You cannot take attendance for a future day.');
  const marks = {};
  studentsOf(req.inst, course.code).forEach((s) => { marks[s.id] = (b.marks || {})[s.id] === 'A' ? 'A' : 'P'; });
  let d = store.db.attendance.find((a) => a.institutionId === req.inst.id && a.course === course.code && a.date === date);
  if (!d) { d = { id: store.newId(), institutionId: req.inst.id, course: course.code, date }; store.db.attendance.push(d); }
  Object.assign(d, { marks, by: req.user.id, at: store.now() });
  store.save();
  res.json({ ok: true, absent: Object.values(marks).filter((m) => m === 'A').length, ...sheet(req, course.code, true) });
});
// GET /api/hub/:code/attendance.csv  The whole sheet for Excel.
router.get('/:code/attendance.csv', (req, res) => {
  const { course, teacher } = access(req, req.params.code);
  if (!teacher) throw new HttpError(403, 'Only the teacher can download the sheet.');
  const sh = sheet(req, course.code, true);
  const q = (v) => `"${String(v == null ? '' : v).replace(/"/g, '""')}"`;
  const lines = [['ID', 'Name', ...sh.dates, 'Present', 'Absent', 'Percent'].map(q).join(',')];
  sh.students.forEach((s) => lines.push([s.sid, s.name, ...s.marks.map((m) => m || ''), s.present, s.absent, s.percent == null ? '' : `${s.percent}%`].map(q).join(',')));
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${course.code}-attendance.csv"`);
  res.send(`\uFEFF${lines.join('\r\n')}`);
});

// GET /api/hub/:code  Everything in one course.
router.get('/:code', (req, res) => {
  const { course, teacher } = access(req, req.params.code);
  const items = itemsOf(req.inst, course.code).sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || b.createdAt.localeCompare(a.createdAt));
  const f = store.userById(course.facultyId);
  const students = studentsOf(req.inst, course.code);
  res.json({
    k12: isK12(req.inst), teacher, course: { code: course.code, title: course.title, teacher: f ? f.name : '' },
    items: items.map((h) => itemOut(h, req.user, teacher)),
    classlist: { teachers: coursesOf(req.inst).filter((c) => c.code === course.code).map((c) => nameOf(c.facultyId)).filter((v, i, a) => a.indexOf(v) === i), students: students.map((u) => ({ id: u.id, name: u.name, sid: u.sid })) },
  });
});

function readItem(b, kind, errs, k12) {
  const it = { title: oneLine(b.title), body: clean(b.body, 5000), link: clean(b.link, 400), unit: oneLine(b.unit, 60), pinned: !!b.pinned };
  if (it.title.length < 2) errs.title = 'Add a title.';
  if (!linkOk(it.link)) errs.link = 'Links must start with https://';
  if (kind === 'task') {
    it.due = b.due ? new Date(b.due).toISOString() : null;
    it.points = b.points === '' || b.points == null ? null : Number(b.points);
    if (b.due && Number.isNaN(new Date(b.due).getTime())) errs.due = 'Enter a valid due date.';
    if (it.points != null && !(it.points > 0 && it.points <= 1000)) errs.points = 'Enter the marks (for example 10).';
    if (!k12 && !it.due) errs.due = 'Set a due date.';
  }
  if (kind === 'quiz') {
    it.minutes = b.minutes ? Number(b.minutes) : null;
    it.opensAt = b.opensAt ? new Date(b.opensAt).toISOString() : null;
    it.closesAt = b.closesAt ? new Date(b.closesAt).toISOString() : null;
    it.questions = (Array.isArray(b.questions) ? b.questions : []).slice(0, 50).map((q) => ({
      text: clean(q.text, 500), options: (Array.isArray(q.options) ? q.options : []).map((o) => oneLine(o, 200)).filter(Boolean).slice(0, 6),
      answer: Number(q.answer), points: Number(q.points) || 1,
    }));
    if (!it.questions.length) errs.questions = 'Add at least one question.';
    const bad = it.questions.findIndex((q) => q.text.length < 2 || q.options.length < 2 || !(q.answer >= 0 && q.answer < q.options.length));
    if (bad >= 0) errs.questions = `Question ${bad + 1} needs text, at least two options and the right answer.`;
    if (it.minutes != null && !(it.minutes >= 1 && it.minutes <= 300)) errs.minutes = 'Enter minutes between 1 and 300.';
  }
  return it;
}

// POST /api/hub/:code/items  { kind, ... }  Teachers add anything; students may start a discussion (universities).
router.post('/:code/items', (req, res) => {
  const { course, teacher } = access(req, req.params.code);
  const b = req.body || {};
  const kind = KINDS.includes(b.kind) ? b.kind : null;
  if (!kind) throw new HttpError(400, 'Choose what to add.');
  if (!teacher && !(kind === 'thread' && !isK12(req.inst))) throw new HttpError(403, 'Only the teacher can add this.');
  const errs = {};
  const it = readItem(b, kind, errs, isK12(req.inst));
  if (Object.keys(errs).length) throw new HttpError(400, Object.values(errs)[0], errs);
  const h = { id: store.newId(), institutionId: req.inst.id, course: course.code, kind, ...it, authorId: req.user.id, createdAt: store.now(),
    ...(kind === 'task' ? { submissions: [] } : {}), ...(kind === 'quiz' ? { attempts: [] } : {}), ...(kind === 'thread' ? { replies: [] } : {}) };
  if (!teacher) h.pinned = false;
  store.db.hub.push(h);
  if (teacher && kind !== 'thread') {
    const word = { post: isK12(req.inst) ? 'Notice' : 'Announcement', content: isK12(req.inst) ? 'Class note' : 'New content', task: isK12(req.inst) ? 'Homework' : 'Assignment', quiz: isK12(req.inst) ? 'Class test' : 'Quiz' }[kind];
    studentsOf(req.inst, course.code).forEach((s) => notify(s.id, `${course.code} ${word}: ${h.title}`, `/hub/${encodeURIComponent(course.code)}`));
  }
  store.save();
  res.status(201).json({ item: itemOut(h, req.user, teacher) });
});

const itemOr404 = (req, code, id) => {
  const h = itemsOf(req.inst, code).find((x) => x.id === id);
  if (!h) throw new HttpError(404, 'Not found.');
  return h;
};

// PATCH /api/hub/:code/items/:id  Teacher edits.  DELETE removes.
router.patch('/:code/items/:id', (req, res) => {
  const { teacher } = access(req, req.params.code);
  const h = itemOr404(req, req.params.code, req.params.id);
  if (!teacher && h.authorId !== req.user.id) throw new HttpError(403, 'Only the teacher can change this.');
  const errs = {};
  const it = readItem({ ...h, ...req.body }, h.kind, errs, isK12(req.inst));
  if (Object.keys(errs).length) throw new HttpError(400, Object.values(errs)[0], errs);
  if (h.kind === 'quiz' && (h.attempts || []).length && JSON.stringify(it.questions) !== JSON.stringify(h.questions)) throw new HttpError(400, 'Students have already taken this quiz, so its questions cannot change.');
  Object.assign(h, it);
  store.save();
  res.json({ item: itemOut(h, req.user, teacher) });
});
router.delete('/:code/items/:id', (req, res) => {
  const { teacher } = access(req, req.params.code);
  const h = itemOr404(req, req.params.code, req.params.id);
  if (!teacher && h.authorId !== req.user.id) throw new HttpError(403, 'Only the teacher can remove this.');
  store.db.hub = store.db.hub.filter((x) => x !== h);
  store.save();
  res.json({ ok: true });
});

// POST /api/hub/:code/items/:id/submit  { text, link }  A student hands in an assignment / homework (again until marked).
router.post('/:code/items/:id/submit', (req, res) => {
  const { teacher } = access(req, req.params.code);
  if (teacher || req.user.role !== 'student') throw new HttpError(403, 'Only students hand in work.');
  const h = itemOr404(req, req.params.code, req.params.id);
  if (h.kind !== 'task') throw new HttpError(400, 'This is not an assignment.');
  const text = clean((req.body || {}).text, 5000);
  const link = clean((req.body || {}).link, 400);
  if (!text && !link) throw new HttpError(400, 'Write your answer or add a link to your file.');
  if (!linkOk(link)) throw new HttpError(400, 'Links must start with https://', { link: 'Links must start with https://' });
  const subs = h.submissions || (h.submissions = []);
  const mine = subs.find((s) => s.studentId === req.user.id);
  if (mine && mine.score != null) throw new HttpError(400, 'Your teacher has already marked this.');
  const late = !!(h.due && new Date() > new Date(h.due));
  if (mine) Object.assign(mine, { text, link, at: store.now(), late });
  else subs.push({ studentId: req.user.id, text, link, at: store.now(), late, score: null, feedback: '' });
  store.save();
  res.json({ item: itemOut(h, req.user, false) });
});

// GET /api/hub/:code/items/:id/submissions  Teacher: everyone's work, including who has not handed in.
router.get('/:code/items/:id/submissions', (req, res) => {
  const { course, teacher } = access(req, req.params.code);
  if (!teacher) throw new HttpError(403, 'Only the teacher can see this.');
  const h = itemOr404(req, req.params.code, req.params.id);
  const subs = h.submissions || h.attempts || [];
  res.json({
    item: itemOut(h, req.user, true),
    rows: studentsOf(req.inst, course.code).map((u) => {
      const s = subs.find((x) => x.studentId === u.id);
      return { student: { id: u.id, name: u.name, sid: u.sid }, ...(s ? { text: s.text, link: s.link, at: s.at, late: s.late, score: s.score, feedback: s.feedback || '' } : { missing: true }) };
    }),
  });
});

// POST /api/hub/:code/items/:id/mark  { studentId, score, feedback }  Teacher marks a task (also works for an absent student: 0).
router.post('/:code/items/:id/mark', (req, res) => {
  const { course, teacher } = access(req, req.params.code);
  if (!teacher) throw new HttpError(403, 'Only the teacher can mark.');
  const h = itemOr404(req, req.params.code, req.params.id);
  if (h.kind !== 'task') throw new HttpError(400, 'Quizzes are marked automatically.');
  const b = req.body || {};
  const st = studentsOf(req.inst, course.code).find((u) => u.id === b.studentId);
  if (!st) throw new HttpError(404, 'Student not found.');
  const score = Number(b.score);
  if (!(score >= 0 && (!h.points || score <= h.points))) throw new HttpError(400, `Enter marks from 0 to ${h.points || 'the maximum'}.`, { score: 'Out of range.' });
  const subs = h.submissions || (h.submissions = []);
  let s = subs.find((x) => x.studentId === st.id);
  if (!s) { s = { studentId: st.id, text: '', link: '', at: null, late: false }; subs.push(s); }
  Object.assign(s, { score, feedback: clean(b.feedback, 1000), markedAt: store.now() });
  notify(st.id, `${course.code}: "${h.title}" was marked, ${score}${h.points ? `/${h.points}` : ''}.`, `/hub/${encodeURIComponent(course.code)}`);
  store.save();
  res.json({ ok: true });
});

// POST /api/hub/:code/items/:id/attempt  { answers: [optionIndex...] }  A student takes a quiz once; it is marked at once.
router.post('/:code/items/:id/attempt', (req, res) => {
  const { teacher } = access(req, req.params.code);
  if (teacher || req.user.role !== 'student') throw new HttpError(403, 'Only students take quizzes.');
  const h = itemOr404(req, req.params.code, req.params.id);
  if (h.kind !== 'quiz') throw new HttpError(400, 'This is not a quiz.');
  const now = new Date();
  if (h.opensAt && now < new Date(h.opensAt)) throw new HttpError(400, 'This quiz has not opened yet.');
  if (h.closesAt && now > new Date(h.closesAt)) throw new HttpError(400, 'This quiz has closed.');
  const at = h.attempts || (h.attempts = []);
  if (at.some((a) => a.studentId === req.user.id)) throw new HttpError(400, 'You have already taken this quiz.');
  const answers = (Array.isArray((req.body || {}).answers) ? req.body.answers : []).slice(0, h.questions.length).map((x) => (x === null || x === '' ? null : Number(x)));
  const score = quizScore(h, answers);
  at.push({ studentId: req.user.id, answers, score, at: store.now() });
  store.save();
  res.json({ item: itemOut(h, req.user, false) });
});

// POST /api/hub/:code/items/:id/replies  { body }  Discussion reply.
router.post('/:code/items/:id/replies', (req, res) => {
  access(req, req.params.code);
  const h = itemOr404(req, req.params.code, req.params.id);
  if (h.kind !== 'thread') throw new HttpError(400, 'Replies go in discussions.');
  const body = clean((req.body || {}).body, 3000);
  if (body.length < 2) throw new HttpError(400, 'Write your reply.');
  (h.replies || (h.replies = [])).push({ id: store.newId(), userId: req.user.id, body, at: store.now() });
  if (h.authorId !== req.user.id) notify(h.authorId, `New reply in "${h.title}" (${h.course}).`, `/hub/${encodeURIComponent(h.course)}`);
  store.save();
  res.json({ item: itemOut(h, req.user, false) });
});

// GET /api/hub/:code/grades  Students: their own marks. Teachers: the whole gradebook.
router.get('/:code/grades', (req, res) => {
  const { course, teacher } = access(req, req.params.code);
  const graded = itemsOf(req.inst, course.code).filter((h) => h.kind === 'task' || h.kind === 'quiz').sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const cols = graded.map((h) => ({ id: h.id, title: h.title, kind: h.kind, max: h.kind === 'quiz' ? h.questions.reduce((n, q) => n + q.points, 0) : h.points }));
  const cell = (h, uid) => { const s = (h.kind === 'quiz' ? h.attempts : h.submissions || []).find((x) => x.studentId === uid); return s && s.score != null ? s.score : null; };
  const rowFor = (u) => {
    const scores = graded.map((h) => cell(h, u.id));
    const got = scores.reduce((n, v, i) => n + (v != null && cols[i].max ? v : 0), 0);
    const max = scores.reduce((n, v, i) => n + (v != null && cols[i].max ? cols[i].max : 0), 0);
    return { student: { id: u.id, name: u.name, sid: u.sid }, scores, percent: max ? Math.round((got / max) * 100) : null };
  };
  if (teacher) return res.json({ cols, rows: studentsOf(req.inst, course.code).map(rowFor) });
  res.json({ cols, rows: [rowFor(req.user)] });
});

module.exports = router;
module.exports._test = { myCourses };
