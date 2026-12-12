// Results.
//  - Schools and colleges: exam based. The results office names an exam for one class (e.g. "Half Yearly", Class 8),
//    teachers enter marks for their own subjects (by hand or from Excel), and the results office publishes the class.
//  - Universities: course based. Teachers enter grades for their courses each semester; the exam controller
//    publishes them. Students see GPA per semester, CGPA, credits done and a degree checklist.
// Nothing is visible to students before it is published. Changes after publishing need a reason and are logged.
// The admin can switch the whole section off in Settings.
const express = require('express');
const store = require('../store');
const { requireAuth } = require('../middleware/auth');
const { HttpError } = require('../utils/http');
const { notify } = require('../utils/notify');
const { featuresOf } = require('../utils/users');
const { hasDuty, dutyPeople, dutyOffice } = require('../utils/duties');
const { instUsers, termsOf } = require('../utils/scope');
const { audit } = require('../utils/audit');

const router = express.Router();
router.use(requireAuth, (req, res, next) => {
  if (!req.inst) return next(new HttpError(403, 'Results are for institution accounts.'));
  if (!featuresOf(req.inst).results) return next(new HttpError(403, 'The results section is switched off at your institution.'));
  next();
});

// ---------- Grading ----------

// Bangladesh board scale for schools and colleges; the UGC uniform scale for universities.
const BOARD = [[80, 'A+', 5], [70, 'A', 4], [60, 'A-', 3.5], [50, 'B', 3], [40, 'C', 2], [33, 'D', 1], [0, 'F', 0]];
const UGC = [[80, 'A+', 4], [75, 'A', 3.75], [70, 'A-', 3.5], [65, 'B+', 3.25], [60, 'B', 3], [55, 'B-', 2.75], [50, 'C+', 2.5], [45, 'C', 2.25], [40, 'D', 2], [0, 'F', 0]];
const isUni = (inst) => inst.type === 'university';
const scaleOf = (inst) => (inst.grading && inst.grading.length ? inst.grading : (isUni(inst) ? UGC : BOARD).map(([min, grade, point]) => ({ min, grade, point })));
function gradeFor(inst, percent) {
  const s = [...scaleOf(inst)].sort((a, b) => b.min - a.min);
  return s.find((g) => percent >= g.min) || s[s.length - 1];
}
const pointOf = (inst, letter) => (scaleOf(inst).find((g) => g.grade === letter) || {}).point;
const failGrade = (inst) => [...scaleOf(inst)].sort((a, b) => a.min - b.min)[0].grade;
const round2 = (n) => Math.round(n * 100) / 100;

// Spring (Jan-Apr), Summer (May-Aug), Fall (Sep-Dec).
function currentSemester(inst) {
  if (inst.currentSemester) return inst.currentSemester;
  const d = new Date();
  const m = d.getMonth();
  return `${m < 4 ? 'Spring' : m < 8 ? 'Summer' : 'Fall'} ${d.getFullYear()}`;
}
const SEM_RE = /^(Spring|Summer|Fall|Winter) (20\d\d)$/;
const semOrder = (s) => { const m = SEM_RE.exec(s) || []; return `${m[2] || '0000'}-${{ Spring: 1, Summer: 2, Fall: 3, Winter: 4 }[m[1]] || 0}`; };

// ---------- Who may do what ----------

const canPublish = (req) => hasDuty(req.user, req.inst, 'results');
const instCourses = (req) => store.db.courses.filter((c) => c.institutionId === req.inst.id);
const teachesCourse = (req, code) => instCourses(req).some((c) => c.code === code && c.facultyId === req.user.id);
const mayEdit = (req, code) => canPublish(req) || (req.user.role === 'faculty' && teachesCourse(req, code));
function mustPublish(req) { if (!canPublish(req)) throw new HttpError(403, 'Only the results office can do this.'); }
const studentsIn = (req, code, group) => instUsers(req, 'student').filter((s) => (s.status || 'active') === 'active'
  && (s.courses || []).includes(code) && (!group || s.dept === group)).sort((a, b) => String(a.sid).localeCompare(String(b.sid)));
