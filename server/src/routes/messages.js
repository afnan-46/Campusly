// Messages between two people of the same institution.
const express = require('express');
const store = require('../store');
const { requireAuth } = require('../middleware/auth');
const { notify } = require('../utils/notify');
const { HttpError } = require('../utils/http');
const { instUser, instUsers, termsOf } = require('../utils/scope');

const router = express.Router();
router.use(requireAuth, (req, res, next) => next(req.inst ? undefined : new HttpError(403, 'Messages are for institution accounts.')));

const MAX_CHARS = 1000;
const THREAD_MAX = 200; // the newest messages of one thread
const isOffice = (u) => u.role === 'staff' || u.role === 'admin';
const isActive = (u) => (u.status || 'active') === 'active';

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
  if (from.role === 'student') return to.role === 'faculty' && teaches(to, from);
  if (from.role === 'faculty') return to.role === 'student' && teaches(from, to);
  return false;
}
function whyNot(req) {
  const t = termsOf(req.inst);
  if (req.user.role === 'student') return `You can only message your own ${t.advisor.toLowerCase()} and ${t.instructor.toLowerCase()}s.`;
  if (req.user.role === 'faculty') return 'You can only message your own students.';
  return 'You cannot message this person.';
}

function personOut(u) {
  if (!u) return { id: null, name: 'Removed account', sub: '' };
  const sub = { student: `${u.sid}, ${u.dept}`, faculty: u.title, staff: u.office, admin: u.title || 'Administrator' }[u.role];
  return { id: u.id, name: u.name, role: u.role, sub: sub || '' };
}
const messageOut = (m) => ({ id: m.id, fromId: m.fromId, toId: m.toId, text: m.text, createdAt: m.createdAt, readAt: m.readAt, clientId: m.clientId });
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

// GET /api/messages/:userId?after=ISO  One thread, newest last.
router.get('/:userId', (req, res) => {
  const { userId } = req.params;
  const { after } = req.query;
  if (after !== undefined && Number.isNaN(Date.parse(after))) throw new HttpError(400, 'The "after" time is not valid.');
  const person = instUser(req, userId);
  const all = mine(req).filter((m) => otherId(req, m) === userId).sort(byTime);
  // An old thread stays readable after the other account was removed or the teacher changed.
  if (!all.length && !(person && canMessage(req.user, person))) throw new HttpError(person ? 403 : 404, person ? whyNot(req) : 'Person not found.');
  const canSend = !!person && canMessage(req.user, person);
  const from = after ? new Date(after).toISOString() : '';
  res.json({
    person: { ...personOut(person), id: userId }, canSend, reason: canSend ? '' : whyNot(req),
    messages: all.filter((m) => m.createdAt > from).slice(-THREAD_MAX).map(messageOut),
  });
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
