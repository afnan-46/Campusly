// Messages between two people of the same institution.
const express = require('express');
const store = require('../store');
const { requireAuth } = require('../middleware/auth');
const { notify } = require('../utils/notify');
const { HttpError } = require('../utils/http');
const { instUser, instUsers, termsOf } = require('../utils/scope');
const { checkMessage } = require('../utils/moderation');
const sessions = require('../utils/sessions');
const { hasDuty, dutyPeople, dutyOffice } = require('../utils/duties');
const { audit } = require('../utils/audit');

const router = express.Router();
router.use(requireAuth, (req, res, next) => next(req.inst ? undefined : new HttpError(403, 'Messages are for institution accounts.')));

const MAX_CHARS = 1000;
const THREAD_MAX = 200; // the newest messages of one thread
const isOffice = (u) => u.role === 'staff' || u.role === 'admin';
const isActive = (u) => (u.status || 'active') === 'active';
const RATE_WINDOW_MS = 10 * 60 * 1000; // at most RATE_MAX messages per person in 10 minutes
const RATE_MAX = 30;

// Campusly is for study matters, not chatting: students never message other students.
// A student may send a teacher at most UNANSWERED_MAX messages in a row; then they wait for a reply.
const UNANSWERED_MAX = 3;
function unanswered(student, teacher) {
  const thread = store.db.messages.filter((m) => (m.fromId === student.id && m.toId === teacher.id) || (m.fromId === teacher.id && m.toId === student.id))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  let n = 0;
  for (let i = thread.length - 1; i >= 0 && thread[i].fromId === student.id; i -= 1) n += 1;
  return n;
}
// A teacher can put a student's messages on hold (with a reason). Holds are kept on the student.
const holdOf = (student, teacherId) => (student.messageHolds || []).find((h) => h.teacherId === teacherId && !h.liftedAt) || null;

// A student's teachers are their advisor and the teachers of their courses.
const teaches = (teacher, student) => student.advisorId === teacher.id || store.db.courses.some(
  (c) => c.institutionId === teacher.institutionId && c.facultyId === teacher.id && (student.courses || []).includes(c.code),
);

// Students and teachers may answer an office or admin account that wrote to them first.
const wroteFirst = (office, user) => store.db.messages.some((m) => m.institutionId === user.institutionId && m.fromId === office.id && m.toId === user.id);

function canMessage(from, to) {
  if (from.id === to.id || from.institutionId !== to.institutionId || !isActive(to)) return false;
  if (isOffice(from)) return true;
  if (isOffice(to)) return wroteFirst(to, from);
  if (from.role === 'student' && to.role === 'student') return false;
  if (from.role === 'student') return to.role === 'faculty' && teaches(to, from);
  if (from.role === 'faculty') return to.role === 'student' && teaches(from, to);
  return false;
}
function whyNot(req) {
  const t = termsOf(req.inst);
  if (req.user.role === 'student') return `You can only message your own ${t.advisor.toLowerCase()} and ${t.instructor.toLowerCase()}s. Students cannot message other students.`;
  if (req.user.role === 'faculty') return 'You can only message your own students.';
  return 'You cannot message this person.';
}

function personOut(u) {
  if (!u) return { id: null, name: 'Removed account', sub: '' };
  const sub = { student: `${u.sid}, ${u.dept}`, faculty: u.title, staff: u.office, admin: u.title || 'Administrator' }[u.role];
  return { id: u.id, name: u.name, role: u.role, sub: sub || '' };
}
const messageOut = (m) => ({ id: m.id, fromId: m.fromId, toId: m.toId, text: m.text, createdAt: m.createdAt, readAt: m.readAt, clientId: m.clientId, reported: !!m.reportedAt });

// Why a student cannot send to this teacher right now, or ''.
function studentWait(req, student, teacher) {
  const hold = holdOf(student, teacher.id);
  if (hold) {
    const office = dutyOffice(req.inst, 'holds');
    return `${teacher.name} put your messages on hold. ${office ? `The ${office}` : 'Your admin'} knows why and can help.`;
  }
  if (unanswered(student, teacher) >= UNANSWERED_MAX) {
    return `You sent ${UNANSWERED_MAX} messages without a reply. Please wait for ${teacher.name.split(' ')[0]} to answer before writing again.`;
  }
  return '';
}
const linkTo = (userId) => `/messages?with=${userId}`;
const mine = (req) => store.db.messages.filter((m) => m.institutionId === req.inst.id && (m.fromId === req.user.id || m.toId === req.user.id));
const otherId = (req, m) => (m.fromId === req.user.id ? m.toId : m.fromId);
const byTime = (a, b) => a.createdAt.localeCompare(b.createdAt);