const clean = (v, max = 60) => String(v == null ? '' : v).trim().replace(/\s+/g, ' ').slice(0, max);
// Finds a student by ID, roll or email, as typed in a spreadsheet.
const findStudent = (list, key) => {
  const k = String(key || '').trim().toLowerCase();
  return list.find((s) => (s.sid && s.sid.toLowerCase() === k) || (s.email && s.email.toLowerCase() === k)) || null;
};

// GET /api/results/setup  What this person can do here, and the grading scale.
router.get('/setup', (req, res) => {
  const inst = req.inst;
  res.json({
    mode: isUni(inst) ? 'university' : 'exams',
    canPublish: canPublish(req),
    isTeacher: req.user.role === 'faculty',
    office: dutyOffice(inst, 'results') || 'Admins',
    grading: scaleOf(inst),
    semester: currentSemester(inst),
    groups: inst.groups,
    courses: instCourses(req).map((c) => ({ code: c.code, title: c.title, credits: c.credits || 3, mine: c.facultyId === req.user.id })),
    degree: inst.degree || {},
  });
});

// PUT /api/results/settings  { grading?, semester?, degree? }  The results office.
router.put('/settings', (req, res) => {
  mustPublish(req);
  const inst = req.inst;
  const b = req.body || {};
  if (b.grading !== undefined) {
    const list = (Array.isArray(b.grading) ? b.grading : []).map((g) => ({ min: Number(g.min), grade: clean(g.grade, 4).toUpperCase(), point: Number(g.point) }));
    const ok = list.length >= 2 && list.length <= 15 && list.every((g) => g.grade && g.min >= 0 && g.min <= 100 && g.point >= 0 && g.point <= 5)
      && list.some((g) => g.min === 0) && new Set(list.map((g) => g.grade)).size === list.length;
    if (!ok) throw new HttpError(400, 'Each grade needs a letter, a lowest mark (0 to 100) and points. One grade must start at 0.');
    inst.grading = list.sort((x, y) => y.min - x.min);
  }
  if (b.semester !== undefined) {
    if (!SEM_RE.test(clean(b.semester))) throw new HttpError(400, 'Write the semester like "Fall 2026".');
    inst.currentSemester = clean(b.semester);
  }
  if (b.degree !== undefined && typeof b.degree === 'object') {
    const out = {};
    Object.entries(b.degree).forEach(([group, d]) => {
      if (!inst.groups.includes(group)) return;
      const total = Number(d.totalCredits);
      if (!(total > 0 && total <= 300)) throw new HttpError(400, `Enter the total credits for ${group}.`);
      const codes = new Set(instCourses(req).map((c) => c.code));
      out[group] = { totalCredits: total, required: [...new Set((d.required || []).map((c) => clean(c, 16).toUpperCase()).filter((c) => codes.has(c)))] };
    });
    inst.degree = out;
  }
  audit(req, 'Changed results settings', null, Object.keys(b).join(', '), 'results');
  store.save();
  res.json({ ok: true, grading: scaleOf(inst), semester: currentSemester(inst), degree: inst.degree || {} });
});

// =====================================================================
// Schools and colleges: exams
// =====================================================================

const examsOf = (req) => store.db.exams.filter((e) => e.institutionId === req.inst.id);
const marksOf = (exam, code) => store.db.marks.filter((m) => m.examId === exam.id && (!code || m.course === code));
function loadExam(req) {
  const e = examsOf(req).find((x) => x.id === req.params.id);
  if (!e) throw new HttpError(404, 'Exam not found.');
  return e;
}
function examOut(req, e) {
  const subjects = e.subjects.map((code) => {
    const c = instCourses(req).find((x) => x.code === code);
    const students = studentsIn(req, code, e.group).length;
    const t = c && c.facultyId ? store.userById(c.facultyId) : null;
    return {
      code, title: c ? c.title : code, teacher: t ? t.name : null, mine: !!(c && c.facultyId === req.user.id),
      students, entered: marksOf(e, code).length, submitted: !!(e.submitted || {})[code],
    };
  });
  return {
    id: e.id, name: e.name, group: e.group, date: e.date, total: e.total, passMark: e.passMark, status: e.status,
    publishedAt: e.publishedAt || null, subjects, ready: subjects.every((s) => s.submitted || (s.students && s.entered >= s.students)),
  };
}

