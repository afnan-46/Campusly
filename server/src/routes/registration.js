// Course registration for universities.
//  Students: plan timetables in the Schedule Builder, save favourite builds, register, join waitlists, drop and swap.
//  Registrars: the central registrar office sets up terms, dates, credit limits and holds for everyone;
//  each department's registrars add courses and sections and set when their department opens.
const express = require('express');
const store = require('../store');
const { requireAuth } = require('../middleware/auth');
const { HttpError } = require('../utils/http');
const { notify } = require('../utils/notify');
const { instUsers, instUser } = require('../utils/scope');
const { audit } = require('../utils/audit');
const R = require('../utils/registration');

const router = express.Router();
router.use(requireAuth, (req, res, next) => {
  if (!req.inst || req.inst.type !== 'university') return next(new HttpError(403, 'Course registration is for universities.'));
  next();
});

const clean = (v, max = 80) => String(v == null ? '' : v).trim().replace(/\s+/g, ' ').slice(0, max);
const codeOf = (v) => clean(v, 12).toUpperCase().replace(/\s+/g, '');
const CODE_RE = /^[A-Z]{2,5}\d{2,4}[A-Z]?$/;
const fieldsError = (errs) => { if (Object.keys(errs).length) throw new HttpError(400, 'Please fix the highlighted fields.', errs); };
const dateOrNull = (v) => { if (!v) return null; const d = new Date(v); return Number.isNaN(d.getTime()) ? undefined : d.toISOString(); };

function mustStudent(req) { if (req.user.role !== 'student') throw new HttpError(403, 'Only students register for courses.'); }
function termOr404(req, id) {
  const t = id ? R.termById(req.inst, id) : R.currentTerm(req.inst);
  if (!t) throw new HttpError(404, 'There is no registration term yet. The registrar office opens one.');
  return t;
}
function sectionOr404(req, id) {
  const s = R.sectionById(req.inst, id);
  if (!s) throw new HttpError(404, 'Section not found.');
  return s;
}
const termOut = (t) => ({
  id: t.id, name: t.name, status: t.status, classesStart: t.classesStart || null, classesEnd: t.classesEnd || null,
  addDropEnds: t.addDropEnds || null, minCredits: t.minCredits, maxCredits: t.maxCredits, depts: t.depts || {},
});

// ================= Students =================

// GET /api/registration/me  Term, my window and limits, holds, my classes and waitlists, saved builds.
router.get('/me', (req, res) => {
  mustStudent(req);
  const term = R.currentTerm(req.inst);
  if (!term) return res.json({ term: null });
  const me = req.user;
  const enrolled = R.enrolledIn(req.inst, term.id, me.id);
  const waiting = R.waitlistedIn(req.inst, term.id, me.id);
  const rule = R.deptRule(term, me.dept);
  const builds = store.db.builds.filter((b) => b.termId === term.id && b.studentId === me.id)
    .map((b) => ({ ...b, sections: b.sectionIds.map((id) => R.sectionById(req.inst, id)).filter(Boolean).map((s) => R.sectionOut(req.inst, s, me.id)) }));
  res.json({
    term: termOut(term),
    window: R.windowFor(term, me.dept),
    rule: { min: rule.min, max: rule.max },
    dept: me.dept,
    holds: R.activeHolds(me).map((h) => ({ id: h.id, kind: h.kind, reason: h.reason, at: h.at })),
    credits: R.creditsTaken(req.inst, term.id, me.id),
    enrolled: enrolled.map((s) => R.sectionOut(req.inst, s, me.id)),
    waitlisted: waiting.map((s) => R.sectionOut(req.inst, s, me.id)),
    builds,
    personal: (me.personalTimes || []),
    passed: [...R.passedCodes(req.inst, me.id)],
  });
});

// GET /api/registration/courses?q=  Courses offered this term, with their sections.
router.get('/courses', (req, res) => {
  const term = termOr404(req, req.query.termId);
  const q = clean(req.query.q, 60).toLowerCase();
  const secs = R.sectionsOf(req.inst, term.id);
  const codes = [...new Set(secs.map((s) => s.code))];
  const list = codes.map((code) => {
    const c = R.catalogItem(req.inst, code) || { code, title: code, credits: 3 };
    const mine = secs.filter((s) => s.code === code);
    return {
      code, title: c.title, credits: c.credits, dept: c.dept || null, prereqs: c.prereqs || [],
      missing: req.user.role === 'student' ? R.missingPrereqs(req.inst, req.user.id, code) : [],
      sections: mine.map((s) => R.sectionOut(req.inst, s, req.user.id)),
    };
  }).filter((c) => !q || `${c.code} ${c.title} ${c.sections.map((s) => (s.faculty ? s.faculty.name : '')).join(' ')}`.toLowerCase().includes(q))
    .sort((a, b) => a.code.localeCompare(b.code));
  res.json({ term: termOut(term), courses: list });
});

