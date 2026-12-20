import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Icon from '../../components/Icon';
import Modal, { FieldErr, FormAlert, useSave } from '../../components/Modal';
import { Async, Empty } from '../../components/ui';
import { api } from '../../lib/api';
import { useApi } from '../../lib/useApi';
import { fmtStamp, fmtTime, firstName, greet } from '../../lib/format';
import { useApp } from '../../context/AppContext';
import WeekGrid from '../../components/WeekGrid';
import '../../registration.css';
import '../../hub.css';
import '../../k12.css';

const MARKS = [['P', 'Present'], ['A', 'Absent'], ['L', 'Leave']];
const MARK_NAME = { P: 'Present', A: 'Absent', T: 'Present', L: 'Leave' };
const DAY_IDX = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const asSections = (periods) => periods.map((p, i) => ({ id: `p${i}`, code: p.subject, label: p.subject, sec: '', meetings: [{ day: p.day, start: p.start, end: p.end }], room: p.room, teacher: p.teacherName }));
const dd = (s) => { const d = new Date(`${s}T00:00:00`); return `${DAY_IDX[d.getDay()]} ${d.getDate()}/${d.getMonth() + 1}`; };

// ================= Teachers: attendance =================
export function Attendance() {
  const st = useApi('/k12/classes');
  const [group, setGroup] = useState(null);
  const [tab, setTab] = useState('sheet');
  return (
    <Async state={st}>
      {(d) => {
        if (!d.classes.length) return <Empty text="You do not teach any class yet." />;
        const g = group || (d.classes.find((c) => c.mine) || d.classes[0]).group;
        return (
          <>
            <div className="k-classes">
              {d.classes.map((c) => (
                <button key={c.group} className={`card k-class${c.group === g ? ' on' : ''}`} aria-pressed={c.group === g} onClick={() => setGroup(c.group)}>
                  <b>{c.group}</b><small className="muted">{c.students} students{c.mine ? ' · your class' : ''}</small>
                  <small className={c.taken ? 'ok-text' : 'warn-text'}>{c.taken ? `Taken today · ${c.absent} absent` : 'Not taken today'}</small>
                </button>
              ))}
            </div>
            <div className="tabs mt" role="tablist">
              <button role="tab" aria-selected={tab === 'sheet'} onClick={() => setTab('sheet')}>Attendance</button>
              <button role="tab" aria-selected={tab === 'guardians'} onClick={() => setTab('guardians')}>Guardians</button>
            </div>
            {tab === 'sheet' ? <Sheet key={g} group={g} onSaved={st.reload} /> : <Guardians key={g} group={g} />}
          </>
        );
      }}
    </Async>
  );
}

function Sheet({ group, onSaved }) {
  const [date, setDate] = useState('');
  const st = useApi(`/k12/attendance/${encodeURIComponent(group)}${date ? `?date=${date}` : ''}`);
  const [marks, setMarks] = useState({});
  const [run, busy, , msg] = useSave();
  return (
    <Async state={st}>
      {(d) => {
        const m = (s) => marks[s.id] || s.mark;
        const absent = d.students.filter((s) => m(s) === 'A').length;
        async function save() {
          const all = Object.fromEntries(d.students.map((s) => [s.id, m(s)]));
          const r = await run(() => api(`/k12/attendance/${encodeURIComponent(group)}`, { method: 'PUT', body: { date: d.date, marks: all } }),
            (x) => `Saved. ${x.absent} absent${x.texted ? `, ${x.texted} guardian${x.texted > 1 ? 's' : ''} sent an SMS` : ''}.`);
          if (r) { setMarks({}); st.reload(); onSaved(); }
        }
        return (
          <>
            <div className="toolbar row-between">
              <div className="field" style={{ margin: 0 }}><label htmlFor="k-d" className="sr-only">Date</label><input id="k-d" type="date" value={d.date} max={new Date().toISOString().slice(0, 10)} onChange={(e) => { setDate(e.target.value); setMarks({}); }} /></div>
              <span className="muted small">{d.saved ? `Saved by ${d.by}, ${fmtStamp(d.at)}` : 'Everyone starts as present. Tap the ones who are not.'}</span>
            </div>
            <FormAlert msg={msg} />
            <ul className="k-sheet card">
              {d.students.map((s) => (
                <li key={s.id} className={`m-${m(s)}`}>
                  <span className="k-roll">{s.sid}</span>
                  <span className="k-name"><b>{s.name}</b>{s.onLeave && <small className="muted">On approved leave</small>}{!s.guardians && <small className="muted">No guardian added</small>}</span>
                  <span className="k-marks" role="radiogroup" aria-label={`${s.name} attendance`}>
                    {MARKS.map(([k, l]) => <button key={k} role="radio" aria-checked={m(s) === k} title={l} className={`k-m ${k}${m(s) === k ? ' on' : ''}`} onClick={() => setMarks({ ...marks, [s.id]: k })}>{k}</button>)}
                  </span>
                </li>
              ))}
            </ul>
            <div className="row-between mt k-savebar">
              <span><b>{d.students.length - absent}</b> present · <b className={absent ? 'bad-text' : ''}>{absent}</b> absent</span>
              <button className="btn" disabled={busy} onClick={save}>{d.saved ? 'Update attendance' : 'Save attendance'}</button>
            </div>
            <p className="muted small mt-s">Guardians of students marked absent today get one SMS.</p>
          </>
        );
      }}
    </Async>
  );
}

