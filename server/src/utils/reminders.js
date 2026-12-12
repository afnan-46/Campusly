// Ten minutes before a confirmed meeting, the student and the teacher get a reminder (and an SMS if they turned it on).
// Runs once a minute. Each meeting is reminded once.
const store = require('../store');
const { notify } = require('./notify');
const { fmtTime } = require('./time');

const BEFORE_MIN = 10;

function runReminders(now = Date.now()) {
  let sent = 0;
  store.db.appointments.forEach((a) => {
    if (a.status !== 'Confirmed' || a.remindedAt) return;
    const start = new Date(`${a.date}T${a.time}:00`).getTime(); // the server runs on campus time (Asia/Dhaka)
    const left = start - now;
    if (left <= 0 || left > BEFORE_MIN * 60e3) return;
    a.remindedAt = new Date(now).toISOString();
    const s = store.userById(a.studentId);
    const f = store.userById(a.facultyId);
    if (!s || !f) return;
    const mins = Math.max(1, Math.round(left / 60e3));
    const where = a.mode === 'Online' ? 'online' : (f.room ? `in ${f.room}` : 'in person');
    notify(s.id, `Reminder: your meeting with ${f.name} starts in ${mins} minutes (${fmtTime(a.time)}, ${where}).`, '/appointments',
      { sms: `Campusly: your meeting with ${f.name.slice(0, 40)} starts at ${fmtTime(a.time)} (${where}).` });
    notify(f.id, `Reminder: ${s.name} is coming in ${mins} minutes (${fmtTime(a.time)}).`, '/schedule',
      { sms: `Campusly: ${s.name.slice(0, 40)} is meeting you at ${fmtTime(a.time)}.` });
    sent += 1;
  });
  if (sent) store.save();
  return sent;
}

function startReminders() {
  const t = setInterval(() => { try { runReminders(); } catch (e) { console.warn('Reminders:', e.message); } }, 60e3);
  t.unref();
}

module.exports = { runReminders, startReminders };