const readTimes = (list) => (Array.isArray(list) ? list : []).slice(0, 12).map((t) => ({
  day: R.DAYS.includes(t.day) ? t.day : null, start: String(t.start || ''), end: String(t.end || ''), label: clean(t.label, 40),
})).filter((t) => t.day && R.TIME_RE.test(t.start) && R.TIME_RE.test(t.end) && t.start < t.end);

// POST /api/registration/generate  { codes, pinned, personal, modes, includeFull, sort }  Timetables with no clash.
router.post('/generate', (req, res) => {
  const term = termOr404(req, (req.body || {}).termId);
  const b = req.body || {};
  const codes = [...new Set((Array.isArray(b.codes) ? b.codes : []).map(codeOf))].slice(0, 9);
  if (!codes.length) throw new HttpError(400, 'Add at least one course first.');
  const modes = (Array.isArray(b.modes) ? b.modes : R.MODES).filter((m) => R.MODES.includes(m));
  const personal = readTimes(b.personal);
  const out = R.buildOptions(req.inst, term, codes, {
    pinned: Array.isArray(b.pinned) ? b.pinned.map(String) : [], personal, modes: modes.length ? modes : R.MODES,
    includeFull: !!b.includeFull, sort: ['days', 'late', 'early'].includes(b.sort) ? b.sort : 'days',
  });
  res.json({
    total: out.total, missing: out.missing,
    options: out.options.map((o) => ({ days: o.days, start: o.start, end: o.end, credits: o.sections.reduce((n, s) => n + R.creditsOf(req.inst, s), 0), sections: o.sections.map((s) => R.sectionOut(req.inst, s, req.user.id)) })),
  });
});

// PUT /api/registration/personal  { personal }  Times the student is busy (job, travel). Classes are never placed there.
router.put('/personal', (req, res) => {
  mustStudent(req);
  req.user.personalTimes = readTimes((req.body || {}).personal);
  store.save();
  res.json({ personal: req.user.personalTimes });
});

// POST /api/registration/builds  { name, sectionIds }  Save a favourite build (at most 5 a term).
router.post('/builds', (req, res) => {
  mustStudent(req);
  const term = termOr404(req);
  const b = req.body || {};
  const ids = [...new Set((Array.isArray(b.sectionIds) ? b.sectionIds : []).map(String))].filter((id) => {
    const s = R.sectionById(req.inst, id);
    return s && s.termId === term.id;
  }).slice(0, 9);
  if (!ids.length) throw new HttpError(400, 'Pick a timetable to save first.');
  const mine = store.db.builds.filter((x) => x.termId === term.id && x.studentId === req.user.id);
  if (mine.length >= 5) throw new HttpError(400, 'You can keep 5 favourite builds. Delete one first.');
  const build = { id: store.newId(), institutionId: req.inst.id, termId: term.id, studentId: req.user.id, name: clean(b.name, 30) || `Build ${String.fromCharCode(65 + mine.length)}`, sectionIds: ids, createdAt: store.now() };
  store.db.builds.push(build);
  store.save();
  res.status(201).json({ build });
});

// DELETE /api/registration/builds/:id
router.delete('/builds/:id', (req, res) => {
  const b = store.db.builds.find((x) => x.id === req.params.id && x.studentId === req.user.id);
  if (!b) throw new HttpError(404, 'Build not found.');
  store.db.builds = store.db.builds.filter((x) => x !== b);
  store.save();
  res.json({ ok: true });
});

const meOut = (req) => {
  const term = R.currentTerm(req.inst);
  return { enrolled: R.enrolledIn(req.inst, term.id, req.user.id).map((s) => R.sectionOut(req.inst, s, req.user.id)), credits: R.creditsTaken(req.inst, term.id, req.user.id) };
};

