import { useState } from 'react';
import Icon from '../../components/Icon';
import Modal, { FieldErr, FormAlert, useSave } from '../../components/Modal';
import { Async, Empty } from '../../components/ui';
import { api } from '../../lib/api';
import { useApi } from '../../lib/useApi';
import { fmtDay, fmtStamp } from '../../lib/format';
import { meetText } from '../../components/WeekGrid';
import '../../registration.css';

const DAYS = ['Sat', 'Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
const MODES = [['in_person', 'In person'], ['online', 'Online'], ['hybrid', 'Hybrid']];
const toLocal = (iso) => { if (!iso) return ''; const d = new Date(iso); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); };
const fromLocal = (v) => (v ? new Date(v).toISOString() : '');

// Registrar desk. The central registrar office runs terms, holds and who the department registrars are;
// department registrars run their own courses, sections, opening time and credit limits.
export default function Registrar() {
  const ov = useApi('/registration/admin/overview');
  const [tab, setTab] = useState('sections');
  return (
    <Async state={ov}>
      {(o) => {
        const tabs = [['sections', 'Sections'], ['catalog', 'Courses'], ['window', 'Opening time and credits'], ['programs', 'Degree programs'],
          ...(o.central ? [['terms', 'Terms'], ['holds', 'Registration holds'], ['people', 'Department registrars']] : [])];
        const term = o.terms.find((t) => t.id === o.current);
        return (
          <>
            <p className="muted">{o.central ? 'You run registration for every department.' : `You are the registrar for ${o.depts.join(', ')}.`} {term ? `Current term: ${term.name} (${term.status}).` : 'No term yet.'}</p>
            <div className="tabs mt" role="tablist">
              {tabs.map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>{l}</button>)}
            </div>
            {!term && !['terms', 'people', 'programs', 'catalog'].includes(tab) ? <Empty text={o.central ? 'Create a term first (Terms tab).' : 'The registrar office has not opened a term yet.'} /> : (
              <>
                {tab === 'sections' && <Sections o={o} term={term} />}
                {tab === 'catalog' && <Catalog o={o} />}
                {tab === 'window' && <Window o={o} term={term} reload={ov.reload} />}
                {tab === 'terms' && <Terms o={o} reload={ov.reload} />}
                {tab === 'programs' && <Programs />}
                {tab === 'holds' && <RegHolds />}
                {tab === 'people' && <People o={o} reload={ov.reload} />}
              </>
            )}
          </>
        );
      }}
    </Async>
  );
}

function DeptPick({ o, dept, setDept }) {
  if (o.depts.length < 2) return null;
  return (
    <select aria-label="Department" value={dept} onChange={(e) => setDept(e.target.value)}>
      <option value="">All my departments</option>
      {o.depts.map((d) => <option key={d}>{d}</option>)}
    </select>
  );
}

