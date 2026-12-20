import { useNavigate } from 'react-router-dom';
import Icon from '../../components/Icon';
import { Async } from '../../components/ui';
import { useApi } from '../../lib/useApi';
import { firstName, greet } from '../../lib/format';
import { useApp } from '../../context/AppContext';
import { meetText } from '../../components/WeekGrid';
import '../../registration.css';

// University student home: tasks and holds first, then every service as a tile.
export default function AccountCenter() {
  const { user } = useApp();
  const nav = useNavigate();
  const st = useApi('/account/center');
  const hub = useApi('/hub');
  const f = (user.institution && user.institution.features) || {};
  const tiles = [
    ['/registration', 'Schedule Builder', 'Plan a timetable with no clash and register', 'grid'],
    ['/audit', 'Degree Audit', 'What you have done and what is left', 'check'],
    ['/hub', 'CourseHub', 'Your classes: content, assignments, quizzes', 'course'],
    f.results && ['/results', 'Grades and Transcript', 'GPA by term and CGPA', 'award'],
    ['/fees', 'Financial Account', 'Fees, payments and receipts', 'wallet'],
    ['/advisor', 'Advisors', 'Book your advisor', 'advisor'],
    ['/appointments', 'Appointments', 'Your bookings', 'cal'],
    ['/settings', 'Profile', 'Email, phone, password', 'id'],
  ].filter(Boolean);
  return (
    <Async state={st}>
      {(d) => (
        <div className="ac">
          <div className="ac-hello">
            <div>
              <h2>{greet()}, {firstName(user)}</h2>
              <p className="muted">{d.profile.sid} · {d.profile.dept}{d.audit.program ? ` · ${d.audit.program.name}` : ''}</p>
            </div>
          </div>

          <section className="card card-pad ac-tasks" aria-labelledby="ac-t">
            <div className="row-between"><h3 id="ac-t" className="sec-title">Tasks and holds</h3><span className="muted small">{d.tasks.length ? `${d.tasks.length} to look at` : 'All clear'}</span></div>
            {d.tasks.length ? (
              <ul>
                {d.tasks.map((t, i) => (
                  <li key={i}>
                    <button className={`ac-task ${t.kind}${t.urgent ? ' urgent' : ''}`} onClick={() => nav(t.link)}>
                      <Icon name={t.kind === 'hold' ? 'lock' : t.kind === 'date' ? 'cal' : t.kind === 'info' ? 'info' : 'alert'} size={18} />
                      <span><b>{t.text}</b><small>{t.sub}</small></span>
                      <Icon name="arrowr" size={16} />
                    </button>
                  </li>
                ))}
              </ul>
            ) : <p className="muted">Nothing needs you right now.</p>}
          </section>

          <div className="ac-cols">
            <div className="ac-tiles">
              {tiles.map(([to, l, s, ic]) => (
                <button key={to} className="ac-tile card" onClick={() => nav(to)}>
                  <span className="ac-ic"><Icon name={ic} size={20} /></span>
                  <b>{l}</b><small>{s}</small>
                </button>
              ))}
            </div>
            <aside className="ac-side">
              {d.audit.program && (
                <button className="card card-pad ac-progress" onClick={() => nav('/audit')}>
                  <div className="lbl">Degree progress</div>
                  <div className="ac-ring" style={{ '--p': d.audit.percent }}><span>{d.audit.percent}%</span></div>
                  <div className="ac-nums">
                    <span><b>{d.audit.creditsDone}</b><small>credits done</small></span>
                    <span><b>{d.audit.creditsLeft}</b><small>left</small></span>
                    <span><b>{d.audit.cgpa ?? '—'}</b><small>CGPA</small></span>
                  </div>
                </button>
              )}
              {hub.data && hub.data.courses.length > 0 && (
                <div className="card card-pad">
                  <div className="lbl">This semester · attendance</div>
                  <ul className="sb-chosen">{hub.data.courses.map((c) => (
                    <li key={c.code}><button className="ac-crs" onClick={() => nav(`/hub/${encodeURIComponent(c.code)}?tab=attendance`)}><b>{c.code}</b><small className="muted">{c.title}</small></button>
                      <b className={c.attendance != null && c.attendance < 75 ? 'bad-text' : 'ok-text'}>{c.attendance != null ? `${c.attendance}%` : '—'}</b></li>
                  ))}</ul>
                </div>
              )}
              {d.registration && (
                <div className="card card-pad">
                  <div className="row-between"><span className="lbl">{d.registration.term}</span><span className="muted small">{d.registration.credits} cr</span></div>
                  {d.registration.classes.length ? (
                    <ul className="sb-chosen">{d.registration.classes.map((s) => <li key={s.id}><span><b>{s.code}.{s.sec}</b><br /><small className="muted">{meetText(s)}</small></span></li>)}</ul>
                  ) : <p className="muted small">No classes registered yet.</p>}
                  <button className="btn sm ghost mt-s" onClick={() => nav('/registration')}>{d.registration.window.open ? 'Register' : 'Plan my timetable'}</button>
                </div>
              )}
              {d.advisor && (
                <div className="card card-pad">
                  <div className="lbl">My advisor</div>
                  <b>{d.advisor.name}</b><div className="muted small">{d.advisor.title}{d.advisor.room ? ` · ${d.advisor.room}` : ''}</div>
                  <button className="btn sm ghost mt-s" onClick={() => nav('/advisor')}>Book a meeting</button>
                </div>
              )}
            </aside>
          </div>
        </div>
      )}
    </Async>
  );
}