// POST /api/registration/enroll  { sectionIds, waitlist }  Register a whole build at once: all or nothing.
router.post('/enroll', (req, res) => {
  mustStudent(req);
  const term = termOr404(req);
  const b = req.body || {};
  const adds = [...new Set((Array.isArray(b.sectionIds) ? b.sectionIds : []).map(String))].map((id) => R.sectionById(req.inst, id))
    .filter((s) => s && s.termId === term.id && !(s.enrolled || []).includes(req.user.id));
  if (!adds.length) throw new HttpError(400, 'Choose at least one section you are not already registered for.');
  const keep = R.enrolledIn(req.inst, term.id, req.user.id);
  const problems = R.problemsFor(req.inst, term, req.user, adds, keep, { waitlist: !!b.waitlist });
  if (problems.length) throw new HttpError(400, problems[0], { problems });
  const registered = [];
  const waitlisted = [];
  adds.forEach((s) => {
    s.waitlist = (s.waitlist || []).filter((id) => id !== req.user.id);
    if (R.isFull(s)) { s.waitlist.push(req.user.id); waitlisted.push(`${s.code} (waitlist position ${s.waitlist.length})`); } else { s.enrolled = [...(s.enrolled || []), req.user.id]; registered.push(s.code); }
  });
  const credits = R.creditsTaken(req.inst, term.id, req.user.id);
  const rule = R.deptRule(term, req.user.dept);
  notify(req.user.id, `Registered for ${registered.join(', ') || 'no new courses'}${waitlisted.length ? `. Waitlist: ${waitlisted.join(', ')}` : ''}.`, '/registration');
  store.save();
  res.json({
    ...meOut(req), registered, waitlisted,
    warning: credits < rule.min ? `You have ${credits} credits. Your department needs at least ${rule.min} before add/drop ends.` : '',
  });
});

function mustBeInAddDrop(req, term) {
  const w = R.windowFor(term, req.user.dept);
  if (!w.open) throw new HttpError(400, w.reason);
}

// POST /api/registration/drop  { sectionId }
router.post('/drop', (req, res) => {
  mustStudent(req);
  const term = termOr404(req);
  mustBeInAddDrop(req, term);
  const s = sectionOr404(req, (req.body || {}).sectionId);
  if (!(s.enrolled || []).includes(req.user.id)) throw new HttpError(400, 'You are not registered for this section.');
  const rule = R.deptRule(term, req.user.dept);
  const after = R.creditsTaken(req.inst, term.id, req.user.id) - R.creditsOf(req.inst, s);
  if (after > 0 && after < rule.min) throw new HttpError(400, `Dropping leaves you with ${after} credits, below the minimum of ${rule.min}. Add another course first, or use Swap.`);
  s.enrolled = s.enrolled.filter((id) => id !== req.user.id);
  const moved = R.fillFromWaitlist(req.inst, term, s);
  moved.forEach((id) => notify(id, `A seat opened: you are now registered for ${s.code} section ${s.sec}.`, '/registration', { sms: `Campusly: you got a seat in ${s.code} section ${s.sec}.` }));
  store.save();
  res.json(meOut(req));
});

// POST /api/registration/swap  { fromSectionId, toSectionId }  Change section (or course) without losing the old seat first.
router.post('/swap', (req, res) => {
  mustStudent(req);
  const term = termOr404(req);
  mustBeInAddDrop(req, term);
  const b = req.body || {};
  const from = sectionOr404(req, b.fromSectionId);
  const to = sectionOr404(req, b.toSectionId);
  if (!(from.enrolled || []).includes(req.user.id)) throw new HttpError(400, 'You are not registered for the section you want to leave.');
  if (R.isFull(to)) throw new HttpError(400, `${to.code} section ${to.sec} is full. Your seat in ${from.code} is kept.`);
  const keep = R.enrolledIn(req.inst, term.id, req.user.id).filter((s) => s !== from);
  const problems = R.problemsFor(req.inst, term, req.user, [to], keep);
  if (problems.length) throw new HttpError(400, `${problems[0]} Your seat in ${from.code} is kept.`, { problems });
  from.enrolled = from.enrolled.filter((id) => id !== req.user.id);
  to.enrolled = [...(to.enrolled || []), req.user.id];
  to.waitlist = (to.waitlist || []).filter((id) => id !== req.user.id);
  const moved = R.fillFromWaitlist(req.inst, term, from);
  moved.forEach((id) => notify(id, `A seat opened: you are now registered for ${from.code} section ${from.sec}.`, '/registration'));
  store.save();
  res.json(meOut(req));
});

// POST /api/registration/waitlist/leave  { sectionId }
router.post('/waitlist/leave', (req, res) => {
  mustStudent(req);
  const s = sectionOr404(req, (req.body || {}).sectionId);
  s.waitlist = (s.waitlist || []).filter((id) => id !== req.user.id);
  store.save();
  res.json({ ok: true });
});

// ================= Registrars =================