// ---------- Sections ----------
function Sections({ o, term }) {
  const [dept, setDept] = useState('');
  const st = useApi(`/registration/admin/sections?termId=${term.id}${dept ? `&dept=${encodeURIComponent(dept)}` : ''}`);
  const [edit, setEdit] = useState(null);
  const [people, setPeople] = useState(null);
  return (
    <>
      <div className="toolbar row-between"><DeptPick o={o} dept={dept} setDept={setDept} /><button className="btn" onClick={() => setEdit({})}><Icon name="plus" size={16} /> New section</button></div>
      <Async state={st}>
        {(d) => (d.sections.length ? (
          <div className="tbl-wrap card mt-s">
            <table className="tbl reg-tbl">
              <thead><tr><th>Course</th><th>Sec</th><th>Times</th><th>Teacher</th><th>Room</th><th>Seats</th><th /></tr></thead>
              <tbody>
                {d.sections.map((s) => (
                  <tr key={s.id}>
                    <td><b>{s.code}</b><br /><small className="muted">{s.title}</small></td>
                    <td>{s.sec}</td>
                    <td className="wrap">{meetText(s)}</td>
                    <td>{s.faculty ? s.faculty.name : <span className="warn-text">Not set</span>}</td>
                    <td>{s.room || s.modeLabel}</td>
                    <td className={s.open ? '' : 'warn-text'}>{s.taken}/{s.seats}{s.waitlist ? ` +${s.waitlist} wait` : ''}</td>
                    <td className="row-end">
                      <button className="btn sm ghost" onClick={() => setPeople(s)}>Students</button>
                      <button className="icon-btn" aria-label={`Edit ${s.code}.${s.sec}`} onClick={() => setEdit(s)}><Icon name="edit" size={16} /></button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <Empty text="No sections yet. Add courses first, then sections." />)}
      </Async>
      {edit && <SectionForm s={edit} term={term} faculty={(st.data && st.data.faculty) || []} onClose={() => setEdit(null)} onDone={() => { setEdit(null); st.reload(); }} />}
      {people && <SectionStudents s={people} all={(st.data && st.data.sections) || []} onClose={() => { setPeople(null); st.reload(); }} />}
    </>
  );
}

function SectionForm({ s, term, faculty, onClose, onDone }) {
  const isNew = !s.id;
  const [f, setF] = useState({
    code: s.code || '', sec: s.sec || '', facultyId: s.faculty ? s.faculty.id : '', room: s.room || '', mode: s.mode || 'in_person',
    seats: s.seats || 40, meetings: s.meetings && s.meetings.length ? s.meetings : [{ day: 'Sun', start: '08:30', end: '10:00' }, { day: 'Tue', start: '08:30', end: '10:00' }],
  });
  const [run, busy, errs, msg] = useSave();
  const setM = (i, k, v) => setF({ ...f, meetings: f.meetings.map((m, j) => (j === i ? { ...m, [k]: v } : m)) });
  async function save() {
    const body = { ...f, termId: term.id, seats: Number(f.seats) };
    const ok = await run(() => (isNew ? api('/registration/admin/sections', { method: 'POST', body }) : api(`/registration/admin/sections/${s.id}`, { method: 'PATCH', body })), isNew ? 'Section added.' : 'Section saved.');
    if (ok) onDone();
  }
  async function del() {
    if (await run(() => api(`/registration/admin/sections/${s.id}`, { method: 'DELETE' }), 'Section deleted.')) onDone();
  }
  return (
    <Modal wide title={isNew ? 'New section' : `${s.code} section ${s.sec}`} onClose={onClose}
      footer={<>{!isNew && <button className="btn ghost danger" disabled={busy} onClick={del}>Delete</button>}<button className="btn ghost" onClick={onClose}>Cancel</button><button className="btn" disabled={busy} onClick={save}>Save</button></>}>
      <FormAlert msg={msg} />
      <div className="form-grid">
        <div className="field"><label htmlFor="sf-c">Course code</label><input id="sf-c" value={f.code} disabled={!isNew} onChange={(e) => setF({ ...f, code: e.target.value.toUpperCase() })} placeholder="CSE360" /><FieldErr errs={errs} k="code" /></div>
        <div className="field"><label htmlFor="sf-s">Section</label><input id="sf-s" value={f.sec} disabled={!isNew} onChange={(e) => setF({ ...f, sec: e.target.value })} placeholder="Next number" /><FieldErr errs={errs} k="sec" /></div>
        <div className="field"><label htmlFor="sf-n">Seats</label><input id="sf-n" type="number" min="1" value={f.seats} onChange={(e) => setF({ ...f, seats: e.target.value })} /><FieldErr errs={errs} k="seats" /></div>
      </div>
      <div className="form-grid">
        <div className="field"><label htmlFor="sf-f">Teacher</label><select id="sf-f" value={f.facultyId} onChange={(e) => setF({ ...f, facultyId: e.target.value })}><option value="">Not set yet</option>{faculty.map((t) => <option key={t.id} value={t.id}>{t.name}{t.dept ? ` (${t.dept})` : ''}</option>)}</select><FieldErr errs={errs} k="facultyId" /></div>
        <div className="field"><label htmlFor="sf-r">Room</label><input id="sf-r" value={f.room} onChange={(e) => setF({ ...f, room: e.target.value })} placeholder="Room 431" /></div>
        <div className="field"><label htmlFor="sf-m">Mode</label><select id="sf-m" value={f.mode} onChange={(e) => setF({ ...f, mode: e.target.value })}>{MODES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
      </div>
      <div className="lbl mt-s">Class times</div>
      {f.meetings.map((m, i) => (
        <div className="meet-row" key={i}>
          <select aria-label="Day" value={m.day} onChange={(e) => setM(i, 'day', e.target.value)}>{DAYS.map((d) => <option key={d}>{d}</option>)}</select>
          <input aria-label="Start" type="time" value={m.start} onChange={(e) => setM(i, 'start', e.target.value)} />
          <input aria-label="End" type="time" value={m.end} onChange={(e) => setM(i, 'end', e.target.value)} />
          <button className="icon-btn" aria-label="Remove time" onClick={() => setF({ ...f, meetings: f.meetings.filter((_, j) => j !== i) })}><Icon name="x" size={16} /></button>
        </div>
      ))}
      <FieldErr errs={errs} k="meetings" />
      <button className="btn sm ghost" onClick={() => setF({ ...f, meetings: [...f.meetings, { day: 'Thu', start: '08:30', end: '10:00' }] })}><Icon name="plus" size={14} /> Add a time</button>
    </Modal>
  );
}

function SectionStudents({ s, all, onClose }) {
  const st = useApi(`/registration/admin/sections/${s.id}/students`);
  const [who, setWho] = useState('');
  const [move, setMove] = useState(null);
  const [run, busy, , msg] = useSave();
  const others = all.filter((x) => x.code === s.code && x.id !== s.id);
  async function add() {
    if (await run(() => api(`/registration/admin/sections/${s.id}/add`, { method: 'POST', body: { student: who } }), 'Student added.')) { setWho(''); st.reload(); }
  }
  async function remove(u) {
    if (await run(() => api(`/registration/admin/sections/${s.id}/remove`, { method: 'POST', body: { studentId: u.id } }), `${u.name} removed.`)) st.reload();
  }
  async function doMove(u, to) {
    if (await run(() => api(`/registration/admin/sections/${s.id}/move`, { method: 'POST', body: { studentId: u.id, toSectionId: to } }), `${u.name} moved.`)) { setMove(null); st.reload(); }
  }
  return (
    <Modal wide title={`${s.code} section ${s.sec}`} sub="Adding here skips the seat limit and the prerequisite check. Clashes are still refused." onClose={onClose}>
      <FormAlert msg={msg} />
      <div className="input-row"><input aria-label="Student ID or email" value={who} onChange={(e) => setWho(e.target.value)} placeholder="Student ID, e.g. 2023-1-60-145" /><button className="btn" disabled={busy || who.trim().length < 4} onClick={add}>Add</button></div>
      <Async state={st}>
        {(d) => (
          <>
            <div className="lbl mt">Registered ({d.enrolled.length})</div>
            {d.enrolled.length ? (
              <ul className="sb-chosen">
                {d.enrolled.map((u) => (
                  <li key={u.id}>
                    <span>{u.name} <small className="muted">{u.sid}, {u.dept}</small></span>
                    <span className="row-end">
                      {others.length > 0 && (move === u.id ? (
                        <select aria-label="Move to section" defaultValue="" onChange={(e) => e.target.value && doMove(u, e.target.value)}><option value="">Move to…</option>{others.map((x) => <option key={x.id} value={x.id}>Section {x.sec} ({x.taken}/{x.seats})</option>)}</select>
                      ) : <button className="btn sm ghost" onClick={() => setMove(u.id)}>Move</button>)}
                      <button className="btn sm ghost danger" disabled={busy} onClick={() => remove(u)}>Remove</button>
                    </span>
                  </li>
                ))}
              </ul>
            ) : <p className="muted">No one yet.</p>}
            {d.waitlist.length > 0 && (
              <>
                <div className="lbl mt">Waitlist</div>
                <ol className="plain-list">{d.waitlist.map((u) => <li key={u.id}>{u.name} <small className="muted">{u.sid}</small></li>)}</ol>
              </>
            )}
          </>
        )}
      </Async>
    </Modal>
  );
}

// ---------- Courses (catalog) ----------
function Catalog({ o }) {
  const [dept, setDept] = useState('');
  const st = useApi(`/registration/admin/catalog${dept ? `?dept=${encodeURIComponent(dept)}` : ''}`);
  const [edit, setEdit] = useState(null);
  return (
    <>
      <div className="toolbar row-between"><DeptPick o={o} dept={dept} setDept={setDept} /><button className="btn" onClick={() => setEdit({})}><Icon name="plus" size={16} /> New course</button></div>
      <Async state={st}>
        {(d) => {
          const mine = d.catalog.filter((c) => o.depts.includes(c.dept));
          return mine.length ? (
            <div className="tbl-wrap card mt-s">
              <table className="tbl reg-tbl">
                <thead><tr><th>Code</th><th>Title</th><th>Credits</th><th>Prerequisites</th><th>Dept</th><th /></tr></thead>
                <tbody>{mine.map((c) => (
                  <tr key={c.id}><td><b>{c.code}</b></td><td className="wrap">{c.title}</td><td>{c.credits}</td><td>{c.prereqs.join(', ') || '—'}</td><td>{c.dept}</td>
                    <td><button className="icon-btn" aria-label={`Edit ${c.code}`} onClick={() => setEdit(c)}><Icon name="edit" size={16} /></button></td></tr>
                ))}</tbody>
              </table>
            </div>
          ) : <Empty text="No courses yet." />;
        }}
      </Async>
      {edit && <CourseForm c={edit} depts={o.depts} onClose={() => setEdit(null)} onDone={() => { setEdit(null); st.reload(); }} />}
    </>
  );
}

function CourseForm({ c, depts, onClose, onDone }) {
  const isNew = !c.id;
  const [f, setF] = useState({ code: c.code || '', title: c.title || '', credits: c.credits || 3, dept: c.dept || depts[0], prereqs: (c.prereqs || []).join(', ') });
  const [run, busy, errs, msg] = useSave();
  async function save() {
    const body = { ...f, credits: Number(f.credits) };
    if (await run(() => (isNew ? api('/registration/admin/catalog', { method: 'POST', body }) : api(`/registration/admin/catalog/${c.id}`, { method: 'PATCH', body })), 'Course saved.')) onDone();
  }
  return (
    <Modal title={isNew ? 'New course' : c.code} onClose={onClose}
      footer={<><button className="btn ghost" onClick={onClose}>Cancel</button><button className="btn" disabled={busy} onClick={save}>Save</button></>}>
      <FormAlert msg={msg} />
      <div className="form-grid">
        <div className="field"><label htmlFor="cf-c">Code</label><input id="cf-c" value={f.code} disabled={!isNew} onChange={(e) => setF({ ...f, code: e.target.value.toUpperCase() })} placeholder="CSE411" /><FieldErr errs={errs} k="code" /></div>
        <div className="field"><label htmlFor="cf-k">Credits</label><input id="cf-k" type="number" step="0.5" value={f.credits} onChange={(e) => setF({ ...f, credits: e.target.value })} /><FieldErr errs={errs} k="credits" /></div>
      </div>
      <div className="field"><label htmlFor="cf-t">Title</label><input id="cf-t" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /><FieldErr errs={errs} k="title" /></div>
      <div className="form-grid">
        <div className="field"><label htmlFor="cf-d">Department</label><select id="cf-d" value={f.dept} disabled={!isNew} onChange={(e) => setF({ ...f, dept: e.target.value })}>{depts.map((d) => <option key={d}>{d}</option>)}</select></div>
        <div className="field"><label htmlFor="cf-p">Prerequisites</label><input id="cf-p" value={f.prereqs} onChange={(e) => setF({ ...f, prereqs: e.target.value })} placeholder="CSE207, CSE209" /><FieldErr errs={errs} k="prereqs" /></div>
      </div>
      <p className="hint">Students who have not passed a prerequisite cannot add the course.</p>
    </Modal>
  );
}

// ---------- Department opening time and credit limits ----------
function Window({ o, term, reload }) {
  return (
    <div className="grid2 mt-s">
      {o.depts.map((d) => <DeptWindow key={d} dept={d} term={term} reload={reload} />)}
    </div>
  );
}
function DeptWindow({ dept, term, reload }) {
  const r = (term.depts || {})[dept] || {};
  const [f, setF] = useState({ opensAt: toLocal(r.opensAt), min: r.min ?? term.minCredits, max: r.max ?? term.maxCredits });
  const [run, busy, errs, msg] = useSave();
  async function save() {
    if (await run(() => api(`/registration/admin/terms/${term.id}/depts/${encodeURIComponent(dept)}`, { method: 'PATCH', body: { ...f, opensAt: fromLocal(f.opensAt) } }), `${dept} saved.`)) reload();
  }
  return (
    <div className="card card-pad">
      <b>{dept}</b>
      <p className="muted small">{r.opensAt ? `Opens ${fmtStamp(r.opensAt)}` : 'Opening time not set: its students cannot register.'}</p>
      <FormAlert msg={msg} />
      <div className="field"><label htmlFor={`w-${dept}`}>Registration opens</label><input id={`w-${dept}`} type="datetime-local" value={f.opensAt} onChange={(e) => setF({ ...f, opensAt: e.target.value })} /><FieldErr errs={errs} k="opensAt" /></div>
      <div className="form-grid">
        <div className="field"><label htmlFor={`mn-${dept}`}>Min credits</label><input id={`mn-${dept}`} type="number" value={f.min} onChange={(e) => setF({ ...f, min: e.target.value })} /><FieldErr errs={errs} k="min" /></div>
        <div className="field"><label htmlFor={`mx-${dept}`}>Max credits</label><input id={`mx-${dept}`} type="number" value={f.max} onChange={(e) => setF({ ...f, max: e.target.value })} /><FieldErr errs={errs} k="max" /></div>
      </div>
      <button className="btn sm" disabled={busy} onClick={save}>Save</button>
    </div>
  );
}

// ---------- Terms (central) ----------
function Terms({ o, reload }) {
  const [edit, setEdit] = useState(null);
  return (
    <>
      <div className="toolbar row-end"><button className="btn" onClick={() => setEdit({})}><Icon name="plus" size={16} /> New term</button></div>
      {o.terms.length ? (
        <div className="tbl-wrap card mt-s">
          <table className="tbl reg-tbl">
            <thead><tr><th>Term</th><th>Status</th><th>Classes</th><th>Add/drop ends</th><th>Credits</th><th /></tr></thead>
            <tbody>{o.terms.map((t) => (
              <tr key={t.id}><td><b>{t.name}</b></td><td>{t.status}</td><td>{t.classesStart ? `${fmtDay(t.classesStart)} – ${fmtDay(t.classesEnd)}` : '—'}</td><td>{fmtDay(t.addDropEnds)}</td><td>{t.minCredits}–{t.maxCredits}</td>
                <td><button className="icon-btn" aria-label={`Edit ${t.name}`} onClick={() => setEdit(t)}><Icon name="edit" size={16} /></button></td></tr>
            ))}</tbody>
          </table>
        </div>
      ) : <Empty text="No terms yet." />}
      {edit && <TermForm t={edit} onClose={() => setEdit(null)} onDone={() => { setEdit(null); reload(); }} />}
    </>
  );
}
function TermForm({ t, onClose, onDone }) {
  const isNew = !t.id;
  const [f, setF] = useState({ name: t.name || '', classesStart: toLocal(t.classesStart).slice(0, 10), classesEnd: toLocal(t.classesEnd).slice(0, 10), addDropEnds: toLocal(t.addDropEnds), minCredits: t.minCredits ?? 9, maxCredits: t.maxCredits ?? 15, status: t.status || 'planning' });
  const [run, busy, errs, msg] = useSave();
  async function save() {
    const body = { ...f, addDropEnds: fromLocal(f.addDropEnds), minCredits: Number(f.minCredits), maxCredits: Number(f.maxCredits) };
    if (isNew) delete body.status;
    if (await run(() => (isNew ? api('/registration/admin/terms', { method: 'POST', body }) : api(`/registration/admin/terms/${t.id}`, { method: 'PATCH', body })), 'Term saved.')) onDone();
  }
  return (
    <Modal title={isNew ? 'New term' : t.name} sub="Each department then sets its own opening time." onClose={onClose}
      footer={<><button className="btn ghost" onClick={onClose}>Cancel</button><button className="btn" disabled={busy} onClick={save}>Save</button></>}>
      <FormAlert msg={msg} />
      <div className="field"><label htmlFor="tf-n">Name</label><input id="tf-n" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Spring 2027" /><FieldErr errs={errs} k="name" /></div>
      <div className="form-grid">
        <div className="field"><label htmlFor="tf-s">Classes start</label><input id="tf-s" type="date" value={f.classesStart} onChange={(e) => setF({ ...f, classesStart: e.target.value })} /></div>
        <div className="field"><label htmlFor="tf-e">Classes end</label><input id="tf-e" type="date" value={f.classesEnd} onChange={(e) => setF({ ...f, classesEnd: e.target.value })} /></div>
      </div>
      <div className="field"><label htmlFor="tf-a">Add/drop ends</label><input id="tf-a" type="datetime-local" value={f.addDropEnds} onChange={(e) => setF({ ...f, addDropEnds: e.target.value })} /><FieldErr errs={errs} k="addDropEnds" /></div>
      <div className="form-grid">
        <div className="field"><label htmlFor="tf-mn">Default min credits</label><input id="tf-mn" type="number" value={f.minCredits} onChange={(e) => setF({ ...f, minCredits: e.target.value })} /><FieldErr errs={errs} k="minCredits" /></div>
        <div className="field"><label htmlFor="tf-mx">Default max credits</label><input id="tf-mx" type="number" value={f.maxCredits} onChange={(e) => setF({ ...f, maxCredits: e.target.value })} /><FieldErr errs={errs} k="maxCredits" /></div>
      </div>
      {!isNew && (
        <div className="field"><label htmlFor="tf-st">Status</label>
          <select id="tf-st" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}><option value="planning">Planning (students can only look)</option><option value="open">Open for registration</option><option value="closed">Closed</option></select></div>
      )}
    </Modal>
  );
}

// ---------- Registration holds (central) ----------
function RegHolds() {
  const st = useApi('/registration/admin/holds');
  const [f, setF] = useState({ student: '', kind: 'fees', reason: '' });
  const [run, busy, errs, msg] = useSave();
  async function add() {
    if (await run(() => api('/registration/admin/holds', { method: 'POST', body: f }), 'Hold placed. The student was told.')) { setF({ student: '', kind: 'fees', reason: '' }); st.reload(); }
  }
  async function lift(h) {
    if (await run(() => api(`/registration/admin/holds/${h.student.id}/${h.id}/lift`, { method: 'POST' }), 'Hold lifted.')) st.reload();
  }
  return (
    <Async state={st}>
      {(d) => (
        <>
          <div className="card card-pad">
            <b>Place a hold</b>
            <p className="muted small">A student with a hold cannot register until you lift it.</p>
            <FormAlert msg={msg} />
            <div className="form-grid">
              <div className="field"><label htmlFor="rh-s">Student ID or email</label><input id="rh-s" value={f.student} onChange={(e) => setF({ ...f, student: e.target.value })} /><FieldErr errs={errs} k="student" /></div>
              <div className="field"><label htmlFor="rh-k">Kind</label><select id="rh-k" value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}>{Object.entries(d.kinds).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
            </div>
            <div className="field"><label htmlFor="rh-r">What must they do?</label><input id="rh-r" value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} placeholder="e.g. Pay the Fall 2026 balance at Accounts." /><FieldErr errs={errs} k="reason" /></div>
            <button className="btn sm" disabled={busy} onClick={add}>Place hold</button>
          </div>
          {d.holds.length ? (
            <ul className="hold-list mt">
              {d.holds.map((h) => (
                <li key={h.id} className="card card-pad">
                  <div className="row-between"><b>{h.student.name}</b><small className="muted">{fmtStamp(h.at)}</small></div>
                  <small className="muted">{h.student.sid}, {h.student.dept}. {h.kindLabel}, by {h.by}.</small>
                  <p className="mt-s">{h.reason}</p>
                  <button className="btn sm ghost mt-s" disabled={busy} onClick={() => lift(h)}>Lift hold</button>
                </li>
              ))}
            </ul>
          ) : <Empty text="No registration holds." />}
        </>
      )}
    </Async>
  );
}

// ---------- Department registrars (central) ----------
function People({ o, reload }) {
  return (
    <div className="grid2 mt-s">
      {o.allDepts.map((d) => <DeptPeople key={d} dept={d} o={o} reload={reload} />)}
    </div>
  );
}
function DeptPeople({ dept, o, reload }) {
  const [ids, setIds] = useState((o.deptRegistrars[dept] || []).map((u) => u.id));
  const [pick, setPick] = useState('');
  const [run, busy, , msg] = useSave();
  const byId = Object.fromEntries(o.people.map((u) => [u.id, u]));
  async function save(next) {
    setIds(next);
    if (await run(() => api('/registration/admin/dept-registrars', { method: 'PUT', body: { dept, userIds: next } }), `${dept} registrars saved.`)) reload();
  }
  return (
    <div className="card card-pad">
      <b>{dept}</b>
      <FormAlert msg={msg} />
      <ul className="sb-chosen">
        {ids.map((id) => <li key={id}><span>{byId[id] ? byId[id].name : 'Someone'}</span><button className="icon-btn" aria-label="Remove" disabled={busy} onClick={() => save(ids.filter((x) => x !== id))}><Icon name="x" size={16} /></button></li>)}
      </ul>
      {!ids.length && <p className="muted small">No department registrar yet. The registrar office handles it.</p>}
      <div className="input-row mt-s">
        <select aria-label={`Add a registrar for ${dept}`} value={pick} onChange={(e) => setPick(e.target.value)}>
          <option value="">Add a teacher or staff…</option>
          {o.people.filter((u) => !ids.includes(u.id)).map((u) => <option key={u.id} value={u.id}>{u.name}{u.dept ? ` (${u.dept})` : ''}</option>)}
        </select>
        <button className="btn sm" disabled={!pick || busy} onClick={() => { save([...ids, pick]); setPick(''); }}>Add</button>
      </div>
    </div>
  );
}

// ---------- Degree programs: requirement blocks used by the degree audit ----------
function Programs() {
  const st = useApi('/account/programs');
  const [dept, setDept] = useState('');
  return (
    <Async state={st}>
      {(d) => {
        const cur = dept || d.depts[0];
        return (
          <>
            {d.depts.length > 1 && <div className="toolbar"><select aria-label="Department" value={cur} onChange={(e) => setDept(e.target.value)}>{d.depts.map((x) => <option key={x}>{x}</option>)}</select></div>}
            <ProgramForm key={cur} dept={cur} p={d.programs[cur]} onDone={st.reload} />
          </>
        );
      }}
    </Async>
  );
}
function ProgramForm({ dept, p, onDone }) {
  const [f, setF] = useState(() => ({
    name: (p && p.name) || `B.Sc. in ${dept}`, totalCredits: (p && p.totalCredits) || 140, minCgpa: (p && p.minCgpa) || 2.5,
    blocks: ((p && p.blocks) || [{ name: `${dept} core`, kind: 'all', courses: [] }]).map((b) => ({ ...b, courses: (b.courses || []).join(', ') })),
  }));
  const [run, busy, errs, msg] = useSave();
  const setB = (i, k, v) => setF({ ...f, blocks: f.blocks.map((b, j) => (j === i ? { ...b, [k]: v } : b)) });
  async function save() {
    const body = { ...f, totalCredits: Number(f.totalCredits), minCgpa: Number(f.minCgpa), blocks: f.blocks.map((b) => ({ ...b, credits: Number(b.credits) || undefined })) };
    if (await run(() => api(`/account/programs/${encodeURIComponent(dept)}`, { method: 'PUT', body }), `${dept} program saved. Students see it in their degree audit.`)) onDone();
  }
  return (
    <div className="card card-pad mt-s">
      <FormAlert msg={msg} />
      <div className="form-grid">
        <div className="field"><label htmlFor="pg-n">Degree name</label><input id="pg-n" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /><FieldErr errs={errs} k="name" /></div>
        <div className="field"><label htmlFor="pg-t">Total credits</label><input id="pg-t" type="number" value={f.totalCredits} onChange={(e) => setF({ ...f, totalCredits: e.target.value })} /><FieldErr errs={errs} k="totalCredits" /></div>
        <div className="field"><label htmlFor="pg-c">Minimum CGPA</label><input id="pg-c" type="number" step="0.01" value={f.minCgpa} onChange={(e) => setF({ ...f, minCgpa: e.target.value })} /><FieldErr errs={errs} k="minCgpa" /></div>
      </div>
      <div className="lbl mt-s">Requirement blocks</div>
      {f.blocks.map((b, i) => (
        <div key={i} className="card card-pad mt-s" style={{ background: 'var(--sunken)' }}>
          <div className="form-grid">
            <div className="field"><label htmlFor={`pb-n${i}`}>Block name</label><input id={`pb-n${i}`} value={b.name} onChange={(e) => setB(i, 'name', e.target.value)} placeholder="CSE core" /></div>
            <div className="field"><label htmlFor={`pb-k${i}`}>Rule</label><select id={`pb-k${i}`} value={b.kind} onChange={(e) => setB(i, 'kind', e.target.value)}><option value="all">All courses required</option><option value="choose">Choose some credits</option></select></div>
            {b.kind === 'choose' && <div className="field"><label htmlFor={`pb-c${i}`}>Credits to choose</label><input id={`pb-c${i}`} type="number" value={b.credits || ''} onChange={(e) => setB(i, 'credits', e.target.value)} /></div>}
          </div>
          <div className="field"><label htmlFor={`pb-l${i}`}>Courses (codes, separated by commas)</label><input id={`pb-l${i}`} value={b.courses} onChange={(e) => setB(i, 'courses', e.target.value)} placeholder="CSE103, CSE106, CSE110" /><FieldErr errs={errs} k={`blocks.${i}`} /></div>
          <button className="btn sm ghost danger" onClick={() => setF({ ...f, blocks: f.blocks.filter((_, j) => j !== i) })}>Remove block</button>
        </div>
      ))}
      <div className="row-between mt">
        <button className="btn sm ghost" onClick={() => setF({ ...f, blocks: [...f.blocks, { name: '', kind: 'choose', credits: 6, courses: '' }] })}><Icon name="plus" size={14} /> Add a block</button>
        <button className="btn" disabled={busy} onClick={save}>Save program</button>
      </div>
    </div>
  );
}