function Guardians({ group }) {
  const st = useApi(`/k12/guardians?group=${encodeURIComponent(group)}`);
  const [add, setAdd] = useState(null);
  return (
    <Async state={st}>
      {(d) => (
        <>
          <ul className="k-guard">
            {d.students.map((s) => (
              <li key={s.id} className="card card-pad">
                <div className="row-between"><b>{s.name} <small className="muted">{s.sid}</small></b><button className="btn sm ghost" onClick={() => setAdd(s)}><Icon name="plus" size={14} /> Guardian</button></div>
                {s.guardians.length ? s.guardians.map((g) => (
                  <div key={g.id} className="k-g"><span>{g.name} <small className="muted">({g.relation})</small></span><small className="muted">{g.phone} · {g.email}{g.active ? '' : ' · not signed in yet'}</small></div>
                )) : <small className="warn-text">No guardian yet: nobody gets absence SMS.</small>}
              </li>
            ))}
          </ul>
          {add && <GuardianForm s={add} onClose={() => setAdd(null)} onDone={() => { setAdd(null); st.reload(); }} />}
        </>
      )}
    </Async>
  );
}

function GuardianForm({ s, onClose, onDone }) {
  const [f, setF] = useState({ name: '', relation: 'Father', phone: '', email: '' });
  const [run, busy, errs, msg] = useSave();
  async function save() { if (await run(() => api('/k12/guardians', { method: 'POST', body: { ...f, studentId: s.id } }), 'Guardian added. They get an email to set a password.')) onDone(); }
  return (
    <Modal title={`Add a guardian for ${s.name}`} sub="They sign in with this email and set their own password with a code." onClose={onClose}
      footer={<><button className="btn ghost" onClick={onClose}>Cancel</button><button className="btn" disabled={busy} onClick={save}>Add</button></>}>
      <FormAlert msg={msg} />
      <div className="form-grid">
        <div className="field"><label htmlFor="g-n">Name</label><input id="g-n" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /><FieldErr errs={errs} k="name" /></div>
        <div className="field"><label htmlFor="g-r">Relation</label><select id="g-r" value={f.relation} onChange={(e) => setF({ ...f, relation: e.target.value })}>{['Father', 'Mother', 'Guardian', 'Brother', 'Sister', 'Uncle', 'Aunt'].map((x) => <option key={x}>{x}</option>)}</select></div>
      </div>
      <div className="form-grid">
        <div className="field"><label htmlFor="g-p">Mobile (for absence SMS)</label><input id="g-p" inputMode="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} placeholder="01712345678" /><FieldErr errs={errs} k="phone" /></div>
        <div className="field"><label htmlFor="g-e">Email</label><input id="g-e" type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /><FieldErr errs={errs} k="email" /></div>
      </div>
    </Modal>
  );
}

