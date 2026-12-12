const express = require('express');
const store = require('../store');
const { requireAuth, requireRole } = require('../middleware/auth');
const { notify } = require('../utils/notify');
const { HttpError } = require('../utils/http');
const { isPast, slotsFor, workDays, fmtDate, fmtTime } = require('../utils/time');
const { ACTIVE_APPT } = require('../config/constants');
const { instUser, termsOf } = require('../utils/scope');
const { featuresOf } = require('../utils/users');

// Fair use: a student holds at most MAX_UPCOMING bookings, and at most MAX_PER_TEACHER with one teacher.
// Three no-shows in 30 days pause booking for a week.
const MAX_UPCOMING = 5;
const MAX_PER_TEACHER = 2;
const NO_SHOW_LIMIT = 3;
const upcomingOf = (studentId) => store.db.appointments.filter((a) => a.studentId === studentId && ACTIVE_APPT.includes(a.status) && !isPast(a.date, a.time));
function bookingBlock(u, f) {
  const up = upcomingOf(u.id);
  if (up.length >= MAX_UPCOMING) return `You already have ${MAX_UPCOMING} upcoming meetings. Cancel one you do not need, or wait until one is over.`;
  if (f && up.filter((a) => a.facultyId === f.id).length >= MAX_PER_TEACHER) return `You already have ${MAX_PER_TEACHER} upcoming meetings with ${f.name}. Wait until one is over.`;
  const monthAgo = Date.now() - 30 * 86400e3;
  const missed = store.db.appointments.filter((a) => a.studentId === u.id && a.status === 'No-show' && new Date(`${a.date}T${a.time}`).getTime() > monthAgo)
    .sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time));
  if (missed.length >= NO_SHOW_LIMIT) {
    const until = new Date(new Date(`${missed[0].date}T${missed[0].time}`).getTime() + 7 * 86400e3);
    if (until > new Date()) return `You missed ${missed.length} meetings this month without cancelling, so booking is paused until ${fmtDate(until.toISOString().slice(0, 10))}.`;
  }
  return '';
}

const router = express.Router();
router.use(requireAuth);

const what = (a, inst) => { const t = termsOf(inst); return a.type === 'Advising' ? t.advisingAppt : `${a.course} ${t.courseAppt}`; };

function serialize(a) {
  const s = store.userById(a.studentId) || {};
  const f = store.userById(a.facultyId) || {};
  return {
    id: a.id, type: a.type, course: a.course, date: a.date, time: a.time, mode: a.mode, agenda: a.agenda,
    status: a.status, note: a.note, createdAt: a.createdAt, past: isPast(a.date, a.time),
    studentId: a.studentId, studentName: s.name, sid: s.sid,
    facultyId: a.facultyId, facultyName: f.name, facultyRoom: f.room,
  };
}

// Finds an appointment that belongs to the signed-in user (as student or faculty).
function loadOwned(req, field) {
  const a = store.db.appointments.find((x) => x.id === req.params.id);
  if (!a || a[field] !== req.user.id || a.institutionId !== req.user.institutionId) throw new HttpError(404, 'Appointment not found.');
  return a;
}

// The SMS version of an appointment message. Names are cut so it stays under 160 characters.
const smsAbout = (who, did, a) => `Campusly: ${who.slice(0, 40)} ${did} the meeting on ${fmtDate(a.date)} at ${fmtTime(a.time)}. Open Campusly for details.`;

const sortDT = (a, b) => (a.date + a.time).localeCompare(b.date + b.time);

// GET /api/appointments
router.get('/', requireRole('student', 'faculty'), (req, res) => {
  const field = req.user.role === 'student' ? 'studentId' : 'facultyId';
  const list = store.db.appointments.filter((a) => a[field] === req.user.id).sort(sortDT);
  res.json({ appointments: list.map(serialize) });
});

// Checks a booking request. Returns the teacher and the course code, or throws.
function checkRequest(req) {
  const u = req.user;
  const { db } = store;
  const { facultyId, type, course = null, date, time, mode = 'In person', agenda = '' } = req.body || {};
  const f = instUser(req, facultyId);
  if (!f || f.role !== 'faculty') throw new HttpError(404, 'Teacher not found.');
  const t = termsOf(req.inst);

  let courseCode = null;
  if (type === 'Advising') {
    if (u.advisorId !== f.id) throw new HttpError(403, `You can only book this with your own ${t.advisor.toLowerCase()}.`);
  } else if (type === 'Course') {
    courseCode = String(course || '').toUpperCase();
    const c = db.courses.find((x) => x.code === courseCode && x.institutionId === u.institutionId);
    if (!c || !(u.courses || []).includes(c.code) || c.facultyId !== f.id) {
      throw new HttpError(403, `You can only book time for ${t.course.toLowerCase()}s you are enrolled in.`);
    }
  } else {
    throw new HttpError(400, 'Unknown appointment type.');
  }
  if (!['In person', 'Online'].includes(mode)) throw new HttpError(400, 'Choose in person or online.');
  if (String(agenda).trim().length < 5) {
    throw new HttpError(400, `Add a short agenda so your ${type === 'Advising' ? t.advisor.toLowerCase() : 'teacher'} knows what to prepare.`);
  }
  // Must be a real office-hour slot in the booking window, and not in the past.
  if (!workDays().includes(date) || !slotsFor(f.hours, date).includes(time) || isPast(date, time)) {
    throw new HttpError(409, 'That slot is no longer available. Pick another time.');
  }
  const block = bookingBlock(u, f);
  if (block) throw new HttpError(429, block);
  return { f, t, courseCode, type, date, time, mode, agenda };
}

