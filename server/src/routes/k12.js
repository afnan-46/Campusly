// Schools and colleges (K-12): class teachers, daily attendance with an SMS to guardians for absences,
// guardian (parent) accounts, leave applications, the class routine and the principal's overview.
// Universities have none of this: no parents there, and attendance is the teacher's own business in CourseHub.
const express = require('express');
const store = require('../store');
const { requireAuth } = require('../middleware/auth');
const { HttpError } = require('../utils/http');
const { notify } = require('../utils/notify');
const { setPhone } = require('../utils/sms');
const { welcomeEmail } = require('../utils/welcome');
const { audit } = require('../utils/audit');

const router = express.Router();
router.use(requireAuth, (req, res, next) => {
  if (!req.inst || req.inst.type === 'university') return next(new HttpError(403, 'This is for schools and colleges.'));
  next();
});
const clean = (v, max = 120) => String(v == null ? '' : v).trim().replace(/\s+/g, ' ').slice(0, max);
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i;
const today = () => new Date(Date.now() + 6 * 3600e3).toISOString().slice(0, 10); // Bangladesh date
const DAYS = ['Sat', 'Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

const inst = (req) => req.inst;
const users = (req, role) => store.db.users.filter((u) => u.institutionId === req.inst.id && (!role || u.role === role));
const studentsIn = (req, group) => users(req, 'student').filter((u) => u.dept === group && (u.status || 'active') === 'active').sort((a, b) => String(a.sid).localeCompare(String(b.sid), undefined, { numeric: true }));
const classTeacher = (req, group) => ((inst(req).classTeachers || {})[group]) || null;
const guardiansOf = (req, studentId) => users(req, 'parent').filter((p) => (p.childIds || []).includes(studentId));
const coursesOf = (req) => store.db.courses.filter((c) => c.institutionId === req.inst.id);

// Classes this person can take attendance for: admin all; a class teacher their class; a subject teacher the classes they teach.
function myGroups(req) {
  const u = req.user;
  const groups = inst(req).groups || [];
  if (u.role === 'admin') return groups;
  if (u.role !== 'faculty') return [];
  const mine = new Set(groups.filter((g) => classTeacher(req, g) === u.id));
  const codes = new Set(coursesOf(req).filter((c) => c.facultyId === u.id).map((c) => c.code));
  users(req, 'student').forEach((s) => { if ((s.courses || []).some((c) => codes.has(c)) && groups.includes(s.dept)) mine.add(s.dept); });
  return groups.filter((g) => mine.has(g));
}
function mustGroup(req, group) {
  if (!myGroups(req).includes(group)) throw new HttpError(403, 'You do not teach this class.');
}
// The children this viewer may see: a guardian's children, or a student themself.
function myChildren(req) {
  if (req.user.role === 'parent') return (req.user.childIds || []).map((id) => store.userById(id)).filter((s) => s && s.institutionId === req.inst.id);
  if (req.user.role === 'student') return [req.user];
  return [];
}
const sheetOf = (req, group, date) => store.db.attendance.find((a) => a.institutionId === req.inst.id && a.group === group && a.date === date);
const approvedLeave = (req, studentId, date) => store.db.leaves.find((l) => l.institutionId === req.inst.id && l.studentId === studentId && l.status === 'approved' && l.from <= date && l.to >= date);

function attendanceOf(req, s, days = 30) {
  const since = new Date(Date.now() - days * 86400e3).toISOString().slice(0, 10);
  const rows = store.db.attendance.filter((a) => a.institutionId === req.inst.id && a.group === s.dept && a.date >= since && a.marks[s.id])
    .sort((a, b) => b.date.localeCompare(a.date)).map((a) => ({ date: a.date, mark: a.marks[s.id] }));
  const counted = rows.filter((r) => r.mark !== 'L');
  const present = counted.filter((r) => r.mark === 'P' || r.mark === 'T').length;
  return { percent: counted.length ? Math.round((present / counted.length) * 100) : null, days: rows.length, absent: rows.filter((r) => r.mark === 'A').length, late: rows.filter((r) => r.mark === 'T').length, recent: rows.slice(0, 14) };
}

// GET /api/k12/classes  Classes I take attendance for, with today's status.
router.get('/classes', (req, res) => {
  const d = today();
  res.json({
    date: d,
    classes: myGroups(req).map((g) => {
      const sh = sheetOf(req, g, d);
      const ct = classTeacher(req, g);
      return { group: g, students: studentsIn(req, g).length, classTeacher: ct ? (store.userById(ct) || {}).name || '' : '', mine: ct === req.user.id,
        taken: !!sh, absent: sh ? Object.values(sh.marks).filter((m) => m === 'A').length : null };
    }),
  });
});

// GET /api/k12/attendance/:group?date=YYYY-MM-DD
router.get('/attendance/:group', (req, res) => {
  const group = req.params.group;
  mustGroup(req, group);
  const date = DATE_RE.test(req.query.date || '') ? req.query.date : today();
  const sh = sheetOf(req, group, date);
  res.json({
    group, date, saved: !!sh, by: sh ? (store.userById(sh.by) || {}).name || '' : '', at: sh ? sh.at : null,
    students: studentsIn(req, group).map((s) => ({
      id: s.id, name: s.name, sid: s.sid, mark: sh ? sh.marks[s.id] || 'P' : approvedLeave(req, s.id, date) ? 'L' : 'P',
      onLeave: !!approvedLeave(req, s.id, date), guardians: guardiansOf(req, s.id).length,
    })),
  });
});

// PUT /api/k12/attendance/:group  { date, marks: { studentId: 'P'|'A'|'T'|'L' } }
// Guardians of absent students get an SMS (once per day per child).
router.put('/attendance/:group', (req, res) => {
  const group = req.params.group;
  mustGroup(req, group);
  const b = req.body || {};
  const date = DATE_RE.test(b.date || '') ? b.date : today();
  if (date > today()) throw new HttpError(400, 'You cannot take attendance for a future day.');
  const list = studentsIn(req, group);
  const marks = {};
  list.forEach((s) => { const m = (b.marks || {})[s.id]; marks[s.id] = ['P', 'A', 'T', 'L'].includes(m) ? m : 'P'; });
  let sh = sheetOf(req, group, date);
  const before = sh ? { ...sh.marks } : {};
  const sent = new Set(sh ? sh.smsSent || [] : []);
  if (!sh) { sh = { id: store.newId(), institutionId: req.inst.id, group, date }; store.db.attendance.push(sh); }
  Object.assign(sh, { marks, by: req.user.id, at: store.now(), smsSent: [...sent] });
  let texted = 0;
  if (date === today()) {
    list.filter((s) => marks[s.id] === 'A' && before[s.id] !== 'A' && !sent.has(s.id)).forEach((s) => {
      guardiansOf(req, s.id).forEach((p) => {
        notify(p.id, `${s.name} was absent from school today (${date}).`, '/', { sms: `${req.inst.shortName || req.inst.name}: ${s.name} is absent today, ${date}. If this is unexpected, please call the school.`.slice(0, 160) });
        texted += 1;
      });
      sh.smsSent.push(s.id);
    });
  }
  store.save();
  res.json({ ok: true, absent: Object.values(marks).filter((m) => m === 'A').length, texted });
});

// ---- Guardians ----

// GET /api/k12/guardians?group=  Students of a class with their guardians (class teacher / admin).
router.get('/guardians', (req, res) => {
  const group = req.query.group;
  mustGroup(req, group);
  res.json({ students: studentsIn(req, group).map((s) => ({ id: s.id, name: s.name, sid: s.sid,
    guardians: guardiansOf(req, s.id).map((p) => ({ id: p.id, name: p.name, relation: (p.relations || {})[s.id] || '', phone: p.phone || '', email: p.email || '', active: !!p.passwordHash })) })) });
});

// POST /api/k12/guardians  { studentId, name, relation, phone, email }  Adds a guardian, or links an existing one (same email).
router.post('/guardians', (req, res) => {
  const b = req.body || {};
  const s = users(req, 'student').find((u) => u.id === b.studentId);
  if (!s) throw new HttpError(404, 'Student not found.');
  mustGroup(req, s.dept);
  const errs = {};
  const name = clean(b.name, 60);
  const email = clean(b.email, 120).toLowerCase();
  const relation = clean(b.relation, 30) || 'Guardian';
  if (name.length < 3) errs.name = 'Enter the guardian\'s name.';
  if (!EMAIL_RE.test(email)) errs.email = 'Enter an email. They set their password with a code sent there.';
  if (!/^\+?\d[\d\s-]{9,15}$/.test(clean(b.phone, 20))) errs.phone = 'Enter a mobile number for absence SMS, e.g. 01712345678.';
  if (Object.keys(errs).length) throw new HttpError(400, 'Please fix the highlighted fields.', errs);
  let p = store.db.users.find((u) => u.institutionId === req.inst.id && u.email && u.email.toLowerCase() === email);
  if (p && p.role !== 'parent') throw new HttpError(400, 'Please fix the highlighted fields.', { email: 'This email belongs to a student or staff account here.' });
  if (guardiansOf(req, s.id).length >= 3 && !(p && (p.childIds || []).includes(s.id))) throw new HttpError(400, 'A student can have up to 3 guardians.');
  if (!p) {
    p = { id: store.newId(), institutionId: req.inst.id, role: 'parent', name, email, status: 'active', passwordHash: null, isDemo: false, createdAt: store.now(), childIds: [], relations: {} };
    setPhone(p, clean(b.phone, 20));
    store.db.users.push(p);
    welcomeEmail(p, req.inst);
  }
  if (!(p.childIds || []).includes(s.id)) p.childIds = [...(p.childIds || []), s.id];
  p.relations = { ...(p.relations || {}), [s.id]: relation };
  notify(p.id, `You can now follow ${s.name}'s attendance, homework and results on Campusly.`, '/');
  audit(req, 'guardian-add', s, `${relation}: ${name}`, 'k12');
  store.save();
  res.status(201).json({ ok: true });
});

// DELETE /api/k12/guardians/:parentId/:studentId  Unlink.
router.delete('/guardians/:parentId/:studentId', (req, res) => {
  const s = users(req, 'student').find((u) => u.id === req.params.studentId);
  const p = users(req, 'parent').find((u) => u.id === req.params.parentId);
  if (!s || !p) throw new HttpError(404, 'Not found.');
  mustGroup(req, s.dept);
  p.childIds = (p.childIds || []).filter((id) => id !== s.id);
  if (!p.childIds.length) p.status = 'blocked';
  store.save();
  res.json({ ok: true });
});

// ---- Guardian / student view ----

// GET /api/k12/family  Each child: attendance, homework due, latest notices, leave applications, routine.
router.get('/family', (req, res) => {
  const kids = myChildren(req);
  if (!kids.length) throw new HttpError(403, 'This page is for students and guardians.');
  const now = new Date();
  res.json({
    children: kids.map((s) => {
      const codes = new Set(s.courses || []);
      const hw = store.db.hub.filter((h) => h.institutionId === req.inst.id && codes.has(h.course) && h.kind === 'task' && (!h.due || new Date(h.due) > new Date(now - 86400e3)))
        .map((h) => ({ id: h.id, course: h.course, title: h.title, due: h.due, done: (h.submissions || []).some((x) => x.studentId === s.id) }))
        .sort((a, b) => String(a.due).localeCompare(String(b.due)));
      const marks = store.db.hub.filter((h) => h.institutionId === req.inst.id && codes.has(h.course) && (h.kind === 'quiz' || h.kind === 'task'))
        .map((h) => { const r = (h.kind === 'quiz' ? h.attempts : h.submissions || []).find((x) => x.studentId === s.id && x.score != null); return r ? { course: h.course, title: h.title, score: r.score, max: h.kind === 'quiz' ? h.questions.reduce((n, q) => n + q.points, 0) : h.points } : null; })
        .filter(Boolean).slice(-5).reverse();
      const ct = classTeacher(req, s.dept);
      return {
        id: s.id, name: s.name, sid: s.sid, group: s.dept, classTeacher: ct ? (store.userById(ct) || {}).name || '' : '',
        attendance: attendanceOf(req, s), homework: hw, marks,
        leaves: store.db.leaves.filter((l) => l.institutionId === req.inst.id && l.studentId === s.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 5),
        routine: ((inst(req).routines || {})[s.dept]) || [],
      };
    }),
  });
});

// ---- Leave applications ----

// POST /api/k12/leaves  { studentId, from, to, reason }  A guardian (or the student) applies; the class teacher decides.
router.post('/leaves', (req, res) => {
  const b = req.body || {};
  const s = myChildren(req).find((k) => k.id === b.studentId);
  if (!s) throw new HttpError(403, 'You can only apply for your own child.');
  const errs = {};
  if (!DATE_RE.test(b.from || '')) errs.from = 'Choose the first day.';
  if (!DATE_RE.test(b.to || '') || b.to < b.from) errs.to = 'Choose the last day (on or after the first).';
  const reason = clean(b.reason, 400);
  if (reason.length < 5) errs.reason = 'Write the reason (for example: fever, family wedding).';
  if (!errs.to && (new Date(b.to) - new Date(b.from)) / 86400e3 > 30) errs.to = 'For more than 30 days, talk to the school.';
  if (Object.keys(errs).length) throw new HttpError(400, 'Please fix the highlighted fields.', errs);
  const l = { id: store.newId(), institutionId: req.inst.id, studentId: s.id, studentName: s.name, group: s.dept, from: b.from, to: b.to, reason,
    byId: req.user.id, byName: req.user.name, status: 'pending', createdAt: store.now() };
  store.db.leaves.push(l);
  const ct = classTeacher(req, s.dept);
  const to = ct ? [ct] : users(req, 'admin').map((a) => a.id);
  to.forEach((id) => notify(id, `Leave application for ${s.name} (${s.dept}), ${b.from} to ${b.to}.`, '/leaves'));
  store.save();
  res.status(201).json({ leave: l });
});

// GET /api/k12/leaves  Teacher/admin: applications for their classes. Guardian: their children's.
router.get('/leaves', (req, res) => {
  let list;
  if (req.user.role === 'parent' || req.user.role === 'student') {
    const ids = new Set(myChildren(req).map((k) => k.id));
    list = store.db.leaves.filter((l) => l.institutionId === req.inst.id && ids.has(l.studentId));
  } else {
    const groups = new Set(myGroups(req));
    list = store.db.leaves.filter((l) => l.institutionId === req.inst.id && groups.has(l.group));
  }
  res.json({ leaves: list.sort((a, b) => (a.status === 'pending' ? 0 : 1) - (b.status === 'pending' ? 0 : 1) || b.createdAt.localeCompare(a.createdAt)) });
});

// POST /api/k12/leaves/:id/decide  { approve, note }
router.post('/leaves/:id/decide', (req, res) => {
  const l = store.db.leaves.find((x) => x.id === req.params.id && x.institutionId === req.inst.id);
  if (!l) throw new HttpError(404, 'Application not found.');
  if (!(req.user.role === 'admin' || classTeacher(req, l.group) === req.user.id)) throw new HttpError(403, 'Only the class teacher or the admin decides.');
  if (l.status !== 'pending') throw new HttpError(400, 'Already decided.');
  const b = req.body || {};
  Object.assign(l, { status: b.approve ? 'approved' : 'declined', note: clean(b.note, 300), decidedBy: req.user.name, decidedAt: store.now() });
  // Days already marked absent become leave.
  if (l.status === 'approved') store.db.attendance.filter((a) => a.institutionId === req.inst.id && a.group === l.group && a.date >= l.from && a.date <= l.to && a.marks[l.studentId] === 'A').forEach((a) => { a.marks[l.studentId] = 'L'; });
  notify(l.byId, `Leave for ${l.studentName} (${l.from} to ${l.to}) was ${l.status}${l.note ? `: ${l.note}` : '.'}`, '/');
  store.save();
  res.json({ leave: l });
});

// ---- Class routine ----

// GET /api/k12/routine/:group
router.get('/routine/:group', (req, res) => {
  const group = req.params.group;
  if (!(inst(req).groups || []).includes(group)) throw new HttpError(404, 'Class not found.');
  const mine = req.user.role === 'admin' || myGroups(req).includes(group) || myChildren(req).some((k) => k.dept === group);
  if (!mine) throw new HttpError(403, 'Not your class.');
  res.json({ group, periods: ((inst(req).routines || {})[group]) || [], subjects: coursesOf(req).map((c) => ({ code: c.code, title: c.title, facultyId: c.facultyId })),
    teachers: users(req, 'faculty').map((f) => ({ id: f.id, name: f.name })) });
});

// PUT /api/k12/routine/:group  { periods: [{ day, start, end, subject, teacherId, room }] }  Admin.
router.put('/routine/:group', (req, res) => {
  if (req.user.role !== 'admin') throw new HttpError(403, 'Only the admin edits the routine.');
  const group = req.params.group;
  if (!(inst(req).groups || []).includes(group)) throw new HttpError(404, 'Class not found.');
  const periods = (Array.isArray((req.body || {}).periods) ? req.body.periods : []).slice(0, 80).map((p) => ({
    day: p.day, start: String(p.start || ''), end: String(p.end || ''), subject: clean(p.subject, 60), teacherId: p.teacherId || null, room: clean(p.room, 30),
  }));
  const bad = periods.findIndex((p) => !DAYS.includes(p.day) || !TIME_RE.test(p.start) || !TIME_RE.test(p.end) || p.start >= p.end || !p.subject);
  if (bad >= 0) throw new HttpError(400, `Period ${bad + 1} needs a day, a subject and a start before its end.`);
  for (let i = 0; i < periods.length; i += 1) {
    for (let j = i + 1; j < periods.length; j += 1) {
      const a = periods[i]; const c = periods[j];
      if (a.day === c.day && a.start < c.end && c.start < a.end) throw new HttpError(400, `Two periods overlap on ${a.day} at ${a.start}.`);
    }
  }
  // The same teacher cannot be in two classes at once.
  const others = Object.entries(inst(req).routines || {}).filter(([g]) => g !== group).flatMap(([g, ps]) => ps.map((p) => ({ ...p, g })));
  const busy = periods.find((p) => p.teacherId && others.some((o) => o.teacherId === p.teacherId && o.day === p.day && o.start < p.end && p.start < o.end));
  if (busy) throw new HttpError(400, `${(store.userById(busy.teacherId) || {}).name || 'That teacher'} already teaches another class on ${busy.day} at ${busy.start}.`);
  inst(req).routines = { ...(inst(req).routines || {}), [group]: periods };
  store.save();
  res.json({ periods });
});

// GET /api/k12/routine-mine  A teacher's own periods across classes.
router.get('/routine-mine', (req, res) => {
  const all = Object.entries(inst(req).routines || {}).flatMap(([g, ps]) => ps.filter((p) => p.teacherId === req.user.id).map((p) => ({ ...p, group: g })));
  res.json({ periods: all });
});

// ---- Admin: class teachers and the principal's overview ----

// PUT /api/k12/class-teachers  { group, userId }
router.put('/class-teachers', (req, res) => {
  if (req.user.role !== 'admin') throw new HttpError(403, 'Only the admin assigns class teachers.');
  const b = req.body || {};
  if (!(inst(req).groups || []).includes(b.group)) throw new HttpError(400, 'Choose a class.');
  const t = b.userId ? users(req, 'faculty').find((u) => u.id === b.userId) : null;
  if (b.userId && !t) throw new HttpError(400, 'Choose a teacher.');
  inst(req).classTeachers = { ...(inst(req).classTeachers || {}), [b.group]: t ? t.id : null };
  if (t) notify(t.id, `You are now the class teacher of ${b.group}: attendance, leave applications and guardians.`, '/attendance');
  store.save();
  res.json({ ok: true });
});

// GET /api/k12/overview  Principal / admin dashboard: today's attendance by class and pending leave.
router.get('/overview', (req, res) => {
  if (req.user.role !== 'admin') throw new HttpError(403, 'Only the admin sees this.');
  const d = today();
  const groups = inst(req).groups || [];
  const rows = groups.map((g) => {
    const sh = sheetOf(req, g, d);
    const n = studentsIn(req, g).length;
    const ct = classTeacher(req, g);
    const vals = sh ? Object.values(sh.marks) : [];
    return { group: g, students: n, classTeacherId: ct, classTeacher: ct ? (store.userById(ct) || {}).name || '' : '', taken: !!sh,
      present: vals.filter((m) => m === 'P' || m === 'T').length, absent: vals.filter((m) => m === 'A').length, leave: vals.filter((m) => m === 'L').length };
  });
  const taken = rows.filter((r) => r.taken);
  const pres = taken.reduce((n, r) => n + r.present, 0);
  const tot = taken.reduce((n, r) => n + r.present + r.absent, 0);
  res.json({
    date: d, rows, percent: tot ? Math.round((pres / tot) * 100) : null, notTaken: rows.filter((r) => !r.taken && r.students).map((r) => r.group),
    pendingLeave: store.db.leaves.filter((l) => l.institutionId === req.inst.id && l.status === 'pending').length,
    guardians: users(req, 'parent').length, teachers: users(req, 'faculty').map((f) => ({ id: f.id, name: f.name })),
  });
});

module.exports = router;
module.exports._test = { today };