// Every message gets a later time than the one before, so "?after=" never skips one sent in the same millisecond.
let lastTime = 0;
function nextTime() {
  lastTime = Math.max(Date.now(), lastTime + 1);
  return new Date(lastTime).toISOString();
}

// GET /api/messages  Conversations, newest first.
router.get('/', (req, res) => {
  const talks = new Map();
  mine(req).sort(byTime).forEach((m) => {
    const id = otherId(req, m);
    const talk = talks.get(id) || { unread: 0 };
    if (m.toId === req.user.id && !m.readAt) talk.unread += 1;
    talk.last = m;
    talks.set(id, talk);
  });
  const conversations = [...talks].map(([id, { last, unread }]) => ({
    person: { ...personOut(instUser(req, id)), id }, last: messageOut(last), unread,
  })).sort((a, b) => byTime(b.last, a.last));
  res.json({ conversations, unread: conversations.reduce((n, c) => n + c.unread, 0) });
});

// GET /api/messages/contacts  Everyone the signed-in person may write to.
router.get('/contacts', (req, res) => {
  const list = instUsers(req).filter((u) => canMessage(req.user, u)).sort((a, b) => a.name.localeCompare(b.name));
  res.json({ contacts: list.map(personOut) });
});

// ---------- Message holds ----------
// A teacher can stop one of their students from messaging them, with a reason.
// The reason goes to the office that handles holds (or the admins); that office or the teacher can lift it.

const holdOut = (req, student, h) => {
  const teacher = instUser(req, h.teacherId);
  return { studentId: student.id, studentName: student.name, sid: student.sid, dept: student.dept, teacherId: h.teacherId,
    teacherName: teacher ? teacher.name : 'Removed account', reason: h.reason, createdAt: h.createdAt };
};

// GET /api/messages/holds/all  For the holds office: every hold that is still on.
router.get('/holds/all', (req, res) => {
  if (!hasDuty(req.user, req.inst, 'holds')) throw new HttpError(403, 'You do not have access to this.');
  const list = [];
  instUsers(req, 'student').forEach((s) => (s.messageHolds || []).filter((h) => !h.liftedAt).forEach((h) => list.push(holdOut(req, s, h))));
  res.json({ holds: list.sort((a, b) => b.createdAt.localeCompare(a.createdAt)) });
});

// POST /api/messages/holds/lift  { studentId, teacherId, note }  The holds office lifts a hold.
router.post('/holds/lift', (req, res) => {
  if (!hasDuty(req.user, req.inst, 'holds')) throw new HttpError(403, 'You do not have access to this.');
  const { studentId, teacherId } = req.body || {};
  const student = instUser(req, studentId);
  const h = student && holdOf(student, teacherId);
  if (!h) throw new HttpError(404, 'This hold is no longer on.');
  const note = String((req.body || {}).note || '').trim().slice(0, 300);
  if (note.length < 5) throw new HttpError(400, 'Write a short note about why you are lifting it.');
  Object.assign(h, { liftedAt: store.now(), liftedBy: req.user.name, liftNote: note });
  audit(req, 'Lifted a message hold', student, `Teacher: ${(instUser(req, teacherId) || {}).name || ''}. Note: ${note}`, 'holds');
  notify(student.id, `You can message ${(instUser(req, teacherId) || {}).name || 'your teacher'} again.`, linkTo(teacherId));
  notify(teacherId, `${req.user.name} lifted the hold on ${student.name}'s messages: ${note}`, linkTo(student.id));
  store.save();
  res.json({ ok: true });
});