function mustRegistrar(req) {
  const depts = R.registrarDepts(req.user, req.inst);
  if (!depts.length) throw new HttpError(403, 'Only registrars can do this.');
  return depts;
}
function mustCentral(req) { if (!R.isCentralRegistrar(req.user, req.inst)) throw new HttpError(403, 'Only the central registrar office can do this.'); }
function mustDept(req, dept) {
  if (!R.registrarDepts(req.user, req.inst).includes(dept)) throw new HttpError(403, `You are not a registrar for ${dept}.`);
}

// GET /api/registration/admin/overview  Terms, my departments, and who the department registrars are.
router.get('/admin/overview', (req, res) => {
  const depts = mustRegistrar(req);
  const people = instUsers(req).filter((u) => ['faculty', 'staff'].includes(u.role) && (u.status || 'active') === 'active');
  res.json({
    central: R.isCentralRegistrar(req.user, req.inst),
    depts, allDepts: req.inst.groups,
    terms: R.instTerms(req.inst).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))).map(termOut),
    current: (R.currentTerm(req.inst) || {}).id || null,
    deptRegistrars: Object.fromEntries(req.inst.groups.map((d) => [d, ((req.inst.deptRegistrars || {})[d] || []).map((id) => store.userById(id)).filter(Boolean).map((u) => ({ id: u.id, name: u.name, role: u.role }))])),
    people: people.map((u) => ({ id: u.id, name: u.name, role: u.role, dept: u.dept || u.office || '' })),
  });
});

// PUT /api/registration/admin/dept-registrars  { dept, userIds }  Central registrar or admin.
router.put('/admin/dept-registrars', (req, res) => {
  mustCentral(req);
  const b = req.body || {};
  if (!req.inst.groups.includes(b.dept)) throw new HttpError(400, 'Choose a department.');
  const ids = [...new Set((Array.isArray(b.userIds) ? b.userIds : []).map(String))].filter((id) => {
    const u = instUser(req, id);
    return u && ['faculty', 'staff'].includes(u.role);
  }).slice(0, 10);
  req.inst.deptRegistrars = { ...(req.inst.deptRegistrars || {}), [b.dept]: ids };
  ids.forEach((id) => notify(id, `You are now a registrar for ${b.dept}: you add its courses and sections and set when it opens for registration.`, '/registrar'));
  audit(req, 'dept-registrars', { id: b.dept, name: b.dept }, `${ids.length} registrar(s)`, 'registration');
  store.save();
  res.json({ ok: true });
});

function readTerm(b, errs, existing = {}) {
  const t = {
    name: clean(b.name ?? existing.name, 40),
    classesStart: dateOrNull(b.classesStart ?? existing.classesStart),
    classesEnd: dateOrNull(b.classesEnd ?? existing.classesEnd),
    addDropEnds: dateOrNull(b.addDropEnds ?? existing.addDropEnds),
    minCredits: Number(b.minCredits ?? existing.minCredits),
    maxCredits: Number(b.maxCredits ?? existing.maxCredits),
  };
  if (t.name.length < 3) errs.name = 'Name the term, for example Spring 2027.';
  if (!t.addDropEnds) errs.addDropEnds = 'Choose the last day of add/drop.';
  if (t.classesStart === undefined) errs.classesStart = 'Enter a valid date.';
  if (t.classesEnd === undefined) errs.classesEnd = 'Enter a valid date.';
  if (!(t.minCredits >= 0 && t.minCredits <= 30)) errs.minCredits = 'Enter the minimum credits (0 to 30).';
  if (!(t.maxCredits >= 1 && t.maxCredits <= 30)) errs.maxCredits = 'Enter the maximum credits (1 to 30).';
  else if (t.maxCredits < t.minCredits) errs.maxCredits = 'The maximum must be at least the minimum.';
  return t;
}

// POST /api/registration/admin/terms  Central registrar.
router.post('/admin/terms', (req, res) => {
  mustCentral(req);
  const errs = {};
  const t = readTerm(req.body || {}, errs);
  if (R.instTerms(req.inst).some((x) => x.name.toLowerCase() === t.name.toLowerCase())) errs.name = 'A term with this name already exists.';
  fieldsError(errs);
  const term = { id: store.newId(), institutionId: req.inst.id, ...t, status: 'planning', depts: {}, createdAt: store.now() };
  store.db.terms.push(term);
  audit(req, 'term-create', { id: term.id, name: term.name }, '', 'registration');
  store.save();
  res.status(201).json({ term: termOut(term) });
});