// ================= Leave applications =================
export function Leaves() {
  const { user } = useApp();
  const st = useApi('/k12/leaves');
  const [run, busy, , msg] = useSave();
  const [apply, setApply] = useState(false);
  const family = user.role === 'parent' || user.role === 'student';
  async function decide(l, approve) { if (await run(() => api(`/k12/leaves/${l.id}/decide`, { method: 'POST', body: { approve } }), approve ? 'Approved. The guardian was told.' : 'Declined.')) st.reload(); }
  return (
    <>
      {family && <div className="toolbar row-end"><button className="btn" onClick={() => setApply(true)}><Icon name="plus" size={16} /> Apply for leave</button></div>}
      <FormAlert msg={msg} />
      <Async state={st}>
        {(d) => (d.leaves.length ? (
          <ul className="hub-items">
            {d.leaves.map((l) => (
              <li key={l.id} className="card card-pad">
                <div className="row-between"><b>{l.studentName} <small className="muted">{l.group}</small></b><span className={`pill ${l.status === 'approved' ? 'done' : l.status === 'declined' ? 'bad' : 'warn'}`}>{l.status === 'pending' ? 'Waiting' : l.status === 'approved' ? 'Approved' : 'Declined'}</span></div>
                <div className="mt-xs">{dd(l.from)}{l.to !== l.from ? ` to ${dd(l.to)}` : ''} · {l.reason}</div>
                <small className="muted">By {l.byName}, {fmtStamp(l.createdAt)}{l.decidedBy ? ` · ${l.decidedBy}${l.note ? `: ${l.note}` : ''}` : ''}</small>
                {!family && l.status === 'pending' && (
                  <div className="row-end mt-s"><button className="btn sm ghost" disabled={busy} onClick={() => decide(l, false)}>Decline</button><button className="btn sm" disabled={busy} onClick={() => decide(l, true)}>Approve</button></div>
                )}
              </li>
            ))}
          </ul>
        ) : <Empty text="No leave applications." />)}
      </Async>
      {apply && <LeaveForm kids={user.role === 'parent' ? user.children : [{ id: user.id, name: user.name }]} onClose={() => setApply(false)} onDone={() => { setApply(false); st.reload(); }} />}
    </>
  );
}

function LeaveForm({ kids, onClose, onDone }) {
  const t = new Date().toISOString().slice(0, 10);
  const [f, setF] = useState({ studentId: kids[0] && kids[0].id, from: t, to: t, reason: '' });
  const [run, busy, errs, msg] = useSave();
  async function save() { if (await run(() => api('/k12/leaves', { method: 'POST', body: f }), 'Sent to the class teacher.')) onDone(); }
  return (
    <Modal title="Apply for leave" sub="The class teacher approves it. Approved days are not counted as absent." onClose={onClose}
      footer={<><button className="btn ghost" onClick={onClose}>Cancel</button><button className="btn" disabled={busy} onClick={save}>Send</button></>}>
      <FormAlert msg={msg} />
      {kids.length > 1 && <div className="field"><label htmlFor="lv-k">Child</label><select id="lv-k" value={f.studentId} onChange={(e) => setF({ ...f, studentId: e.target.value })}>{kids.map((k) => <option key={k.id} value={k.id}>{k.name}</option>)}</select></div>}
      <div className="form-grid">
        <div className="field"><label htmlFor="lv-f">From</label><input id="lv-f" type="date" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value, to: e.target.value > f.to ? e.target.value : f.to })} /><FieldErr errs={errs} k="from" /></div>
        <div className="field"><label htmlFor="lv-t">To</label><input id="lv-t" type="date" value={f.to} min={f.from} onChange={(e) => setF({ ...f, to: e.target.value })} /><FieldErr errs={errs} k="to" /></div>
      </div>
      <div className="field"><label htmlFor="lv-r">Reason</label><textarea id="lv-r" value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} placeholder="e.g. Fever since last night" /><FieldErr errs={errs} k="reason" /></div>
    </Modal>
  );
}