// GET /api/results/exams  The results office sees all; a teacher sees exams with their subjects.
router.get('/exams', (req, res) => {
  if (isUni(req.inst)) throw new HttpError(400, 'Universities use course grades.');
  let list = examsOf(req);
  if (!canPublish(req)) {
    if (req.user.role !== 'faculty') throw new HttpError(403, 'You do not have access to this.');
    list = list.filter((e) => e.subjects.some((code) => teachesCourse(req, code)));
  }
  res.json({ exams: list.sort((a, b) => String(b.date).localeCompare(String(a.date))).map((e) => examOut(req, e)) });
});

// POST /api/results/exams  { name, group, date, total, passMark, subjects: [codes] }
router.post('/exams', (req, res) => {
  mustPublish(req);
  if (isUni(req.inst)) throw new HttpError(400, 'Universities use course grades.');
  const b = req.body || {};
  const errs = {};
  const name = clean(b.name, 50);
  if (name.length < 3) errs.name = 'Name the exam, for example "Half Yearly" or "Class Test 1".';
  if (!req.inst.groups.includes(b.group)) errs.group = `Choose a ${termsOf(req.inst).group.toLowerCase()}.`;
  const total = Number(b.total || 100);
  const passMark = Number(b.passMark || 33);
  if (!(total >= 5 && total <= 1000)) errs.total = 'Total marks must be between 5 and 1000.';
  if (!(passMark >= 0 && passMark <= total)) errs.passMark = 'The pass mark must be between 0 and the total.';
  if (b.date && !/^\d{4}-\d{2}-\d{2}$/.test(b.date)) errs.date = 'Choose a date.';
  const codes = new Set(instCourses(req).map((c) => c.code));
  const subjects = [...new Set((Array.isArray(b.subjects) ? b.subjects : []).filter((c) => codes.has(c)))];
  if (!subjects.length) errs.subjects = 'Choose at least one subject.';
  if (!errs.name && examsOf(req).some((e) => e.group === b.group && e.name.toLowerCase() === name.toLowerCase())) errs.name = `${b.group} already has an exam with this name.`;
  if (Object.keys(errs).length) throw new HttpError(400, 'Please fix the highlighted fields.', errs);
  const e = {
    id: store.newId(), institutionId: req.inst.id, name, group: b.group, date: b.date || new Date().toISOString().slice(0, 10),
    total, passMark, subjects, status: 'draft', submitted: {}, createdBy: req.user.id, createdAt: store.now(),
  };
  store.db.exams.push(e);
  subjects.forEach((code) => {
    const c = instCourses(req).find((x) => x.code === code);
    if (c && c.facultyId) notify(c.facultyId, `Enter ${code} marks for ${e.name} (${e.group}).`, '/results');
  });
  store.save();
  res.status(201).json({ exam: examOut(req, e) });
});

// DELETE /api/results/exams/:id  Only before it is published.
router.delete('/exams/:id', (req, res) => {
  mustPublish(req);
  const e = loadExam(req);
  if (e.status === 'published') throw new HttpError(400, 'A published exam cannot be deleted.');
  store.db.exams = store.db.exams.filter((x) => x !== e);
  store.db.marks = store.db.marks.filter((m) => m.examId !== e.id);
  store.save();
  res.json({ ok: true });
});

// GET /api/results/exams/:id/sheet/:course  One subject's mark sheet.
router.get('/exams/:id/sheet/:course', (req, res) => {
  const e = loadExam(req);
  const code = req.params.course;
  if (!e.subjects.includes(code) || !mayEdit(req, code)) throw new HttpError(404, 'Mark sheet not found.');
  const marks = marksOf(e, code);
  res.json({
    exam: examOut(req, e), course: code,
    rows: studentsIn(req, code, e.group).map((s) => {
      const m = marks.find((x) => x.studentId === s.id);
      return { studentId: s.id, sid: s.sid, name: s.name, marks: m ? m.marks : null, absent: !!(m && m.absent), remarks: m ? m.remarks || '' : '' };
    }),
  });
});