// PATCH /api/registration/admin/terms/:id  { ...fields, status }  Central registrar.
router.patch('/admin/terms/:id', (req, res) => {
  mustCentral(req);
  const term = termOr404(req, req.params.id);
  const b = req.body || {};
  const errs = {};
  const t = readTerm(b, errs, term);
  if (b.status !== undefined && !['planning', 'open', 'closed'].includes(b.status)) errs.status = 'Choose planning, open or closed.';
  fieldsError(errs);
  if (b.status === 'open') R.instTerms(req.inst).forEach((x) => { if (x !== term && x.status === 'open') x.status = 'closed'; });
  Object.assign(term, t, b.status ? { status: b.status } : {});
  audit(req, 'term-update', { id: term.id, name: term.name }, b.status ? `status ${b.status}` : '', 'registration');
  store.save();
  res.json({ term: termOut(term) });
});

// PATCH /api/registration/admin/terms/:id/depts/:dept  { opensAt, min, max }  That department's registrar or the central office.
router.patch('/admin/terms/:id/depts/:dept', (req, res) => {
  const term = termOr404(req, req.params.id);
  const dept = req.params.dept;
  mustDept(req, dept);
  const b = req.body || {};
  const errs = {};
  const opensAt = dateOrNull(b.opensAt);
  if (opensAt === undefined || !opensAt) errs.opensAt = 'Choose the date and time your department opens.';
  else if (term.addDropEnds && new Date(opensAt) > new Date(term.addDropEnds)) errs.opensAt = 'It must open before add/drop ends.';
  const min = b.min === '' || b.min == null ? term.minCredits : Number(b.min);
  const max = b.max === '' || b.max == null ? term.maxCredits : Number(b.max);
  if (!(min >= 0 && min <= 30)) errs.min = 'Enter 0 to 30.';
  if (!(max >= 1 && max <= 30) || max < min) errs.max = 'Enter a maximum at least as big as the minimum.';
  fieldsError(errs);
  term.depts = { ...(term.depts || {}), [dept]: { opensAt, min, max } };
  audit(req, 'dept-window', { id: term.id, name: `${term.name} ${dept}` }, `opens ${opensAt}, ${min}-${max} credits`, 'registration');
  store.save();
  res.json({ term: termOut(term) });
});

// ---- Course catalog ----

// GET /api/registration/admin/catalog?dept=
router.get('/admin/catalog', (req, res) => {
  const depts = mustRegistrar(req);
  const dept = req.query.dept;
  res.json({ catalog: R.catalogOf(req.inst).filter((c) => (!dept || c.dept === dept)).sort((a, b) => a.code.localeCompare(b.code)), depts });
});

function readCourse(req, b, errs, existing) {
  const c = {
    code: existing ? existing.code : codeOf(b.code), title: clean(b.title ?? existing?.title, 90),
    credits: Number(b.credits ?? existing?.credits), dept: existing ? existing.dept : b.dept,
    prereqs: [...new Set((Array.isArray(b.prereqs) ? b.prereqs : String(b.prereqs ?? (existing ? existing.prereqs.join(',') : '')).split(','))
      .map(codeOf).filter(Boolean))].slice(0, 6),
    description: clean(b.description ?? existing?.description, 400),
  };
  if (!existing && !CODE_RE.test(c.code)) errs.code = 'Enter a course code like CSE345.';
  else if (!existing && R.catalogItem(req.inst, c.code)) errs.code = 'This course is already in the catalog.';
  if (c.title.length < 3) errs.title = 'Enter the course title.';
  if (!(c.credits > 0 && c.credits <= 6)) errs.credits = 'Enter the credits (for example 3).';
  if (!req.inst.groups.includes(c.dept)) errs.dept = 'Choose a department.';
  const bad = c.prereqs.find((p) => !CODE_RE.test(p) || p === c.code);
  if (bad) errs.prereqs = `"${bad}" is not a valid prerequisite code.`;
  return c;
}

// POST /api/registration/admin/catalog  { code, title, credits, dept, prereqs }
router.post('/admin/catalog', (req, res) => {
  const errs = {};
  const c = readCourse(req, req.body || {}, errs);
  fieldsError(errs);
  mustDept(req, c.dept);
  const item = { id: store.newId(), institutionId: req.inst.id, ...c, createdAt: store.now() };
  store.db.catalog.push(item);
  store.save();
  res.status(201).json({ course: item });
});

// PATCH /api/registration/admin/catalog/:id
router.patch('/admin/catalog/:id', (req, res) => {
  const item = R.catalogOf(req.inst).find((c) => c.id === req.params.id);
  if (!item) throw new HttpError(404, 'Course not found.');
  mustDept(req, item.dept);
  const errs = {};
  const c = readCourse(req, req.body || {}, errs, item);
  fieldsError(errs);
  Object.assign(item, { title: c.title, credits: c.credits, prereqs: c.prereqs, description: c.description });
  store.save();
  res.json({ course: item });
});

