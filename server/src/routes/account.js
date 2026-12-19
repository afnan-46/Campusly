// Account Center for university students: one place for tasks and holds, registration, degree audit,
// grades and advisors. Registrars keep each department's degree program (requirement blocks) here too.
const express = require('express');
const store = require('../store');
const { requireAuth } = require('../middleware/auth');
const { HttpError } = require('../utils/http');
const { audit: auditLog } = require('../utils/audit');
const R = require('../utils/registration');
const { audit, programFor } = require('../utils/degreeAudit');

const router = express.Router();
router.use(requireAuth, (req, res, next) => {
  if (!req.inst || req.inst.type !== 'university') return next(new HttpError(403, 'The Account Center is for universities.'));
  next();
});
const clean = (v, max = 80) => String(v == null ? '' : v).trim().replace(/\s+/g, ' ').slice(0, max);
const day = (iso) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'Asia/Dhaka' });
const mustStudent = (req) => { if (req.user.role !== 'student') throw new HttpError(403, 'This page is for students.'); };

function tasksFor(inst, u) {
  const tasks = [];
  const term = R.currentTerm(inst);
  R.activeHolds(u).forEach((h) => tasks.push({ kind: 'hold', urgent: true, text: h.reason, sub: 'Registration hold: you cannot register until it is lifted.', link: '/registration' }));
  (u.messageHolds || []).forEach(() => tasks.push({ kind: 'hold', text: 'A teacher has paused your messages to them.', sub: 'Student Welfare can help you sort it out.', link: '/messages' }));
  if (term) {
    const w = R.windowFor(term, u.dept);
    const rule = R.deptRule(term, u.dept);
    const cr = R.creditsTaken(inst, term.id, u.id);
    if (!w.open && w.opensAt && new Date(w.opensAt) > new Date()) tasks.push({ kind: 'date', text: `${term.name} registration opens ${day(w.opensAt)}`, sub: 'Plan your timetable in the Schedule Builder now.', link: '/registration', at: w.opensAt });
    if (w.open && cr < rule.min) tasks.push({ kind: 'todo', urgent: true, text: `Register at least ${rule.min} credits for ${term.name}`, sub: `You have ${cr}. Add/drop ends ${day(term.addDropEnds)}.`, link: '/registration', at: term.addDropEnds });
    R.waitlistedIn(inst, term.id, u.id).forEach((s) => tasks.push({ kind: 'info', text: `Waitlist for ${s.code} section ${s.sec}: position ${s.waitlist.indexOf(u.id) + 1}`, sub: 'You get the seat automatically if one opens.', link: '/registration' }));
  }
  const fees = store.db.fees.filter((f) => f.institutionId === inst.id && f.studentId === u.id);
  const owed = fees.reduce((n, f) => n + Math.max(0, f.amount - (f.waived || 0) - (f.payments || []).reduce((k, p) => k + p.amount, 0)), 0);
  if (owed > 0) tasks.push({ kind: 'todo', urgent: fees.some((f) => f.dueDate < new Date().toISOString().slice(0, 10) && f.amount - (f.waived || 0) > (f.payments || []).reduce((k, p) => k + p.amount, 0)), text: `Fees due: ৳${owed.toLocaleString('en-IN')}`, sub: 'See your Financial Account.', link: '/fees' });
  if (!u.email) tasks.push({ kind: 'todo', text: 'Add your email address', sub: 'You need it to reset your password.', link: '/settings' });
  return tasks;
}

// GET /api/account/center  Everything on the Account Center home.
router.get('/center', (req, res) => {
  mustStudent(req);
  const u = req.user;
  const inst = req.inst;
  const term = R.currentTerm(inst);
  const a = audit(inst, u);
  const adv = u.advisorId ? store.userById(u.advisorId) : null;
  const enrolled = term ? R.enrolledIn(inst, term.id, u.id) : [];
  res.json({
    profile: { name: u.name, sid: u.sid, dept: u.dept, email: u.email || '', phone: u.phone || '' },
    tasks: tasksFor(inst, u),
    registration: term ? {
      term: term.name, window: R.windowFor(term, u.dept), rule: R.deptRule(term, u.dept),
      credits: R.creditsTaken(inst, term.id, u.id), classes: enrolled.map((s) => R.sectionOut(inst, s, u.id)),
    } : null,
    audit: { program: a.program, percent: a.percent, creditsDone: a.creditsDone, creditsLeft: a.creditsLeft, cgpa: a.cgpa, inProgress: a.inProgress, blocksDone: a.blocks.filter((b) => b.status === 'done').length, blocks: a.blocks.length },
    advisor: adv ? { id: adv.id, name: adv.name, title: adv.title || '', room: adv.room || '', email: adv.email || '' } : null,
  });
});