// Checks typed or uploaded mark rows. Each row: { sid or studentId, marks, absent?, remarks? }.
function checkMarkRows(req, e, code, rows) {
  const students = studentsIn(req, code, e.group);
  const seen = new Set();
  return rows.map((r, i) => {
    const s = r.studentId ? students.find((x) => x.id === r.studentId) : findStudent(students, r.sid);
    const errors = [];
    if (!s) errors.push(`${termsOf(req.inst).sid} "${r.sid || ''}" is not in ${code} for ${e.group}`);
    else if (seen.has(s.id)) errors.push('This student is listed twice');
    const raw = String(r.marks == null ? '' : r.marks).trim();
    const absent = r.absent === true || /^(ab|absent|a)$/i.test(raw);
    const marks = absent || raw === '' ? null : Number(raw);
    if (!absent && raw !== '' && !(marks >= 0 && marks <= e.total)) errors.push(`Marks must be between 0 and ${e.total}`);
    if (s) seen.add(s.id);
    return { line: r.line || i + 2, studentId: s && s.id, sid: s ? s.sid : r.sid, name: s ? s.name : r.name || '', marks, absent, remarks: clean(r.remarks, 120), empty: !absent && raw === '', errors };
  });
}

// PUT /api/results/exams/:id/sheet/:course  { rows, mode: preview|save, submit?, reason? }
router.put('/exams/:id/sheet/:course', express.json({ limit: '2mb' }), (req, res) => {
  const e = loadExam(req);
  const code = req.params.course;
  if (!e.subjects.includes(code) || !mayEdit(req, code)) throw new HttpError(404, 'Mark sheet not found.');
  const b = req.body || {};
  if (!Array.isArray(b.rows) || b.rows.length > 3000) throw new HttpError(400, 'Send the rows of the mark sheet.');
  const checked = checkMarkRows(req, e, code, b.rows);
  const good = checked.filter((r) => !r.errors.length && !r.empty);
  if (b.mode === 'preview') return res.json({ total: checked.length, valid: good.length, invalid: checked.filter((r) => r.errors.length).length, rows: checked.slice(0, 500) });
  const reason = clean(b.reason, 200);
  if (e.status === 'published' && reason.length < 5) throw new HttpError(400, 'These results are already published. Give a reason for the change.');
  let changed = 0;
  good.forEach((r) => {
    let m = store.db.marks.find((x) => x.examId === e.id && x.course === code && x.studentId === r.studentId);
    if (m && m.marks === r.marks && !!m.absent === r.absent && (m.remarks || '') === r.remarks) return;
    if (!m) { m = { id: store.newId(), institutionId: req.inst.id, examId: e.id, course: code, studentId: r.studentId }; store.db.marks.push(m); }
    Object.assign(m, { marks: r.marks, absent: r.absent, remarks: r.remarks, by: req.user.id, updatedAt: store.now() });
    changed += 1;
  });
  if (b.submit) {
    e.submitted = { ...(e.submitted || {}), [code]: { by: req.user.name, at: store.now() } };
    if (e.status !== 'published') dutyPeople(req.inst, 'results').forEach((p) => notify(p.id, `${req.user.name} submitted ${code} marks for ${e.name} (${e.group}).`, '/results'));
  }
  if (e.status === 'published' && changed) {
    audit(req, 'Changed published marks', null, `${e.name}, ${e.group}, ${code}: ${changed} row(s). Reason: ${reason}`, 'results');
    dutyPeople(req.inst, 'results').filter((p) => p.id !== req.user.id).forEach((p) => notify(p.id, `${req.user.name} changed published ${code} marks for ${e.name} (${e.group}): ${reason}`, '/results'));
  }
  store.save();
  res.json({ saved: changed, skipped: checked.length - good.length, exam: examOut(req, e) });
});