// ---- Sections ----

function readMeetings(list, errs) {
  const out = (Array.isArray(list) ? list : []).slice(0, 6).map((m) => ({ day: m.day, start: String(m.start || ''), end: String(m.end || '') }));
  if (out.some((m) => !R.DAYS.includes(m.day) || !R.TIME_RE.test(m.start) || !R.TIME_RE.test(m.end) || m.start >= m.end)) errs.meetings = 'Each class time needs a day, a start and a later end time.';
  return out;
}

// GET /api/registration/admin/sections?termId=&dept=
router.get('/admin/sections', (req, res) => {
  const depts = mustRegistrar(req);
  const term = termOr404(req, req.query.termId);
  const dept = req.query.dept && depts.includes(req.query.dept) ? req.query.dept : null;
  const list = R.sectionsOf(req.inst, term.id).filter((s) => {
    const c = R.catalogItem(req.inst, s.code);
    const d = c ? c.dept : null;
    return dept ? d === dept : depts.includes(d);
  }).sort((a, b) => a.code.localeCompare(b.code) || String(a.sec).localeCompare(String(b.sec), undefined, { numeric: true }));
  const faculty = instUsers(req, 'faculty').filter((u) => (u.status || 'active') === 'active').map((u) => ({ id: u.id, name: u.name, dept: u.dept || '' }));
  res.json({ term: termOut(term), sections: list.map((s) => R.sectionOut(req.inst, s)), faculty, depts });
});

// POST /api/registration/admin/sections  { termId, code, sec, facultyId, meetings, room, mode, seats, restrictDept }
router.post('/admin/sections', (req, res) => {
  const b = req.body || {};
  const term = termOr404(req, b.termId);
  const c = R.catalogItem(req.inst, codeOf(b.code));
  if (!c) throw new HttpError(400, 'Add the course to the catalog first.', { code: 'This course is not in the catalog.' });
  mustDept(req, c.dept);
  const errs = {};
  const sec = clean(b.sec, 4) || String(R.sectionsOf(req.inst, term.id).filter((s) => s.code === c.code).length + 1);
  if (R.sectionsOf(req.inst, term.id).some((s) => s.code === c.code && s.sec === sec)) errs.sec = `Section ${sec} of ${c.code} already exists.`;
  const meetings = readMeetings(b.meetings, errs);
  if (!meetings.length) errs.meetings = 'Add at least one class time.';
  const seats = Math.round(Number(b.seats));
  if (!(seats >= 1 && seats <= 500)) errs.seats = 'Enter the number of seats.';
  const mode = R.MODES.includes(b.mode) ? b.mode : 'in_person';
  const f = b.facultyId ? instUser(req, b.facultyId) : null;
  if (b.facultyId && (!f || f.role !== 'faculty')) errs.facultyId = 'Choose a teacher.';
  if (b.restrictDept && !req.inst.groups.includes(b.restrictDept)) errs.restrictDept = 'Choose a department.';
  fieldsError(errs);
  if (f && meetings.length) {
    const busy = R.sectionsOf(req.inst, term.id).find((s) => s.facultyId === f.id && R.sectionsClash(s, { meetings }));
    if (busy) throw new HttpError(400, `${f.name} already teaches ${busy.code} section ${busy.sec} at that time.`, { facultyId: 'This teacher is busy then.' });
  }
  const s = {
    id: store.newId(), institutionId: req.inst.id, termId: term.id, code: c.code, sec, facultyId: f ? f.id : null, meetings,
    room: clean(b.room, 40), mode, seats, restrictDept: b.restrictDept || null, enrolled: [], waitlist: [], createdAt: store.now(),
  };
  store.db.sections.push(s);
  store.save();
  res.status(201).json({ section: R.sectionOut(req.inst, s) });
});

