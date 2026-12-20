import { useNavigate } from 'react-router-dom';
import Icon from '../../components/Icon';
import { useApi } from '../../lib/useApi';
import { useApp } from '../../context/AppContext';
import { firstName, fmtTime, greet } from '../../lib/format';
import '../../hub.css';

const DAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const hm = (d) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
const DOW = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

// Teacher home: the class on now (or next), today's classes and office hours in order, and what needs a reply.
export default function FacultyHome() {
  const { user } = useApp();
  const nav = useNavigate();
  const hub = useApi('/hub');
  const appts = useApi('/appointments');
  const msgs = useApi('/messages');
  const now = new Date();
  const t = hm(now);
  const courses = (hub.data && hub.data.courses) || [];
  const k12 = hub.data && hub.data.k12;
  const on = (day) => courses.flatMap((c) => (c.meetings || []).filter((m) => m.day === day).map((m) => ({ ...m, c })));
  const classes = on(DAY[now.getDay()]);
  const hours = (user.hours || []).filter((h) => Number(h.day) === now.getDay()).map((h) => ({ start: h.start, end: h.end, hour: true }));
  const today = [...classes, ...hours].sort((a, b) => a.start.localeCompare(b.start));
  const cur = classes.find((m) => m.start <= t && t <= m.end);
  let show = cur || classes.filter((m) => m.start > t).sort((a, b) => a.start.localeCompare(b.start))[0];
  if (!show) {
    for (let k = 1; k <= 7 && !show; k += 1) {
      const d = DAY[(now.getDay() + k) % 7];
      const list = on(d).sort((a, b) => a.start.localeCompare(b.start));
      if (list.length) show = { ...list[0], when: k === 1 ? 'Tomorrow' : d };
    }
  }
  const go = (c, tab) => nav(k12 ? '/attendance' : `/hub/${encodeURIComponent(c.code)}${tab ? `?tab=${tab}` : ''}`);
  const all = (appts.data && appts.data.appointments) || [];
  const pend = all.filter((a) => a.status === 'Pending' && !a.past).length;
  const record = all.filter((a) => a.status === 'Confirmed' && a.past).length;
  const booked = all.filter((a) => a.status === 'Confirmed' && !a.past && new Date(`${a.date}T00:00:00`).toDateString() === now.toDateString()).length;
  const mark = courses.reduce((n, c) => n + (c.toMark || 0), 0);
  const markCourse = courses.slice().sort((a, b) => (b.toMark || 0) - (a.toMark || 0))[0];
  const needs = [
    ['Meeting requests', pend, () => nav('/schedule#requests')],
    ['Work to mark', mark, () => markCourse && nav(`/hub/${encodeURIComponent(markCourse.code)}?tab=task`)],
    ['Meetings to record', record, () => nav('/schedule#record')],
    ['Unread messages', (msgs.data && msgs.data.unread) || 0, () => nav('/messages')],
  ];
  const nClasses = classes.length;
  return (
    <div className="fh">
      <div className="fh-hello">
        <h1>{greet()}, {firstName(user)}</h1>
        <p className="muted">{now.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })} · {nClasses ? `${nClasses} ${nClasses === 1 ? 'class' : 'classes'} today` : 'No classes today'}</p>
      </div>

      {show && (
        <div className={`now-card${cur ? ' live' : ''}`}>
          <div>
            <span className={`now-tag${cur ? ' live' : ''}`}>{cur ? `Class now · ${fmtTime(show.start)}–${fmtTime(show.end)}` : `Next class · ${show.when ? `${show.when}, ` : ''}${fmtTime(show.start)}`}</span>
            <h2>{show.c.code} · {show.c.title}</h2>
            <p className="muted">{show.c.room || 'Room not set'} · {show.c.students} students{cur ? ` · ${show.c.takenToday ? 'attendance taken' : 'attendance not taken'}` : ''}</p>
          </div>
          <div className="now-actions">
            <button className="btn" onClick={() => go(show.c, 'attendance')}>{cur && show.c.takenToday ? 'Edit attendance' : 'Take attendance'}</button>
            {!k12 && <button className="btn ghost" onClick={() => go(show.c)}>CourseHub</button>}
          </div>
        </div>
      )}

      <div className="fh-cols">
        <section className="card card-pad">
          <h3 className="sec-title">Today</h3>
          {today.length ? (
            <ul className="fh-tl">
              {today.map((m, i) => {
                const state = m.end < t ? 'done' : m.start <= t ? 'now' : 'later';
                return (
                  <li key={i}>
                    <button className={`fh-tl-row ${state}`} onClick={() => (m.hour ? nav('/schedule') : go(m.c, 'attendance'))}>
                      <span className="fh-dot" /><span className="fh-time">{fmtTime(m.start)}</span>
                      <b>{m.hour ? 'Office hour' : m.c.code}</b>
                      <small className="muted">{m.hour ? `${booked} booked` : state === 'now' ? 'Now' : state === 'done' ? (m.c.takenToday ? 'Attendance taken' : 'Attendance not taken') : m.c.room}</small>
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : <p className="muted">Nothing scheduled today.</p>}
        </section>
        <section className="card card-pad">
          <h3 className="sec-title">Needs you</h3>
          <ul className="fh-needs">
            {needs.map(([label, n, onClick]) => (
              <li key={label}><button onClick={onClick} disabled={!n}><span>{label}</span>{n ? <span className="fh-n">{n}</span> : <span className="muted small">None</span>}{n ? <Icon name="arrowr" size={16} /> : null}</button></li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