// GET /api/account/audit?dept=  Degree audit; another department's program is a What-If.
router.get('/audit', (req, res) => {
  mustStudent(req);
  const dept = req.query.dept && req.inst.groups.includes(req.query.dept) ? req.query.dept : req.user.dept;
  const programs = req.inst.groups.filter((g) => programFor(req.inst, g)).map((g) => ({ dept: g, name: programFor(req.inst, g).name }));
  res.json({ ...audit(req.inst, req.user, dept), whatIf: dept !== req.user.dept, myDept: req.user.dept, programs });
});

// ---- Programs (registrars) ----
function mustRegistrarFor(req, dept) {
  if (!R.registrarDepts(req.user, req.inst).includes(dept)) throw new HttpError(403, `Only the registrar office or ${dept}'s registrar can change its program.`);
}

// GET /api/account/programs
router.get('/programs', (req, res) => {
  const depts = R.registrarDepts(req.user, req.inst);
  if (!depts.length) throw new HttpError(403, 'Only registrars can see this.');
  res.json({ depts, programs: Object.fromEntries(depts.map((d) => [d, programFor(req.inst, d)])) });
});

// PUT /api/account/programs/:dept  { name, totalCredits, minCgpa, blocks: [{ name, kind, credits, courses }] }
router.put('/programs/:dept', (req, res) => {
  const dept = req.params.dept;
  if (!req.inst.groups.includes(dept)) throw new HttpError(404, 'Department not found.');
  mustRegistrarFor(req, dept);
  const b = req.body || {};
  const errs = {};
  const name = clean(b.name, 80);
  const totalCredits = Number(b.totalCredits);
  const minCgpa = b.minCgpa === '' || b.minCgpa == null ? 0 : Number(b.minCgpa);
  if (name.length < 3) errs.name = 'Name the degree, for example B.Sc. in CSE.';
  if (!(totalCredits > 0 && totalCredits <= 300)) errs.totalCredits = 'Enter the total credits for the degree.';
  if (!(minCgpa >= 0 && minCgpa <= 5)) errs.minCgpa = 'Enter a CGPA between 0 and 5.';
  const blocks = (Array.isArray(b.blocks) ? b.blocks : []).slice(0, 20).map((x, i) => ({
    id: clean(x.id, 20) || `b${i + 1}`, name: clean(x.name, 60), kind: x.kind === 'choose' ? 'choose' : 'all',
    credits: x.kind === 'choose' ? Number(x.credits) : undefined,
    courses: [...new Set((Array.isArray(x.courses) ? x.courses : String(x.courses || '').split(',')).map((c) => clean(c, 12).toUpperCase().replace(/\s+/g, '')).filter(Boolean))].slice(0, 60),
  }));
  blocks.forEach((x, i) => {
    if (x.name.length < 2) errs[`blocks.${i}`] = 'Name every requirement block.';
    else if (!x.courses.length) errs[`blocks.${i}`] = `Add courses to "${x.name}".`;
    else if (x.kind === 'choose' && !(x.credits > 0 && x.credits <= 120)) errs[`blocks.${i}`] = `Say how many credits to choose in "${x.name}".`;
  });
  if (!blocks.length) errs.blocks = 'Add at least one requirement block.';
  if (Object.keys(errs).length) throw new HttpError(400, Object.values(errs)[0], errs);
  req.inst.programs = { ...(req.inst.programs || {}), [dept]: { name, totalCredits, minCgpa, blocks } };
  auditLog(req, 'program-update', { id: dept, name: dept }, `${blocks.length} blocks, ${totalCredits} credits`, 'registration');
  store.save();
  res.json({ program: req.inst.programs[dept] });
});

module.exports = router;