// PATCH /api/registration/admin/sections/:id  { facultyId, meetings, room, mode, seats, restrictDept }
router.patch('/admin/sections/:id', (req, res) => {
  const s = sectionOr404(req, req.params.id);
  const c = R.catalogItem(req.inst, s.code);
  mustDept(req, c ? c.dept : null);
  const b = req.body || {};
  const errs = {};
  const next = { ...s };
  if (b.meetings !== undefined) next.meetings = readMeetings(b.meetings, errs);
  if (b.seats !== undefined) {
    next.seats = Math.round(Number(b.seats));
    if (!(next.seats >= 1 && next.seats <= 500)) errs.seats = 'Enter the number of seats.';
    else if (next.seats < (s.enrolled || []).length) errs.seats = `${s.enrolled.length} students are already registered. Move some first.`;
  }
  if (b.mode !== undefined) next.mode = R.MODES.includes(b.mode) ? b.mode : s.mode;
  if (b.room !== undefined) next.room = clean(b.room, 40);
  if (b.restrictDept !== undefined) next.restrictDept = b.restrictDept && req.inst.groups.includes(b.restrictDept) ? b.restrictDept : null;
  if (b.facultyId !== undefined) {
    const f = b.facultyId ? instUser(req, b.facultyId) : null;
    if (b.facultyId && (!f || f.role !== 'faculty')) errs.facultyId = 'Choose a teacher.';
    next.facultyId = f ? f.id : null;
  }
  fieldsError(errs);
  Object.assign(s, next);
  const term = R.termById(req.inst, s.termId);
  const moved = term ? R.fillFromWaitlist(req.inst, term, s) : [];
  moved.forEach((id) => notify(id, `A seat opened: you are now registered for ${s.code} section ${s.sec}.`, '/registration'));
  store.save();
  res.json({ section: R.sectionOut(req.inst, s) });
});

// DELETE /api/registration/admin/sections/:id  Only an empty section.
router.delete('/admin/sections/:id', (req, res) => {
  const s = sectionOr404(req, req.params.id);
  const c = R.catalogItem(req.inst, s.code);
  mustDept(req, c ? c.dept : null);
  if ((s.enrolled || []).length || (s.waitlist || []).length) throw new HttpError(400, 'Students are registered or waiting. Move them to another section first.');
  store.db.sections = store.db.sections.filter((x) => x !== s);
  store.db.builds.forEach((bd) => { bd.sectionIds = bd.sectionIds.filter((id) => id !== s.id); });
  store.save();
  res.json({ ok: true });
});

const studentOut = (u) => ({ id: u.id, name: u.name, sid: u.sid, dept: u.dept });

// GET /api/registration/admin/sections/:id/students
router.get('/admin/sections/:id/students', (req, res) => {
  const s = sectionOr404(req, req.params.id);
  const c = R.catalogItem(req.inst, s.code);
  mustDept(req, c ? c.dept : null);
  const out = (ids) => ids.map((id) => store.userById(id)).filter(Boolean).map(studentOut);
  res.json({ section: R.sectionOut(req.inst, s), enrolled: out(s.enrolled || []), waitlist: out(s.waitlist || []) });
});

const findStudent = (req, key) => {
  const k = clean(key, 60).toLowerCase();
  return instUsers(req, 'student').find((u) => u.id === key || String(u.sid || '').toLowerCase() === k || String(u.email || '').toLowerCase() === k) || null;
};

// POST /api/registration/admin/sections/:id/add  { student, force }  Registrar override: seat, prerequisite or a closed window.
router.post('/admin/sections/:id/add', (req, res) => {
  const s = sectionOr404(req, req.params.id);
  const c = R.catalogItem(req.inst, s.code);
  mustDept(req, c ? c.dept : null);
  const b = req.body || {};
  const st = findStudent(req, b.student);
  if (!st) throw new HttpError(400, 'No student with that ID or email.', { student: 'Not found.' });
  if ((s.enrolled || []).includes(st.id)) throw new HttpError(400, `${st.name} is already in this section.`);
  const term = R.termById(req.inst, s.termId);
  const keep = R.enrolledIn(req.inst, term.id, st.id);
  const problems = R.problemsFor(req.inst, term, st, [s], keep, { force: true });
  if (problems.length) throw new HttpError(400, problems[0], { problems });
  s.waitlist = (s.waitlist || []).filter((id) => id !== st.id);
  s.enrolled = [...(s.enrolled || []), st.id];
  notify(st.id, `The registrar added you to ${s.code} section ${s.sec}.`, '/registration');
  audit(req, 'section-add', st, `${s.code}.${s.sec}`, 'registration');
  store.save();
  res.json({ section: R.sectionOut(req.inst, s) });
});

