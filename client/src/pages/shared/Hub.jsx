import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useNavigate, useParams } from 'react-router-dom';
import Icon from '../../components/Icon';
import Modal, { FieldErr, FormAlert, useSave } from '../../components/Modal';
import { Async, Empty } from '../../components/ui';
import { api, getToken } from '../../lib/api';
import { useApi } from '../../lib/useApi';
import { fmtStamp } from '../../lib/format';
import '../../registration.css';
import '../../hub.css';
import '../../k12.css';

// Words differ: CourseHub at universities, ClassHub at schools and colleges.
const WORDS = {
  uni: { hub: 'CourseHub', post: 'Announcements', postOne: 'Announcement', content: 'Content', contentOne: 'Content', task: 'Assignments', taskOne: 'Assignment', quiz: 'Quizzes', quizOne: 'Quiz', thread: 'Discussions', grades: 'Grades', people: 'Classlist', unit: 'Module', attendance: 'Attendance' },
  k12: { hub: 'ClassHub', post: 'Notices', postOne: 'Notice', content: 'Class notes', contentOne: 'Class note', task: 'Homework', taskOne: 'Homework', quiz: 'Class tests', quizOne: 'Class test', grades: 'Marks', people: 'Students', unit: 'Chapter' },
};
const due = (iso) => (iso ? fmtStamp(iso) : '');
const isPast = (iso) => iso && new Date(iso) < new Date();

export function HubList() {
  const st = useApi('/hub');
  const nav = useNavigate();
  return (
    <Async state={st}>
      {(d) => {
        const w = d.k12 ? WORDS.k12 : WORDS.uni;
        return d.courses.length ? (
          <div className="hub-grid">
            {d.courses.map((c) => (
              <button key={c.code} className="card hub-card" onClick={() => nav(`/hub/${encodeURIComponent(c.code)}`)}>
                <span className="hub-band"><b>{c.code}</b></span>
                <span className="hub-cbody">
                  <b>{c.title}</b>
                  <small className="muted">{c.teacher}</small>
                  {c.latest && <small><Icon name="notice" size={14} /> {c.latest}</small>}
                  {c.nextDue ? <small className="warn-text"><Icon name="clock" size={14} /> {c.nextDue.title}, due {due(c.nextDue.due)}</small> : <small className="muted">Nothing due</small>}
                </span>
              </button>
            ))}
          </div>
        ) : <Empty text={`You have no ${d.k12 ? 'subjects' : 'courses'} in ${w.hub} yet.`} />;
      }}
    </Async>
  );
}

export function HubCourse() {
  const { code } = useParams();
  const st = useApi(`/hub/${encodeURIComponent(code)}`);
  const [params] = useSearchParams();
  const [tab, setTab] = useState(params.get('tab') || 'post');
  const [add, setAdd] = useState(null);
  const [open, setOpen] = useState(null);
  return (
    <Async state={st}>
      {(d) => {
        const w = d.k12 ? WORDS.k12 : WORDS.uni;
        const tabs = ['post', 'content', 'task', 'quiz', ...(d.k12 ? [] : ['thread', 'attendance']), 'grades', 'people'];
        const items = d.items.filter((i) => i.kind === tab);
        const canAdd = d.teacher ? ['post', 'content', 'task', 'quiz', 'thread'].includes(tab) : tab === 'thread';
        return (
          <>
            <div className="hub-head card card-pad">
              <div><div className="muted small">{w.hub}</div><h2>{d.course.code} · {d.course.title}</h2><div className="muted small">{d.course.teacher}</div></div>
              {canAdd && <button className="btn" onClick={() => setAdd(tab)}><Icon name="plus" size={16} /> New {w[`${tab}One`] ? w[`${tab}One`].toLowerCase() : 'discussion'}</button>}
            </div>
            <div className="tabs mt" role="tablist">
              {tabs.map((k) => {
                const n = d.items.filter((i) => i.kind === k).length;
                return <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>{w[k]}{n ? <span className="n">{n}</span> : null}</button>;
              })}
            </div>
            {tab === 'attendance' ? <AttendanceTab code={code} />
              : tab === 'grades' ? <Grades code={code} w={w} teacher={d.teacher} />
              : tab === 'people' ? <People d={d} />
                : tab === 'content' ? <Content items={items} w={w} onOpen={setOpen} />
                  : items.length ? (
                    <ul className="hub-items">
                      {items.map((i) => <li key={i.id}><ItemRow i={i} w={w} teacher={d.teacher} onOpen={() => setOpen(i)} /></li>)}
                    </ul>
                  ) : <Empty text={`No ${w[tab].toLowerCase()} yet.`} />}
            {add && <ItemForm kind={add} code={code} w={w} k12={d.k12} onClose={() => setAdd(null)} onDone={() => { setAdd(null); st.reload(); }} />}
            {open && <ItemView i={d.items.find((x) => x.id === open.id) || open} code={code} w={w} teacher={d.teacher} onClose={() => setOpen(null)} reload={st.reload} />}
          </>
        );
      }}
    </Async>
  );
}