// POST /api/messages/:userId/hold  { reason }  A teacher puts one of their students on hold.
router.post('/:userId/hold', (req, res) => {
  if (req.user.role !== 'faculty') throw new HttpError(403, 'Only teachers can put messages on hold.');
  const student = instUser(req, req.params.userId);
  if (!student || student.role !== 'student' || !teaches(req.user, student)) throw new HttpError(404, 'You can only put your own students on hold.');
  const reason = String((req.body || {}).reason || '').trim().replace(/\s+/g, ' ').slice(0, 300);
  if (reason.length < 10) throw new HttpError(400, 'Please fix the highlighted fields.', { reason: 'Give a clear reason (at least 10 characters). The office that handles holds will read it.' });
  if (holdOf(student, req.user.id)) throw new HttpError(400, 'This student is already on hold.');
  student.messageHolds = [...(student.messageHolds || []), { teacherId: req.user.id, reason, createdAt: store.now() }];
  audit(req, 'Put messages on hold', student, reason, 'holds');
  const office = dutyOffice(req.inst, 'holds');
  dutyPeople(req.inst, 'holds').forEach((p) => notify(p.id, `${req.user.name} put ${student.name} (${student.sid}) on message hold. Reason: ${reason}`, '/holds'));
  notify(student.id, `${req.user.name} put your messages on hold. ${office ? `The ${office}` : 'Your admin'} can tell you more.`, linkTo(req.user.id));
  store.save();
  res.json({ hold: { reason, createdAt: store.now() }, message: `${student.name.split(' ')[0]} cannot message you until you lift the hold. ${office ? `The ${office}` : 'Your admin'} got the reason.` });
});

// DELETE /api/messages/:userId/hold  The teacher lifts their own hold.
router.delete('/:userId/hold', (req, res) => {
  const student = instUser(req, req.params.userId);
  const h = student && holdOf(student, req.user.id);
  if (!h) throw new HttpError(404, 'This student is not on hold.');
  Object.assign(h, { liftedAt: store.now(), liftedBy: req.user.name });
  audit(req, 'Lifted a message hold', student, 'Lifted by the teacher', 'holds');
  notify(student.id, `You can message ${req.user.name} again.`, linkTo(req.user.id));
  store.save();
  res.json({ ok: true });
});

// GET /api/messages/:userId?after=ISO  One thread, newest last.
router.get('/:userId', (req, res) => {
  const { userId } = req.params;
  const { after } = req.query;
  if (after !== undefined && Number.isNaN(Date.parse(after))) throw new HttpError(400, 'The "after" time is not valid.');
  const person = instUser(req, userId);
  const all = mine(req).filter((m) => otherId(req, m) === userId).sort(byTime);
  // An old thread stays readable after the other account was removed or the teacher changed.
  if (!all.length && !(person && canMessage(req.user, person))) throw new HttpError(person ? 403 : 404, person ? whyNot(req) : 'Person not found.');
  const allowed = !!person && canMessage(req.user, person);
  const wait = allowed && req.user.role === 'student' && person.role === 'faculty' ? studentWait(req, req.user, person) : '';
  const canSend = allowed && !wait;
  const from = after ? new Date(after).toISOString() : '';
  const out = {
    person: { ...personOut(person), id: userId }, canSend,
    reason: canSend ? '' : wait || whyNot(req),
    note: '',
    messages: all.filter((m) => m.createdAt > from).slice(-THREAD_MAX).map(messageOut),
  };
  if (canSend && req.user.role === 'student' && person.role === 'faculty') {
    const left = UNANSWERED_MAX - unanswered(req.user, person);
    out.note = left < UNANSWERED_MAX ? `You can send ${left} more message${left === 1 ? '' : 's'} before ${person.name.split(' ')[0]} replies.` : '';
  }
  // The teacher sees their own hold and can lift it.
  if (person && req.user.role === 'faculty' && person.role === 'student') {
    const h = holdOf(person, req.user.id);
    out.hold = h ? { reason: h.reason, createdAt: h.createdAt } : null;
    out.canHold = teaches(req.user, person);
  }
  res.json(out);
});