// POST /api/registration/admin/sections/:id/remove  { studentId }
router.post('/admin/sections/:id/remove', (req, res) => {
  const s = sectionOr404(req, req.params.id);
  const c = R.catalogItem(req.inst, s.code);
  mustDept(req, c ? c.dept : null);
  const id = String((req.body || {}).studentId || '');
  const st = instUser(req, id);
  if (!st) throw new HttpError(404, 'Student not found.');
  s.enrolled = (s.enrolled || []).filter((x) => x !== id);
  s.waitlist = (s.waitlist || []).filter((x) => x !== id);
  const term = R.termById(req.inst, s.termId);
  R.fillFromWaitlist(req.inst, term, s).forEach((x) => notify(x, `A seat opened: you are now registered for ${s.code} section ${s.sec}.`, '/registration'));
  notify(st.id, `The registrar removed you from ${s.code} section ${s.sec}.`, '/registration');
  audit(req, 'section-remove', st, `${s.code}.${s.sec}`, 'registration');
  store.save();
  res.json({ section: R.sectionOut(req.inst, s) });
});

// POST /api/registration/admin/sections/:id/move  { studentId, toSectionId }  Move a student to another section of the same course.
router.post('/admin/sections/:id/move', (req, res) => {
  const s = sectionOr404(req, req.params.id);
  const c = R.catalogItem(req.inst, s.code);
  mustDept(req, c ? c.dept : null);
  const b = req.body || {};
  const to = sectionOr404(req, b.toSectionId);
  const st = instUser(req, String(b.studentId || ''));
  if (!st || !(s.enrolled || []).includes(st.id)) throw new HttpError(400, 'That student is not in this section.');
  if (to.code !== s.code || to.termId !== s.termId) throw new HttpError(400, 'Choose another section of the same course.');
  const term = R.termById(req.inst, s.termId);
  const keep = R.enrolledIn(req.inst, term.id, st.id).filter((x) => x !== s);
  const clash = keep.find((x) => R.sectionsClash(x, to));
  if (clash) throw new HttpError(400, `Section ${to.sec} clashes with ${st.name}'s ${clash.code}.`);
  s.enrolled = s.enrolled.filter((x) => x !== st.id);
  to.enrolled = [...(to.enrolled || []), st.id];
  R.fillFromWaitlist(req.inst, term, s);
  notify(st.id, `The registrar moved you from ${s.code} section ${s.sec} to section ${to.sec}.`, '/registration');
  audit(req, 'section-move', st, `${s.code} ${s.sec} -> ${to.sec}`, 'registration');
  store.save();
  res.json({ section: R.sectionOut(req.inst, s) });
});

// ---- Registration holds (central registrar office) ----

const HOLD_KINDS = { fees: 'Unpaid fees', advising: 'Meet your advisor', documents: 'Missing documents', conduct: 'Disciplinary', other: 'Other' };

// GET /api/registration/admin/holds
router.get('/admin/holds', (req, res) => {
  mustCentral(req);
  const list = instUsers(req, 'student').filter((u) => R.activeHolds(u).length)
    .flatMap((u) => R.activeHolds(u).map((h) => ({ ...h, kindLabel: HOLD_KINDS[h.kind] || h.kind, student: studentOut(u) })));
  res.json({ holds: list, kinds: HOLD_KINDS });
});

// POST /api/registration/admin/holds  { student, kind, reason }
router.post('/admin/holds', (req, res) => {
  mustCentral(req);
  const b = req.body || {};
  const st = findStudent(req, b.student);
  const errs = {};
  if (!st) errs.student = 'No student with that ID or email.';
  if (!HOLD_KINDS[b.kind]) errs.kind = 'Choose the kind of hold.';
  const reason = clean(b.reason, 200);
  if (reason.length < 5) errs.reason = 'Tell the student what to do to clear it.';
  fieldsError(errs);
  st.regHolds = [...(st.regHolds || []), { id: store.newId(), kind: b.kind, reason, by: req.user.name, at: store.now() }];
  notify(st.id, `A hold was placed on your registration: ${reason}`, '/registration', { sms: `Campusly: registration hold. ${reason}`.slice(0, 150) });
  audit(req, 'reg-hold', st, reason, 'registration');
  store.save();
  res.status(201).json({ ok: true });
});

// POST /api/registration/admin/holds/:studentId/:holdId/lift
router.post('/admin/holds/:studentId/:holdId/lift', (req, res) => {
  mustCentral(req);
  const st = instUser(req, req.params.studentId);
  const h = st && (st.regHolds || []).find((x) => x.id === req.params.holdId && !x.liftedAt);
  if (!h) throw new HttpError(404, 'Hold not found.');
  Object.assign(h, { liftedAt: store.now(), liftedBy: req.user.name });
  notify(st.id, 'The hold on your registration was lifted. You can register now.', '/registration');
  audit(req, 'reg-hold-lift', st, h.reason, 'registration');
  store.save();
  res.json({ ok: true });
});

module.exports = router;