// POST /api/results/exams/:id/publish  The results office publishes one class's exam.
router.post('/exams/:id/publish', (req, res) => {
  mustPublish(req);
  const e = loadExam(req);
  if (e.status === 'published') throw new HttpError(400, 'Already published.');
  if (!marksOf(e).length) throw new HttpError(400, 'No marks have been entered yet.');
  e.status = 'published';
  e.publishedAt = store.now();
  e.publishedBy = req.user.name;
  audit(req, 'Published results', null, `${e.name}, ${e.group}`, 'results');
  const students = instUsers(req, 'student').filter((s) => s.dept === e.group);
  students.forEach((s) => notify(s.id, `${e.name} results are out.`, '/results', { sms: `Campusly: your ${e.name.slice(0, 40)} results are published. Open Campusly to see them.` }));
  store.save();
  res.json({ exam: examOut(req, e), told: students.length });
});

// A student's result for one published exam.
function examResult(inst, e, student) {
  const subjects = e.subjects.map((code) => {
    const c = store.db.courses.find((x) => x.institutionId === inst.id && x.code === code);
    const m = store.db.marks.find((x) => x.examId === e.id && x.course === code && x.studentId === student.id);
    if (!m && !(student.courses || []).includes(code)) return null;
    const percent = m && !m.absent && m.marks != null ? (m.marks / e.total) * 100 : null;
    const g = percent == null ? null : gradeFor(inst, percent);
    const failed = !m || m.absent || m.marks == null || m.marks < e.passMark;
    return {
      code, title: c ? c.title : code, marks: m ? m.marks : null, absent: !!(m && m.absent), total: e.total,
      grade: failed ? failGrade(inst) : g.grade, point: failed ? 0 : g.point, remarks: m ? m.remarks || '' : '',
    };
  }).filter(Boolean);
  const anyFail = subjects.some((s) => s.point === 0);
  const gpa = subjects.length && !anyFail ? round2(subjects.reduce((n, s) => n + s.point, 0) / subjects.length) : 0;
  const got = subjects.reduce((n, s) => n + (s.marks || 0), 0);
  const percent = subjects.length ? Math.round((got / (subjects.length * e.total)) * 1000) / 10 : 0;
  return { id: e.id, name: e.name, date: e.date, publishedAt: e.publishedAt, subjects, gpa, passed: !anyFail, percent, totalMarks: got, outOf: subjects.length * e.total };
}

// =====================================================================
// Universities: course grades by semester
// =====================================================================

const gradesOf = (req) => store.db.grades.filter((g) => g.institutionId === req.inst.id);
const sheetKey = (g) => `${g.semester}|${g.course}`;
const EXTRA = ['W', 'I']; // withdrawn, incomplete: shown but not counted

function readGrade(inst, raw) {
  const v = String(raw == null ? '' : raw).trim().toUpperCase();
  if (!v) return { empty: true };
  if (EXTRA.includes(v)) return { grade: v, point: null };
  if (/^\d+(\.\d+)?$/.test(v)) {
    const n = Number(v);
    if (n > 100) return { error: 'Marks must be 0 to 100' };
    const g = gradeFor(inst, n);
    return { grade: g.grade, point: g.point, percent: n };
  }
  const p = pointOf(inst, v);
  if (p === undefined) return { error: `"${v}" is not a grade in your scale` };
  return { grade: v, point: p };
}

