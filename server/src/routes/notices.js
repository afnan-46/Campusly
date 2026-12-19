// Notice board: short notices for students. Admins and office staff post to everyone or to one class/department;
// teachers post to the students of a course they teach. Students only read.
const express = require('express');
const store = require('../store');
const { requireAuth } = require('../middleware/auth');
const { HttpError } = require('../utils/http');
const { featuresOf } = require('../utils/users');
const { termsOf } = require('../utils/scope');
const { checkMessage } = require('../utils/moderation');

const router = express.Router();
router.use(requireAuth, (req, res, next) => {
  if (!req.inst) return next(new HttpError(403, 'Notices are for institution accounts.'));
  if (!featuresOf(req.inst).notices) return next(new HttpError(403, 'The notice board is switched off at your institution.'));
  next();
});

const clean = (v, max) => String(v == null ? '' : v).trim().replace(/[ \t]+/g, ' ').slice(0, max);
const today = () => new Date().toISOString().slice(0, 10);
const teaches = (u, code) => store.db.courses.some((c) => c.institutionId === u.institutionId && c.code === code && c.facultyId === u.id);

// Who a notice is for, in words.
function audienceLabel(n, inst) {
  if (n.audience.kind === 'group') return n.audience.group;
  if (n.audience.kind === 'course') return `${n.audience.code} students`;
  return `Everyone at ${inst.shortName}`;
}
function seesIt(u, n) {
  // Guardians see what their children see.
  if (u.role === 'parent') return (u.childIds || []).map((id) => store.userById(id)).filter(Boolean).some((c) => seesIt(c, n));
  if (u.role !== 'student') return true;
  if (n.audience.kind === 'all') return true;
  if (n.audience.kind === 'group') return u.dept === n.audience.group;
  return (u.courses || []).includes(n.audience.code);
}
const canDelete = (u, n) => u.role === 'admin' || n.authorId === u.id;
const out = (req, n) => ({
  id: n.id, title: n.title, body: n.body, authorName: n.authorName, authorRole: n.authorRole, audience: audienceLabel(n, req.inst),
  pinned: !!n.pinned, until: n.until || null, createdAt: n.createdAt, canDelete: canDelete(req.user, n),
});

// GET /api/notices  Newest first, pinned on top. Expired notices are left out.
router.get('/', (req, res) => {
  const list = store.db.notices.filter((n) => n.institutionId === req.inst.id && (!n.until || n.until >= today()) && seesIt(req.user, n))
    .sort((a, b) => (Number(!!b.pinned) - Number(!!a.pinned)) || b.createdAt.localeCompare(a.createdAt));
  const u = req.user;
  const groups = u.role === 'admin' || u.role === 'staff' ? req.inst.groups : [];
  const courses = u.role === 'faculty' ? store.db.courses.filter((c) => c.institutionId === u.institutionId && c.facultyId === u.id).map((c) => c.code)
    : u.role === 'admin' || u.role === 'staff' ? store.db.courses.filter((c) => c.institutionId === u.institutionId).map((c) => c.code) : [];
  res.json({ notices: list.slice(0, 50).map((n) => out(req, n)), canPost: u.role !== 'student' && u.role !== 'parent', canPostAll: u.role === 'admin' || u.role === 'staff', groups, courses });
});

// POST /api/notices  { title, body, audience: { kind: all|group|course, group?, code? }, until?, pinned? }
router.post('/', (req, res) => {
  const u = req.user;
  if (u.role === 'student' || u.role === 'parent') throw new HttpError(403, 'Only teachers and offices post notices.');
  const b = req.body || {};
  const errs = {};
  const title = clean(b.title, 90);
  const body = String(b.body == null ? '' : b.body).trim().slice(0, 1500);
  if (title.length < 4) errs.title = 'Add a short title.';
  if (body.length < 10) errs.body = 'Write the notice (at least 10 characters).';
  if (!errs.body && (checkMessage(`${title} ${body}`) || {}).kind === 'word') errs.body = 'Offensive words are not allowed.';
  const a = b.audience || {};
  let audience;
  if (a.kind === 'all' && (u.role === 'admin' || u.role === 'staff')) audience = { kind: 'all' };
  else if (a.kind === 'group' && (u.role === 'admin' || u.role === 'staff') && req.inst.groups.includes(a.group)) audience = { kind: 'group', group: a.group };
  else if (a.kind === 'course' && store.db.courses.some((c) => c.institutionId === u.institutionId && c.code === a.code) && (u.role !== 'faculty' || teaches(u, a.code))) audience = { kind: 'course', code: a.code };
  else errs.audience = u.role === 'faculty' ? 'Choose one of your courses.' : 'Choose who should see it.';
  let until = null;
  if (b.until) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(b.until) || b.until < today()) errs.until = 'Choose a date from today on, or leave it empty.';
    else until = b.until;
  }
  if (Object.keys(errs).length) throw new HttpError(400, 'Please fix the highlighted fields.', errs);
  const recent = store.db.notices.filter((n) => n.authorId === u.id && Date.now() - new Date(n.createdAt).getTime() < 3600e3).length;
  if (recent >= 10) throw new HttpError(429, 'You posted many notices in the last hour. Please wait a little.');
  const n = {
    id: store.newId(), institutionId: req.inst.id, authorId: u.id, authorName: u.name,
    authorRole: u.role === 'faculty' ? termsOf(req.inst).teacher : u.role === 'staff' ? u.office : 'Admin',
    title, body, audience, until, pinned: u.role === 'admin' && b.pinned === true, createdAt: store.now(),
  };
  store.db.notices.push(n);
  store.save();
  res.status(201).json({ notice: out(req, n) });
});

// DELETE /api/notices/:id  The author or an admin.
router.delete('/:id', (req, res) => {
  const n = store.db.notices.find((x) => x.id === req.params.id && x.institutionId === req.inst.id);
  if (!n || !canDelete(req.user, n)) throw new HttpError(404, 'Notice not found.');
  store.db.notices = store.db.notices.filter((x) => x !== n);
  store.save();
  res.json({ ok: true });
});

module.exports = router;