function ItemRow({ i, w, teacher, onOpen }) {
  let meta = `${i.author} · ${fmtStamp(i.createdAt)}`;
  let state = null;
  if (i.kind === 'task') {
    meta = i.due ? `Due ${due(i.due)}${i.points ? ` · ${i.points} marks` : ''}` : 'No due date';
    state = teacher ? <span className="pill">{i.submitted} handed in · {i.marked} marked</span>
      : i.mine ? (i.mine.score != null ? <span className="pill done">{i.mine.score}{i.points ? `/${i.points}` : ''}</span> : <span className="pill done">Handed in</span>)
        : <span className={`pill ${isPast(i.due) ? 'bad' : 'warn'}`}>{isPast(i.due) ? 'Missing' : 'To do'}</span>;
  }
  if (i.kind === 'quiz') {
    meta = `${i.count} questions · ${i.total} marks${i.minutes ? ` · ${i.minutes} min` : ''}`;
    state = teacher ? <span className="pill">{i.attempts} taken</span> : i.mine ? <span className="pill done">{i.mine.score}/{i.total}</span> : <span className="pill warn">Not taken</span>;
  }
  if (i.kind === 'thread') meta = `${i.author} · ${i.replies.length} ${i.replies.length === 1 ? 'reply' : 'replies'}`;
  return (
    <button className={`card card-pad hub-row${i.pinned ? ' pinned' : ''}`} onClick={onOpen}>
      <span className="hub-ic"><Icon name={{ post: 'notice', task: 'edit', quiz: 'check', thread: 'chat' }[i.kind] || 'course'} size={18} /></span>
      <span className="hub-rt"><b>{i.pinned && <Icon name="pin" size={14} />} {i.title}</b><small className="muted">{meta}</small>
        {i.kind === 'post' && i.body && <small className="hub-snip">{i.body}</small>}</span>
      {state}
    </button>
  );
}

function Content({ items, w, onOpen }) {
  if (!items.length) return <Empty text={`No ${w.content.toLowerCase()} yet.`} />;
  const units = [...new Set(items.map((i) => i.unit || 'General'))];
  return units.map((u) => (
    <section key={u} className="card hub-unit">
      <div className="hub-uhead"><Icon name="course" size={16} /> {u}</div>
      <ul>{items.filter((i) => (i.unit || 'General') === u).reverse().map((i) => (
        <li key={i.id}><button onClick={() => onOpen(i)}><b>{i.title}</b><small className="muted">{i.link ? 'Has a link · ' : ''}{fmtStamp(i.createdAt)}</small></button></li>
      ))}</ul>
    </section>
  ));
}