// GET /api/results/sheets  Grade sheets: a teacher's own courses this semester; for the exam controller, all.
router.get('/sheets', (req, res) => {
  if (!isUni(req.inst)) throw new HttpError(400, 'Schools and colleges use exams.');
  if (!canPublish(req) && req.user.role !== 'faculty') throw new HttpError(403, 'You do not have access to this.');
  const sem = currentSemester(req.inst);
  const all = gradesOf(req);
  const keys = new Map();
  instCourses(req).filter((c) => canPublish(req) || c.facultyId === req.user.id).forEach((c) => keys.set(`${sem}|${c.code}`, { semester: sem, course: c.code }));
  if (canPublish(req)) all.forEach((g) => keys.set(sheetKey(g), { semester: g.semester, course: g.course }));
  const sheets = [...keys.values()].map(({ semester, course }) => {
    const c = instCourses(req).find((x) => x.code === course);
    const list = all.filter((g) => g.semester === semester && g.course === course);
    const t = c && c.facultyId ? store.userById(c.facultyId) : null;
    return {
      semester, course, title: c ? c.title : (list[0] || {}).title || course, teacher: t ? t.name : null, mine: !!(c && c.facultyId === req.user.id),
      students: semester === sem ? studentsIn(req, course).length : list.length, entered: list.length,
      drafts: list.filter((g) => g.status !== 'published').length, published: list.filter((g) => g.status === 'published').length,
    };
  }).sort((a, b) => semOrder(b.semester).localeCompare(semOrder(a.semester)) || a.course.localeCompare(b.course));
  res.json({ semester: sem, sheets });
});

function sheetParams(req) {
  const semester = clean(decodeURIComponent(req.params.semester));
  const course = clean(req.params.course, 16).toUpperCase();
  if (!SEM_RE.test(semester)) throw new HttpError(400, 'Unknown semester.');
  if (!mayEdit(req, course)) throw new HttpError(404, 'Grade sheet not found.');
  return { semester, course };
}

// GET /api/results/sheets/:semester/:course
router.get('/sheets/:semester/:course', (req, res) => {
  const { semester, course } = sheetParams(req);
  const list = gradesOf(req).filter((g) => g.semester === semester && g.course === course);
  const students = semester === currentSemester(req.inst) ? studentsIn(req, course) : [];
  const ids = new Set([...students.map((s) => s.id), ...list.map((g) => g.studentId)]);
  const c = instCourses(req).find((x) => x.code === course);
  res.json({
    semester, course, title: c ? c.title : course, credits: c ? c.credits || 3 : 3,
    rows: [...ids].map((id) => {
      const s = store.userById(id) || {};
      const g = list.find((x) => x.studentId === id);
      return { studentId: id, sid: s.sid, name: s.name || 'Removed account', grade: g ? g.grade : '', status: g ? g.status : null };
    }).sort((a, b) => String(a.sid).localeCompare(String(b.sid))),
  });
});

// Checks grade rows. Each: { sid or studentId, grade (letter or marks), course?, semester?, credits?, title? }.
function checkGradeRows(req, rows, fixed) {
  const students = instUsers(req, 'student');
  const seen = new Set();
  return rows.map((r, i) => {
    const errors = [];
    const course = fixed ? fixed.course : clean(r.course, 16).toUpperCase().replace(/\s+/g, '');
    const semester = fixed ? fixed.semester : clean(r.semester);
    if (!fixed && !SEM_RE.test(semester)) errors.push('Semester must look like "Fall 2026"');
    if (!fixed && !/^[A-Z0-9][A-Z0-9-]{1,15}$/.test(course)) errors.push('Course code is missing');
    const s = r.studentId ? students.find((x) => x.id === r.studentId) : findStudent(students, r.sid);
    if (!s) errors.push(`Student "${r.sid || ''}" was not found`);
    const key = `${s && s.id}|${semester}|${course}`;
    if (s && seen.has(key)) errors.push('Listed twice');
    if (s) seen.add(key);
    const g = readGrade(req.inst, r.grade);
    if (g.error) errors.push(g.error);
    const c = instCourses(req).find((x) => x.code === course);
    const credits = r.credits !== undefined && r.credits !== '' ? Number(r.credits) : c ? c.credits || 3 : NaN;
    if (!(credits > 0 && credits <= 12)) errors.push('Credits are missing (add a Credits column)');
    return {
      line: r.line || i + 2, studentId: s && s.id, sid: s ? s.sid : r.sid, name: s ? s.name : '', course, semester,
      title: c ? c.title : clean(r.title, 90) || course, credits, grade: g.grade, point: g.point, empty: !!g.empty, errors,
    };
  });
}