// ================= Guardian home (and a K-12 student's "My class") =================
export function FamilyHome() {
  const { user } = useApp();
  const nav = useNavigate();
  const st = useApi('/k12/family');
  const [pick, setPick] = useState(0);
  return (
    <Async state={st}>
      {(d) => {
        const c = d.children[Math.min(pick, d.children.length - 1)];
        const todayName = DAY_IDX[new Date().getDay()];
        const todays = c.routine.filter((p) => p.day === todayName);
        const a = c.attendance;
        return (
          <div className="ac">
            {user.role === 'parent' && <div className="ac-hello"><h2>{greet()}, {firstName(user)}</h2></div>}
            {d.children.length > 1 && (
              <div className="seg" role="group" aria-label="Child">{d.children.map((k, i) => <button key={k.id} aria-pressed={i === pick} onClick={() => setPick(i)}>{k.name.split(' ')[0]}</button>)}</div>
            )}
            <div className="card card-pad k-kid">
              <span className="avatar">{c.name.split(' ').map((x) => x[0]).slice(0, 2).join('')}</span>
              <div><b>{c.name}</b><div className="muted small">{c.group} · Roll {c.sid}{c.classTeacher ? ` · Class teacher: ${c.classTeacher}` : ''}</div></div>
            </div>
            <div className="ac-cols">
              <div className="ac">
                <section className="card card-pad">
                  <div className="row-between"><h3 className="sec-title">Attendance (last 30 days)</h3><b className={a.percent != null && a.percent < 80 ? 'bad-text' : 'ok-text'}>{a.percent != null ? `${a.percent}%` : '—'}</b></div>
                  <div className="k-days">{a.recent.slice().reverse().map((r) => <span key={r.date} className={`k-day m-${r.mark}`} title={`${r.date}: ${MARK_NAME[r.mark]}`}><small>{dd(r.date).split(' ')[0]}</small>{r.mark}</span>)}</div>
                  <p className="muted small mt-s">{a.absent} absent in {a.days} school days.</p>
                </section>
                <section className="card card-pad">
                  <div className="row-between"><h3 className="sec-title">Homework</h3><button className="btn sm ghost" onClick={() => nav('/hub')}>ClassHub</button></div>
                  {c.homework.length ? <ul className="sb-chosen">{c.homework.map((h) => <li key={h.id}><span><b>{h.title}</b><br /><small className="muted">{h.course}{h.due ? ` · due ${fmtStamp(h.due)}` : ''}</small></span>{h.done ? <span className="pill done">Done</span> : <span className="pill warn">To do</span>}</li>)}</ul> : <p className="muted">No homework due.</p>}
                </section>
                <section className="card card-pad">
                  <h3 className="sec-title">Latest marks</h3>
                  {c.marks.length ? <ul className="sb-chosen">{c.marks.map((m, i) => <li key={i}><span>{m.title}<br /><small className="muted">{m.course}</small></span><b>{m.score}{m.max ? `/${m.max}` : ''}</b></li>)}</ul> : <p className="muted">No marks yet.</p>}
                </section>
              </div>
              <aside className="ac-side">
                <section className="card card-pad">
                  <div className="lbl">Today's classes</div>
                  {todays.length ? <ul className="sb-chosen">{todays.map((p, i) => <li key={i}><span><b>{p.subject}</b><br /><small className="muted">{fmtTime(p.start)}–{fmtTime(p.end)}{p.room ? ` · ${p.room}` : ''}</small></span></li>)}</ul> : <p className="muted small">No classes today.</p>}
                </section>
                <section className="card card-pad">
                  <div className="row-between"><span className="lbl">Leave</span><button className="btn sm ghost" onClick={() => nav('/leaves')}>Apply</button></div>
                  {c.leaves.length ? <ul className="sb-chosen">{c.leaves.map((l) => <li key={l.id}><span>{dd(l.from)}{l.to !== l.from ? `–${dd(l.to)}` : ''}<br /><small className="muted">{l.reason}</small></span><span className={`pill ${l.status === 'approved' ? 'done' : l.status === 'declined' ? 'bad' : 'warn'}`}>{l.status}</span></li>)}</ul> : <p className="muted small">No applications.</p>}
                </section>
              </aside>
            </div>
            {c.routine.length > 0 && (<section><h3 className="sec-title">Class routine</h3><WeekGrid sections={asSections(c.routine)} /></section>)}
          </div>
        );
      }}
    </Async>
  );
}