// ---------- Opening one item ----------
function ItemView({ i, code, w, teacher, onClose, reload }) {
  const [run, busy, errs, msg] = useSave();
  const [text, setText] = useState('');
  const [link, setLink] = useState('');
  const [answers, setAnswers] = useState([]);
  const [subs, setSubs] = useState(false);
  const base = `/hub/${encodeURIComponent(code)}/items/${i.id}`;
  const after = async (p, ok) => { if (await run(p, ok)) { reload(); return true; } return false; };
  async function remove() { if (await after(() => api(base, { method: 'DELETE' }), 'Removed.')) onClose(); }
  const body = i.body && <div className="hub-body">{i.body}</div>;
  const linkEl = i.link && <a className="btn sm ghost mt-s" href={i.link} target="_blank" rel="noreferrer noopener"><Icon name="link" size={14} /> Open link</a>;
  return (
    <Modal wide title={i.title} sub={i.kind === 'task' && i.due ? `Due ${due(i.due)}` : `${i.author} · ${fmtStamp(i.createdAt)}`} onClose={onClose}
      footer={teacher ? <><button className="btn ghost danger" disabled={busy} onClick={remove}>Remove</button>{(i.kind === 'task' || i.kind === 'quiz') && <button className="btn" onClick={() => setSubs(true)}>{i.kind === 'task' ? 'See work and mark' : 'See results'}</button>}</> : null}>
      <FormAlert msg={msg} />
      {body}{linkEl}
      {i.kind === 'task' && !teacher && (
        i.mine && i.mine.score != null ? (
          <div className="callout mt"><b>Marked: {i.mine.score}{i.points ? ` / ${i.points}` : ''}</b>{i.mine.feedback && <p className="mt-s">{i.mine.feedback}</p>}</div>
        ) : (
          <div className="mt">
            {i.mine && <p className="ok-text small">Handed in {fmtStamp(i.mine.at)}{i.mine.late ? ' (late)' : ''}. You can hand in again until it is marked.</p>}
            <div className="field"><label htmlFor="hv-t">Your answer</label><textarea id="hv-t" value={text} onChange={(e) => setText(e.target.value)} placeholder="Write here, or add a link below" /></div>
            <div className="field"><label htmlFor="hv-l">Link to your file (Google Drive, OneDrive…)</label><input id="hv-l" value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://" /><FieldErr errs={errs} k="link" /></div>
            <button className="btn" disabled={busy || (!text.trim() && !link.trim())} onClick={() => after(() => api(`${base}/submit`, { method: 'POST', body: { text, link } }), 'Handed in.')}>Hand in</button>
          </div>
        )
      )}
      {i.kind === 'quiz' && !teacher && (
        <div className="mt">
          {i.mine && <div className="callout"><b>Your score: {i.mine.score} / {i.total}</b></div>}
          <ol className="quiz">
            {i.questions.map((q, n) => (
              <li key={n}>
                <p><b>{q.text}</b> <small className="muted">({q.points} {q.points === 1 ? 'mark' : 'marks'})</small></p>
                {q.options.map((o, k) => {
                  const picked = i.mine ? i.mine.answers[n] === k : answers[n] === k;
                  const cls = i.mine ? (q.answer === k ? 'right' : picked ? 'wrong' : '') : picked ? 'on' : '';
                  return (
                    <label key={k} className={`opt ${cls}`}>
                      <input type="radio" name={`q${n}`} disabled={!!i.mine} checked={picked} onChange={() => { const a = [...answers]; a[n] = k; setAnswers(a); }} />
                      <span>{o}</span>
                    </label>
                  );
                })}
              </li>
            ))}
          </ol>
          {!i.mine && <button className="btn" disabled={busy || answers.filter((x) => x != null).length < i.questions.length} onClick={() => after(() => api(`${base}/attempt`, { method: 'POST', body: { answers } }), 'Submitted and marked.')}>Submit answers</button>}
          {!i.mine && <p className="muted small mt-s">You can submit once. Answer every question first.</p>}
        </div>
      )}
      {i.kind === 'quiz' && teacher && (
        <ol className="quiz mt">{i.questions.map((q, n) => <li key={n}><p><b>{q.text}</b></p>{q.options.map((o, k) => <div key={k} className={`opt ${q.answer === k ? 'right' : ''}`}>{o}</div>)}</li>)}</ol>
      )}
      {i.kind === 'thread' && (
        <div className="mt">
          <ul className="hub-replies">{i.replies.map((r) => <li key={r.id} className={r.mine ? 'mine' : ''}><b>{r.author}</b> <small className="muted">{fmtStamp(r.at)}</small><p>{r.body}</p></li>)}</ul>
          <div className="field"><label htmlFor="hv-r">Your reply</label><textarea id="hv-r" value={text} onChange={(e) => setText(e.target.value)} /></div>
          <button className="btn" disabled={busy || text.trim().length < 2} onClick={async () => { if (await after(() => api(`${base}/replies`, { method: 'POST', body: { body: text } }))) setText(''); }}>Reply</button>
        </div>
      )}
      {subs && <Submissions base={base} i={i} onClose={() => { setSubs(false); reload(); }} />}
    </Modal>
  );
}