// POST /api/appointments  { facultyId, type, course, date, time, mode, agenda }
router.post('/', requireRole('student'), (req, res) => {
  const u = req.user;
  const { db } = store;
  const { f, t, courseCode, type, date, time, mode, agenda } = checkRequest(req);
  // Node handles one request at a time here (no waiting between the check and the save),
  // so two students can never both get the same slot.
  if (db.appointments.some((a) => a.facultyId === f.id && a.date === date && a.time === time && ACTIVE_APPT.includes(a.status))) {
    const wl = featuresOf(req.inst).waitlist;
    throw new HttpError(409, wl ? 'Someone just booked that slot. You can join the waitlist for it, or pick another time.' : 'Someone just booked that slot. Pick another time.', wl ? { waitlist: 'yes' } : undefined);
  }
  const a = {
    id: store.newId(), institutionId: u.institutionId, studentId: u.id, facultyId: f.id, type, course: courseCode, date, time, mode,
    agenda: String(agenda).trim().slice(0, 600), status: 'Pending', note: '', createdAt: store.now(),
  };
  db.appointments.push(a);
  notify(f.id, `${u.name} requested a ${type === 'Advising' ? t.advisingAppt : `${courseCode} ${t.courseAppt}`} on ${fmtDate(date)} at ${fmtTime(time)}.`, '/');
  store.save();
  res.status(201).json({ appointment: serialize(a) });
});

// ---------- Waitlist ----------
// When a slot is full, a student can wait for it. If the booking is cancelled or declined,
// the first student waiting gets it as a request, and both are told.
const MAX_WAITING = 3;
const waitOut = (w) => {
  const f = store.userById(w.facultyId) || {};
  return { id: w.id, facultyId: w.facultyId, facultyName: f.name || 'Removed account', type: w.type, course: w.course, date: w.date, time: w.time, createdAt: w.createdAt };
};

// POST /api/appointments/waitlist  { facultyId, type, course, date, time, mode, agenda }
router.post('/waitlist', requireRole('student'), (req, res) => {
  if (!featuresOf(req.inst).waitlist) throw new HttpError(403, 'The waitlist is switched off at your institution.');
  const u = req.user;
  const { f, courseCode, type, date, time, mode, agenda } = checkRequest(req);
  const { db } = store;
  if (!db.appointments.some((a) => a.facultyId === f.id && a.date === date && a.time === time && ACTIVE_APPT.includes(a.status))) {
    throw new HttpError(409, 'This slot is free now. Book it instead.');
  }
  const mine = db.waitlist.filter((w) => w.studentId === u.id && !isPast(w.date, w.time));
  if (mine.some((w) => w.facultyId === f.id && w.date === date && w.time === time)) throw new HttpError(400, 'You are already waiting for this slot.');
  if (mine.length >= MAX_WAITING) throw new HttpError(429, `You can wait for up to ${MAX_WAITING} slots at a time.`);
  const w = {
    id: store.newId(), institutionId: u.institutionId, studentId: u.id, facultyId: f.id, type, course: courseCode, date, time, mode,
    agenda: String(agenda).trim().slice(0, 600), createdAt: store.now(),
  };
  db.waitlist.push(w);
  store.save();
  const place = db.waitlist.filter((x) => x.facultyId === f.id && x.date === date && x.time === time).length;
  res.status(201).json({ waiting: waitOut(w), place, message: `You are number ${place} on the waitlist for ${fmtDate(date)} at ${fmtTime(time)}. If it opens up, we book it for you and tell you.` });
});

// GET /api/appointments/waitlist  Slots I am waiting for.
router.get('/waitlist', requireRole('student'), (req, res) => {
  const list = store.db.waitlist.filter((w) => w.studentId === req.user.id && !isPast(w.date, w.time)).sort(sortDT);
  res.json({ waiting: list.map(waitOut) });
});

// DELETE /api/appointments/waitlist/:id
router.delete('/waitlist/:id', requireRole('student'), (req, res) => {
  const w = store.db.waitlist.find((x) => x.id === req.params.id && x.studentId === req.user.id);
  if (!w) throw new HttpError(404, 'Not found.');
  store.db.waitlist = store.db.waitlist.filter((x) => x !== w);
  store.save();
  res.json({ ok: true });
});