// POST /api/messages  { to, text, clientId }  Sending the same clientId again returns the first message.
router.post('/', (req, res) => {
  const b = req.body || {};
  const clientId = String(b.clientId || '');
  if (!/^[\w-]{8,64}$/.test(clientId)) throw new HttpError(400, 'The message has no valid clientId.');
  const before = store.db.messages.find((m) => m.fromId === req.user.id && m.clientId === clientId);
  if (before) return res.json({ message: messageOut(before) });

  const text = typeof b.text === 'string' ? b.text.trim() : '';
  if (!text) throw new HttpError(400, 'Write a message first.');
  if (text.length > MAX_CHARS) throw new HttpError(400, `Keep the message under ${MAX_CHARS} characters.`);
  const to = instUser(req, b.to);
  if (!to) throw new HttpError(404, 'Person not found.');
  if (!canMessage(req.user, to)) throw new HttpError(403, whyNot(req));
  if (req.user.role === 'student' && to.role === 'faculty') {
    const wait = studentWait(req, req.user, to);
    if (wait) throw new HttpError(429, wait);
  }
  const recent = store.db.messages.filter((m) => m.fromId === req.user.id && Date.now() - new Date(m.createdAt).getTime() < RATE_WINDOW_MS).length;
  if (recent >= RATE_MAX) throw new HttpError(429, 'You are sending messages too fast. Please wait a few minutes.');

  // Links and offensive words are never delivered. A student who sends one is blocked until an admin reviews it.
  const bad = checkMessage(text);
  if (bad) {
    const what = bad.kind === 'link' ? 'a link' : 'an offensive word';
    const admins = instUsers(req).filter((u) => u.role === 'admin' && u.id !== req.user.id);
    // The account support office (or the admins) reviews blocked accounts.
    const helpers = dutyPeople(req.inst, 'accounts').filter((u) => u.id !== req.user.id);
    if (req.user.role === 'student') {
      req.user.status = 'blocked';
      req.user.blockedAt = store.now();
      req.user.blockedReason = `Sent ${what} in a message: "${text.slice(0, 200)}"`;
      sessions.revokeAll(req.user.id);
      helpers.forEach((a) => notify(a.id, `${req.user.name} (${req.user.sid || req.user.email}) was blocked for sending ${what} in a message. Review it in Accounts.`, '/accounts'));
      store.save();
      throw new HttpError(403, `Message not sent: Campusly does not allow ${bad.kind === 'link' ? 'links' : 'offensive words'}. Your account has been blocked. Please visit your institution's account support office.`);
    }
    admins.forEach((a) => notify(a.id, `A message from ${req.user.name} was stopped because it had ${what}.`, '/people'));
    store.save();
    throw new HttpError(400, `Message not sent: Campusly does not allow ${bad.kind === 'link' ? 'links' : 'offensive words'} in messages.`);
  }

  const m = {
    id: store.newId(), institutionId: req.inst.id, fromId: req.user.id, toId: to.id, text, createdAt: nextTime(), readAt: null, clientId,
  };
  store.db.messages.push(m);
  // One notification (and one SMS) per sender until it is read, however many messages follow.
  const link = linkTo(req.user.id);
  if (!store.db.notifications.some((n) => n.to === to.id && n.link === link && !n.read)) {
    notify(to.id, `New message from ${req.user.name}.`, link, { sms: `Campusly: new message from ${req.user.name.slice(0, 50)}. Open Campusly to read it.` });
  }
  store.save();
  res.status(201).json({ message: messageOut(m) });
});

// POST /api/messages/:messageId/report  Tell the institution's admins about a message you received.
router.post('/:messageId/report', (req, res) => {
  const m = store.db.messages.find((x) => x.id === req.params.messageId && x.institutionId === req.inst.id && x.toId === req.user.id);
  if (!m) throw new HttpError(404, 'Message not found.');
  if (!m.reportedAt) {
    m.reportedAt = store.now();
    const from = instUser(req, m.fromId);
    instUsers(req).filter((u) => u.role === 'admin' && u.id !== m.fromId).forEach((a) => notify(a.id,
      `${req.user.name} reported a message from ${from ? from.name : 'a removed account'}: "${m.text.slice(0, 120)}"`, '/people'));
    store.save();
  }
  res.json({ message: 'Reported. Your admin will look at it.' });
});

// POST /api/messages/:userId/read  Marks what this person sent you as read.
router.post('/:userId/read', (req, res) => {
  const { userId } = req.params;
  const unread = mine(req).filter((m) => m.fromId === userId && m.toId === req.user.id && !m.readAt);
  unread.forEach((m) => { m.readAt = store.now(); });
  const notes = store.db.notifications.filter((n) => n.to === req.user.id && n.link === linkTo(userId) && !n.read);
  notes.forEach((n) => { n.read = true; });
  if (unread.length || notes.length) store.save();
  res.json({ read: unread.length });
});

module.exports = router;