function saveGrades(req, good, reason) {
  let changed = 0;
  const touched = new Set();
  const find = (r) => store.db.grades.find((x) => x.institutionId === req.inst.id && x.studentId === r.studentId && x.semester === r.semester && x.course === r.course);
  // Check first, so nothing is half saved.
  const locked = good.find((r) => { const g = find(r); return g && g.status === 'published' && (g.grade !== r.grade || g.credits !== r.credits); });
  if (locked && reason.length < 5) throw new HttpError(400, `${locked.course} ${locked.semester} is already published. Give a reason for the change.`);
  good.forEach((r) => {
    let g = find(r);
    if (g && g.grade === r.grade && g.credits === r.credits) return;
    if (!g) { g = { id: store.newId(), institutionId: req.inst.id, studentId: r.studentId, semester: r.semester, course: r.course, status: 'draft' }; store.db.grades.push(g); }
    if (g.status === 'published') touched.add(`${r.course} ${r.semester}`);
    Object.assign(g, { title: r.title, credits: r.credits, grade: r.grade, point: r.point, by: req.user.id, updatedAt: store.now() });
    changed += 1;
  });
  if (touched.size) {
    audit(req, 'Changed published grades', null, `${[...touched].join(', ')}. Reason: ${reason}`, 'results');
    dutyPeople(req.inst, 'results').filter((p) => p.id !== req.user.id).forEach((p) => notify(p.id, `${req.user.name} changed published grades (${[...touched].join(', ')}): ${reason}`, '/results'));
  }
  return changed;
}

// PUT /api/results/sheets/:semester/:course  { rows, mode: preview|save, submit?, reason? }
router.put('/sheets/:semester/:course', express.json({ limit: '2mb' }), (req, res) => {
  const fixed = sheetParams(req);
  const b = req.body || {};
  if (!Array.isArray(b.rows) || b.rows.length > 3000) throw new HttpError(400, 'Send the rows of the grade sheet.');
  const checked = checkGradeRows(req, b.rows, fixed);
  const good = checked.filter((r) => !r.errors.length && !r.empty);
  if (b.mode === 'preview') return res.json({ total: checked.length, valid: good.length, invalid: checked.filter((r) => r.errors.length).length, rows: checked.slice(0, 500) });
  const changed = saveGrades(req, good, clean(b.reason, 200));
  if (b.submit) dutyPeople(req.inst, 'results').forEach((p) => notify(p.id, `${req.user.name} submitted ${fixed.course} grades for ${fixed.semester}.`, '/results'));
  store.save();
  res.json({ saved: changed, skipped: checked.length - good.length });
});

// POST /api/results/sheets/:semester/:course/publish  The exam controller.
router.post('/sheets/:semester/:course/publish', (req, res) => {
  mustPublish(req);
  const { semester, course } = sheetParams(req);
  const drafts = gradesOf(req).filter((g) => g.semester === semester && g.course === course && g.status !== 'published');
  if (!drafts.length) throw new HttpError(400, 'There are no new grades to publish in this sheet.');
  drafts.forEach((g) => { g.status = 'published'; g.publishedAt = store.now(); });
  audit(req, 'Published grades', null, `${course}, ${semester}: ${drafts.length} student(s)`, 'results');
  drafts.forEach((g) => notify(g.studentId, `Your ${course} grade for ${semester} is published.`, '/results'));
  store.save();
  res.json({ published: drafts.length });
});