function Submissions({ base, i, onClose }) {
  const st = useApi(`${base}/submissions`);
  const [marks, setMarks] = useState({});
  const [run, busy, , msg] = useSave();
  async function save(r) {
    const m = marks[r.student.id] || {};
    if (await run(() => api(`${base}/mark`, { method: 'POST', body: { studentId: r.student.id, score: m.score ?? r.score, feedback: m.feedback ?? r.feedback } }), `${r.student.name} marked.`)) st.reload();
  }
  return (
    <Modal wide title={i.title} sub={i.kind === 'task' ? 'Each student\'s work. Enter marks and a short comment.' : 'Results, marked automatically.'} onClose={onClose}>
      <FormAlert msg={msg} />
      <Async state={st}>
        {(d) => (
          <ul className="hub-subs">
            {d.rows.map((r) => (
              <li key={r.student.id}>
                <div className="row-between"><b>{r.student.name} <small className="muted">{r.student.sid}</small></b>
                  <span>{r.missing ? <span className="pill bad">Not handed in</span> : i.kind === 'quiz' ? <b>{r.score} / {i.total}</b> : <small className="muted">{r.at ? fmtStamp(r.at) : ''}{r.late ? ' · late' : ''}</small>}</span></div>
                {i.kind === 'task' && (
                  <>
                    {r.text && <p className="hub-body small">{r.text}</p>}
                    {r.link && <a href={r.link} target="_blank" rel="noreferrer noopener" className="small">{r.link}</a>}
                    <div className="hub-mark">
                      <input aria-label="Marks" type="number" min="0" max={i.points || undefined} placeholder={i.points ? `/${i.points}` : 'Marks'} defaultValue={r.score ?? ''} onChange={(e) => setMarks({ ...marks, [r.student.id]: { ...marks[r.student.id], score: e.target.value } })} />
                      <input aria-label="Comment" placeholder="Comment (optional)" defaultValue={r.feedback} onChange={(e) => setMarks({ ...marks, [r.student.id]: { ...marks[r.student.id], feedback: e.target.value } })} />
                      <button className="btn sm" disabled={busy} onClick={() => save(r)}>{r.score != null ? 'Update' : 'Save'}</button>
                    </div>
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
      </Async>
    </Modal>
  );
}

// ---------- Teacher: add ----------
function ItemForm({ kind, code, w, k12, onClose, onDone }) {
  const [f, setF] = useState({ title: '', body: '', link: '', unit: '', due: '', points: kind === 'task' && !k12 ? 10 : '', minutes: 10, pinned: false,
    questions: [{ text: '', options: ['', '', '', ''], answer: 0, points: 1 }] });
  const [run, busy, errs, msg] = useSave();
  const setQ = (n, k, v) => setF({ ...f, questions: f.questions.map((q, j) => (j === n ? { ...q, [k]: v } : q)) });
  async function save() {
    const body = { ...f, kind, due: f.due ? new Date(f.due).toISOString() : '', questions: f.questions.map((q) => ({ ...q, options: q.options.filter((o) => o.trim()) })) };
    if (await run(() => api(`/hub/${encodeURIComponent(code)}/items`, { method: 'POST', body }), 'Posted. Students were told.')) onDone();
  }
  const name = w[`${kind}One`] || 'Discussion';
  return (
    <Modal wide title={`New ${name.toLowerCase()}`} onClose={onClose}
      footer={<><button className="btn ghost" onClick={onClose}>Cancel</button><button className="btn" disabled={busy} onClick={save}>Post</button></>}>
      <FormAlert msg={msg} />
      <div className="field"><label htmlFor="if-t">Title</label><input id="if-t" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /><FieldErr errs={errs} k="title" /></div>
      {kind === 'content' && <div className="field"><label htmlFor="if-u">{w.unit}</label><input id="if-u" value={f.unit} onChange={(e) => setF({ ...f, unit: e.target.value })} placeholder={k12 ? 'Chapter 3' : 'Week 4'} /></div>}
      {kind !== 'quiz' && <div className="field"><label htmlFor="if-b">{kind === 'thread' ? 'Your question' : 'Details'}</label><textarea id="if-b" rows={5} value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} /></div>}
      {(kind === 'content' || kind === 'task' || kind === 'post') && <div className="field"><label htmlFor="if-l">Link (optional)</label><input id="if-l" value={f.link} onChange={(e) => setF({ ...f, link: e.target.value })} placeholder="https://" /><FieldErr errs={errs} k="link" /></div>}
      {kind === 'task' && (
        <div className="form-grid">
          <div className="field"><label htmlFor="if-d">Due</label><input id="if-d" type="datetime-local" value={f.due} onChange={(e) => setF({ ...f, due: e.target.value })} /><FieldErr errs={errs} k="due" /></div>
          <div className="field"><label htmlFor="if-p">Marks {k12 && '(optional)'}</label><input id="if-p" type="number" value={f.points} onChange={(e) => setF({ ...f, points: e.target.value })} /><FieldErr errs={errs} k="points" /></div>
        </div>
      )}
      {kind === 'post' && <label className="check-line"><input type="checkbox" checked={f.pinned} onChange={(e) => setF({ ...f, pinned: e.target.checked })} /> Pin to the top</label>}
      {kind === 'quiz' && (
        <>
          <div className="field"><label htmlFor="if-m">Time (minutes)</label><input id="if-m" type="number" value={f.minutes} onChange={(e) => setF({ ...f, minutes: e.target.value })} /></div>
          <FieldErr errs={errs} k="questions" />
          {f.questions.map((q, n) => (
            <div key={n} className="card card-pad mt-s" style={{ background: 'var(--sunken)' }}>
              <div className="field"><label htmlFor={`q${n}`}>Question {n + 1}</label><input id={`q${n}`} value={q.text} onChange={(e) => setQ(n, 'text', e.target.value)} /></div>
              {q.options.map((o, k) => (
                <div key={k} className="hub-optrow">
                  <input type="radio" aria-label={`Option ${k + 1} is right`} name={`ans${n}`} checked={q.answer === k} onChange={() => setQ(n, 'answer', k)} />
                  <input aria-label={`Option ${k + 1}`} value={o} placeholder={`Option ${k + 1}`} onChange={(e) => setQ(n, 'options', q.options.map((x, j) => (j === k ? e.target.value : x)))} />
                </div>
              ))}
              <p className="hint">Tick the right answer.</p>
            </div>
          ))}
          <button className="btn sm ghost mt-s" onClick={() => setF({ ...f, questions: [...f.questions, { text: '', options: ['', '', '', ''], answer: 0, points: 1 }] })}><Icon name="plus" size={14} /> Add a question</button>
        </>
      )}
    </Modal>
  );
}

function Grades({ code, w, teacher }) {
  const st = useApi(`/hub/${encodeURIComponent(code)}/grades`);
  return (
    <Async state={st}>
      {(d) => (!d.cols.length ? <Empty text={`Nothing marked yet. ${w.task} and ${w.quiz.toLowerCase()} appear here.`} /> : (
        <div className="tbl-wrap card">
          <table className="tbl reg-tbl">
            <thead><tr>{teacher && <th>Student</th>}{d.cols.map((c) => <th key={c.id}>{c.title}{c.max ? ` (${c.max})` : ''}</th>)}<th>Overall</th></tr></thead>
            <tbody>{d.rows.map((r) => (
              <tr key={r.student.id}>{teacher && <td><b>{r.student.name}</b><br /><small className="muted">{r.student.sid}</small></td>}
                {r.scores.map((s, k) => <td key={k}>{s ?? <span className="muted">—</span>}</td>)}<td><b>{r.percent != null ? `${r.percent}%` : '—'}</b></td></tr>
            ))}</tbody>
          </table>
        </div>
      ))}
    </Async>
  );
}

function People({ d }) {
  return (
    <div className="card card-pad">
      <div className="lbl">Teacher{d.classlist.teachers.length > 1 ? 's' : ''}</div>
      <p>{d.classlist.teachers.join(', ')}</p>
      <div className="lbl mt">{d.classlist.students.length} students</div>
      <ul className="hub-people">{d.classlist.students.map((s) => <li key={s.id}><span className="avatar sm">{s.name.split(' ').map((x) => x[0]).slice(0, 2).join('')}</span>{s.name}<small className="muted">{s.sid}</small></li>)}</ul>
    </div>
  );
}

// ---------- Attendance (universities) ----------
const shortDate = (s) => { const d = new Date(`${s}T00:00:00`); return `${d.getDate()}/${d.getMonth() + 1}`; };
function AttendanceTab({ code }) {
  const st = useApi(`/hub/${encodeURIComponent(code)}/attendance`);
  const [edit, setEdit] = useState(null);
  const [run, busy, , msg] = useSave();
  async function download() {
    const r = await fetch(`/api/hub/${encodeURIComponent(code)}/attendance.csv`, { headers: { Authorization: `Bearer ${getToken()}` } });
    if (!r.ok) return;
    const url = URL.createObjectURL(await r.blob());
    const a = document.createElement('a');
    a.href = url; a.download = `${code}-attendance.csv`; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }
  return (
    <Async state={st}>
      {(d) => {
        if (!d.teacher) {
          const me = d.students[0];
          return (
            <div className="card card-pad">
              <div className="row-between"><b>My attendance</b><b className={me.percent != null && me.percent < 75 ? 'bad-text' : 'ok-text'}>{me.percent != null ? `${me.percent}%` : '—'}</b></div>
              <p className="muted small">{me.present} present, {me.absent} absent in {me.classes} classes.</p>
              <div className="k-days">{d.dates.map((x, i) => me.marks[i] && <span key={x} className={`k-day m-${me.marks[i]}`}><small>{shortDate(x)}</small>{me.marks[i]}</span>)}</div>
            </div>
          );
        }
        const todayIdx = d.dates.indexOf(d.today);
        // Newest first, so today and the last few classes are always in view.
        const cols = (todayIdx >= 0 || !edit ? d.dates : d.dates.concat([d.today])).slice().reverse();
        const ti = cols.indexOf(d.today);
        const val = (s, i) => (edit && i === ti ? edit[s.id] : s.marks[d.dates.indexOf(cols[i])]);
        const startEdit = () => setEdit(Object.fromEntries(d.students.map((s) => [s.id, todayIdx >= 0 ? s.marks[todayIdx] || 'P' : 'P'])));
        async function save() {
          if (await run(() => api(`/hub/${encodeURIComponent(code)}/attendance`, { method: 'PUT', body: { date: d.today, marks: edit } }), (r) => `Saved. ${r.absent} absent.`)) { setEdit(null); st.reload(); }
        }
        const avg = d.students.filter((s) => s.percent != null);
        return (
          <>
            <div className="toolbar row-between">
              <span className="muted">{d.students.length} students · {d.dates.length} classes{avg.length ? ` · class average ${Math.round(avg.reduce((n, s) => n + s.percent, 0) / avg.length)}%` : ''}</span>
              <div className="row-end">
                <button className="btn ghost" onClick={download}><Icon name="download" size={16} /> Download sheet</button>
                {edit ? <><button className="btn ghost" onClick={() => setEdit(null)}>Cancel</button><button className="btn" disabled={busy} onClick={save}>Save today</button></>
                  : <button className="btn" onClick={startEdit}>{todayIdx >= 0 ? 'Edit today' : 'Take today\'s attendance'}</button>}
              </div>
            </div>
            <FormAlert msg={msg} />
            {edit && <p className="muted small">Tap a student's box in today's column to switch between present (P) and absent (A).</p>}
            <div className="tbl-wrap card mt-s">
              <table className="tbl att-tbl">
                <thead><tr><th className="att-sticky">Student</th><th>ID</th>{cols.map((x, i) => <th key={x} className={i === ti ? 'att-today' : ''}>{i === ti ? 'Today' : shortDate(x)}</th>)}<th className="att-pct">%</th></tr></thead>
                <tbody>{d.students.map((s) => (
                  <tr key={s.id}>
                    <td className="att-sticky"><b>{s.name}</b></td><td className="muted">{s.sid}</td>
                    {cols.map((x, i) => {
                      const m = val(s, i);
                      return <td key={x} className={i === ti ? 'att-today' : ''}>{edit && i === ti
                        ? <button className={`att-m ${m}`} aria-label={`${s.name}: ${m === 'A' ? 'absent' : 'present'}`} onClick={() => setEdit({ ...edit, [s.id]: m === 'A' ? 'P' : 'A' })}>{m}</button>
                        : <span className={`att-v ${m || ''}`}>{m || '·'}</span>}</td>;
                    })}
                    <td className={`att-pct ${s.percent != null && s.percent < 75 ? 'bad-text' : ''}`}><b>{s.percent != null ? `${s.percent}%` : '—'}</b></td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          </>
        );
      }}
    </Async>
  );
}