// ================= Admin / principal =================
export function SchoolToday() {
  const st = useApi('/k12/overview');
  const [run, busy, , msg] = useSave();
  const [routine, setRoutine] = useState(null);
  async function setCT(group, userId) { if (await run(() => api('/k12/class-teachers', { method: 'PUT', body: { group, userId } }), 'Class teacher saved.')) st.reload(); }
  return (
    <Async state={st}>
      {(d) => (
        <>
          <div className="stats k-stats">
            <div className="stat card card-pad"><small className="muted">Present today</small><b>{d.percent != null ? `${d.percent}%` : '—'}</b></div>
            <div className="stat card card-pad"><small className="muted">Classes not taken</small><b className={d.notTaken.length ? 'warn-text' : ''}>{d.notTaken.length}</b></div>
            <div className="stat card card-pad"><small className="muted">Leave waiting</small><b>{d.pendingLeave}</b></div>
            <div className="stat card card-pad"><small className="muted">Guardians on Campusly</small><b>{d.guardians}</b></div>
          </div>
          <FormAlert msg={msg} />
          <div className="tbl-wrap card mt">
            <table className="tbl reg-tbl">
              <thead><tr><th>Class</th><th>Students</th><th>Today</th><th>Class teacher</th><th /></tr></thead>
              <tbody>{d.rows.map((r) => (
                <tr key={r.group}>
                  <td><b>{r.group}</b></td><td>{r.students}</td>
                  <td>{r.taken ? <>{r.present} present · <span className={r.absent ? 'bad-text' : ''}>{r.absent} absent</span>{r.leave ? ` · ${r.leave} leave` : ''}</> : <span className="warn-text">Not taken</span>}</td>
                  <td><select aria-label={`Class teacher of ${r.group}`} value={r.classTeacherId || ''} disabled={busy} onChange={(e) => setCT(r.group, e.target.value)}><option value="">Not set</option>{d.teachers.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></td>
                  <td><button className="btn sm ghost" onClick={() => setRoutine(r.group)}>Routine</button></td>
                </tr>
              ))}</tbody>
            </table>
          </div>
          {routine && <RoutineEditor group={routine} onClose={() => setRoutine(null)} />}
        </>
      )}
    </Async>
  );
}

function RoutineEditor({ group, onClose }) {
  const st = useApi(`/k12/routine/${encodeURIComponent(group)}`);
  const [rows, setRows] = useState(null);
  const [run, busy, , msg] = useSave();
  return (
    <Modal wide title={`${group} routine`} sub="Periods cannot overlap, and a teacher cannot be in two classes at once." onClose={onClose}
      footer={<><button className="btn ghost" onClick={onClose}>Close</button><button className="btn" disabled={busy || !rows} onClick={async () => { if (await run(() => api(`/k12/routine/${encodeURIComponent(group)}`, { method: 'PUT', body: { periods: rows } }), 'Routine saved.')) onClose(); }}>Save routine</button></>}>
      <FormAlert msg={msg} />
      <Async state={st}>
        {(d) => {
          const list = rows || d.periods;
          const set = (i, k, v) => setRows(list.map((p, j) => (j === i ? { ...p, [k]: v } : p)));
          return (
            <>
              <div className="k-rt">
                {list.map((p, i) => (
                  <div key={i} className="k-rtrow">
                    <select aria-label="Day" value={p.day} onChange={(e) => set(i, 'day', e.target.value)}>{['Sat', 'Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri'].map((x) => <option key={x}>{x}</option>)}</select>
                    <input aria-label="Start" type="time" value={p.start} onChange={(e) => set(i, 'start', e.target.value)} />
                    <input aria-label="End" type="time" value={p.end} onChange={(e) => set(i, 'end', e.target.value)} />
                    <input aria-label="Subject" value={p.subject} onChange={(e) => set(i, 'subject', e.target.value)} placeholder="Subject" />
                    <select aria-label="Teacher" value={p.teacherId || ''} onChange={(e) => set(i, 'teacherId', e.target.value || null)}><option value="">Teacher…</option>{d.teachers.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select>
                    <button className="icon-btn" aria-label="Remove period" onClick={() => setRows(list.filter((_, j) => j !== i))}><Icon name="x" size={16} /></button>
                  </div>
                ))}
              </div>
              <button className="btn sm ghost mt-s" onClick={() => setRows([...list, { day: 'Sun', start: '09:00', end: '09:45', subject: '', teacherId: null, room: '' }])}><Icon name="plus" size={14} /> Add a period</button>
            </>
          );
        }}
      </Async>
    </Modal>
  );
}