// POST /api/results/import  { rows, mode: preview|save, publish? }  The exam controller brings grades from the university's own system.
// The browser has already matched the file's columns to: sid, course, semester, grade, credits, title.
router.post('/import', express.json({ limit: '6mb' }), (req, res) => {
  mustPublish(req);
  if (!isUni(req.inst)) throw new HttpError(400, 'Schools and colleges enter marks per exam.');
  const b = req.body || {};
  if (!Array.isArray(b.rows) || !b.rows.length) throw new HttpError(400, 'The file has no rows.');
  if (b.rows.length > 20000) throw new HttpError(400, 'Import up to 20,000 rows at a time.');
  const checked = checkGradeRows(req, b.rows, null);
  const good = checked.filter((r) => !r.errors.length && !r.empty);
  if (b.mode === 'preview') return res.json({ total: checked.length, valid: good.length, invalid: checked.filter((r) => r.errors.length).length, rows: checked.filter((r) => r.errors.length).slice(0, 300) });
  const changed = saveGrades(req, good, clean(b.reason, 200) || 'Imported from the university system');
  let published = 0;
  if (b.publish === true) {
    const keys = new Set(good.map((r) => `${r.studentId}|${r.semester}|${r.course}`));
    gradesOf(req).filter((g) => g.status !== 'published' && keys.has(`${g.studentId}|${g.semester}|${g.course}`)).forEach((g) => {
      g.status = 'published'; g.publishedAt = store.now(); published += 1;
    });
  }
  audit(req, 'Imported grades', null, `${changed} row(s)${published ? `, ${published} published` : ''}`, 'results');
  store.save();
  res.json({ saved: changed, published, skipped: checked.length - good.length });
});

// A student's university record: semesters, GPA, CGPA, credits and the degree checklist.
function transcript(inst, student) {
  const mine = store.db.grades.filter((g) => g.institutionId === inst.id && g.studentId === student.id && g.status === 'published');
  const bySem = new Map();
  mine.forEach((g) => { if (!bySem.has(g.semester)) bySem.set(g.semester, []); bySem.get(g.semester).push(g); });
  const sems = [...bySem.keys()].sort((a, b) => semOrder(a).localeCompare(semOrder(b)));
  // A retaken course counts once: the latest attempt.
  const latest = new Map();
  sems.forEach((s) => bySem.get(s).forEach((g) => latest.set(g.course, g)));
  const counted = [...latest.values()].filter((g) => g.point != null);
  const gpaOf = (list) => { const cr = list.reduce((n, g) => n + g.credits, 0); return cr ? round2(list.reduce((n, g) => n + g.point * g.credits, 0) / cr) : null; };
  const fail = failGrade(inst);
  const done = counted.filter((g) => g.grade !== fail);
  const credits = done.reduce((n, g) => n + g.credits, 0);
  const req = (inst.degree || {})[student.dept] || null;
  let cgpaRunning = [];
  return {
    semesters: sems.map((s) => {
      const list = bySem.get(s);
      cgpaRunning = [...cgpaRunning.filter((g) => !list.some((x) => x.course === g.course)), ...list.filter((g) => g.point != null)];
      return {
        semester: s, gpa: gpaOf(list.filter((g) => g.point != null)), cgpa: gpaOf(cgpaRunning),
        credits: list.filter((g) => g.point != null && g.grade !== fail).reduce((n, g) => n + g.credits, 0),
        courses: list.sort((a, b) => a.course.localeCompare(b.course)).map((g) => ({ code: g.course, title: g.title, credits: g.credits, grade: g.grade, point: g.point })),
      };
    }).reverse(),
    cgpa: gpaOf(counted), creditsDone: credits,
    degree: req ? {
      totalCredits: req.totalCredits, creditsLeft: Math.max(0, req.totalCredits - credits), percent: Math.min(100, Math.round((credits / req.totalCredits) * 100)),
      required: req.required.map((code) => ({ code, done: done.some((g) => g.course === code) })),
    } : null,
  };
}

// GET /api/results/me  A student's own published results.
router.get('/me', (req, res) => {
  if (req.user.role !== 'student') throw new HttpError(403, 'This page is for students.');
  const inst = req.inst;
  if (isUni(inst)) return res.json({ mode: 'university', ...transcript(inst, req.user) });
  const exams = store.db.exams.filter((e) => e.institutionId === inst.id && e.status === 'published' && e.group === req.user.dept)
    .sort((a, b) => String(a.date).localeCompare(String(b.date)));
  const list = exams.map((e) => examResult(inst, e, req.user)).filter((r) => r.subjects.length);
  res.json({ mode: 'exams', exams: list.reverse(), trend: list.slice().reverse().map((r) => ({ name: r.name, percent: r.percent, gpa: r.gpa })) });
});

module.exports = router;
module.exports._test = { gradeFor, readGrade, transcript, examResult, currentSemester };