// A slot opened up: give it to the first student still waiting who may book it.
function fillFromWaitlist(inst, a) {
  const { db } = store;
  if (!featuresOf(inst).waitlist || isPast(a.date, a.time)) return;
  const queue = db.waitlist.filter((w) => w.facultyId === a.facultyId && w.date === a.date && w.time === a.time).sort((x, y) => x.createdAt.localeCompare(y.createdAt));
  for (const w of queue) {
    db.waitlist = db.waitlist.filter((x) => x !== w);
    const s = store.userById(w.studentId);
    if (!s || (s.status || 'active') !== 'active' || bookingBlock(s, store.userById(w.facultyId))) continue;
    const b = {
      id: store.newId(), institutionId: a.institutionId, studentId: s.id, facultyId: w.facultyId, type: w.type, course: w.course, date: w.date, time: w.time,
      mode: w.mode, agenda: w.agenda, status: 'Pending', note: '', createdAt: store.now(), fromWaitlist: true,
    };
    db.appointments.push(b);
    notify(s.id, `Good news: the slot you waited for (${fmtDate(b.date)} at ${fmtTime(b.time)}) opened up. We sent your request.`, '/appointments',
      { sms: `Campusly: the slot you waited for on ${fmtDate(b.date)} at ${fmtTime(b.time)} opened up. Your request was sent.` });
    notify(b.facultyId, `${s.name} got the ${fmtDate(b.date)} ${fmtTime(b.time)} slot from the waitlist. Please confirm or decline.`, '/');
    return;
  }
}

// PATCH /api/appointments/:id/cancel  Student cancels an upcoming booking.
router.patch('/:id/cancel', requireRole('student'), (req, res) => {
  const a = loadOwned(req, 'studentId');
  if (!ACTIVE_APPT.includes(a.status) || isPast(a.date, a.time)) throw new HttpError(400, 'Only upcoming appointments can be cancelled.');
  a.status = 'Cancelled';
  notify(a.facultyId, `${req.user.name} cancelled the ${what(a, req.inst)} on ${fmtDate(a.date)} at ${fmtTime(a.time)}.`, '/schedule',
    { sms: smsAbout(req.user.name, 'cancelled', a) });
  fillFromWaitlist(req.inst, a);
  store.save();
  res.json({ appointment: serialize(a) });
});

// Faculty actions
function facultyAction(req, allowed, when, apply) {
  const a = loadOwned(req, 'facultyId');
  if (!allowed.includes(a.status)) throw new HttpError(400, `This appointment is already ${a.status.toLowerCase()}.`);
  if (when === 'future' && isPast(a.date, a.time)) throw new HttpError(400, 'This appointment time has already passed.');
  if (when === 'past' && !isPast(a.date, a.time)) throw new HttpError(400, 'This meeting has not happened yet.');
  apply(a);
  return a;
}
const noteOf = (req) => String((req.body || {}).note || '').trim().slice(0, 400);
const facultyName = (a) => store.userById(a.facultyId).name;

router.patch('/:id/accept', requireRole('faculty'), (req, res) => {
  const a = facultyAction(req, ['Pending'], 'future', (x) => { x.status = 'Confirmed'; });
  notify(a.studentId, `${facultyName(a)} confirmed your ${what(a, req.inst)} on ${fmtDate(a.date)} at ${fmtTime(a.time)}.`, '/appointments',
    { sms: smsAbout(facultyName(a), 'confirmed', a) });
  store.save();
  res.json({ appointment: serialize(a) });
});

router.patch('/:id/decline', requireRole('faculty'), (req, res) => {
  const a = facultyAction(req, ['Pending'], 'future', (x) => { x.status = 'Declined'; x.note = noteOf(req); });
  notify(a.studentId, `${facultyName(a)} declined your request for ${fmtDate(a.date)}${a.note ? `: ${a.note}` : '. Please pick another time.'}`, '/appointments?tab=past',
    { sms: smsAbout(facultyName(a), 'declined', a) });
  fillFromWaitlist(req.inst, a);
  store.save();
  res.json({ appointment: serialize(a) });
});

router.patch('/:id/complete', requireRole('faculty'), (req, res) => {
  const a = facultyAction(req, ['Confirmed'], 'past', (x) => { x.status = 'Completed'; x.note = noteOf(req); });
  notify(a.studentId, `Your ${what(a, req.inst)} on ${fmtDate(a.date)} is marked completed${a.note ? `. Note: ${a.note}` : '.'}`, '/appointments?tab=past');
  store.save();
  res.json({ appointment: serialize(a) });
});

router.patch('/:id/no-show', requireRole('faculty'), (req, res) => {
  const a = facultyAction(req, ['Confirmed'], 'past', (x) => { x.status = 'No-show'; });
  store.save();
  res.json({ appointment: serialize(a) });
});

module.exports = router;
