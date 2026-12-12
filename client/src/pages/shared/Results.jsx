import { useRef, useState } from 'react';
import Icon from '../../components/Icon';
import Modal, { FieldErr, FormAlert, useSave } from '../../components/Modal';
import { Async, Empty, Pill } from '../../components/ui';
import { api } from '../../lib/api';
import { useApi } from '../../lib/useApi';
import { useApp } from '../../context/AppContext';
import { fmtStamp } from '../../lib/format';
import { downloadSheet, pick, readSheet } from '../../lib/sheet';

// ---------------------------------------------------------------- students

function ExamCard({ e }) {
  return (
    <section className="card card-pad result-card">
      <div className="row-between"><h3>{e.name}</h3>
        <span className={`dotline ${e.passed ? 'ok' : 'bad'}`}>{e.passed ? `GPA ${e.gpa.toFixed(2)}` : 'Not passed'}</span></div>
      <p className="hint">{e.totalMarks} of {e.outOf} marks ({e.percent}%). Published {fmtStamp(e.publishedAt)}.</p>
      <div className="tbl-wrap mt-s"><table className="tbl compact">
        <thead><tr><th>Subject</th><th className="num">Marks</th><th>Grade</th></tr></thead>
        <tbody>{e.subjects.map((s) => (
          <tr key={s.code}><td><b>{s.title}</b>{s.remarks && <small>{s.remarks}</small>}</td>
            <td className="num">{s.absent ? 'Absent' : s.marks == null ? '–' : `${s.marks}/${s.total}`}</td>
            <td><span className={`grade g-${s.point === 0 ? 'f' : 'ok'}`}>{s.grade}</span></td></tr>
        ))}</tbody>
      </table></div>
    </section>
  );
}

// A simple bar for each exam: how the student is doing over time.
function Trend({ trend }) {
  if (trend.length < 2) return null;
  return (
    <section className="card card-pad">
      <h3>Progress</h3>
      <div className="trend mt-s" role="img" aria-label={trend.map((x) => `${x.name} ${x.percent}%`).join(', ')}>
        {trend.map((x) => (
          <div className="trend-col" key={x.name}>
            <span className="trend-val">{x.percent}%</span>
            <span className="trend-bar" style={{ height: `${Math.max(4, x.percent)}%` }} />
            <small>{x.name}</small>
          </div>
        ))}
      </div>
    </section>
  );
}

function StudentResults() {
  const state = useApi('/results/me');
  return (
    <Async state={state}>
      {(d) => (d.mode === 'exams' ? (
        d.exams.length ? (
          <div className="stack">
            <Trend trend={d.trend} />
            {d.exams.map((e) => <ExamCard key={e.id} e={e} />)}
          </div>
        ) : <Empty text="No results are published yet. You will get a notification when they are." />
      ) : <Transcript d={d} />)}
    </Async>
  );
}

function Transcript({ d }) {
  const [open, setOpen] = useState(d.semesters[0] ? d.semesters[0].semester : null);
  if (!d.semesters.length) return <Empty text="No grades are published yet. You will get a notification when they are." />;
  return (
    <div className="stack">
      <div className="big-stats">
        <div><b>{d.cgpa == null ? '–' : d.cgpa.toFixed(2)}</b><span>CGPA</span></div>
        <div><b>{d.creditsDone}</b><span>Credits done</span></div>
        {d.degree && <div><b>{d.degree.creditsLeft}</b><span>Credits left</span></div>}
      </div>
      {d.degree && (
        <section className="card card-pad">
          <h3>Degree progress</h3>
          <div className="progress mt-s" aria-label={`${d.degree.percent}% of ${d.degree.totalCredits} credits`}><span style={{ width: `${d.degree.percent}%` }} /></div>
          <p className="hint mt-xs">{d.creditsDone} of {d.degree.totalCredits} credits ({d.degree.percent}%).</p>
          {d.degree.required.length > 0 && (
            <><p className="hint mt-s">Required courses (ticked when passed):</p><ul className="checklist mt-xs">{d.degree.required.map((r) => (
              <li key={r.code} className={r.done ? 'done' : ''} aria-label={`${r.code}: ${r.done ? 'done' : 'still to do'}`}><Icon name={r.done ? 'check' : 'clock'} size={15} />{r.code}</li>
            ))}</ul></>
          )}
        </section>
      )}
      {d.semesters.map((s) => (
        <section className="card" key={s.semester}>
          <button type="button" className="sem-head" aria-expanded={open === s.semester} onClick={() => setOpen(open === s.semester ? null : s.semester)}>
            <b>{s.semester}</b><span>GPA {s.gpa == null ? '–' : s.gpa.toFixed(2)} · CGPA {s.cgpa == null ? '–' : s.cgpa.toFixed(2)} · {s.credits} credits</span>
          </button>
          {open === s.semester && (
            <div className="tbl-wrap"><table className="tbl compact">
              <thead><tr><th>Course</th><th className="num">Credits</th><th>Grade</th><th className="num">Points</th></tr></thead>
              <tbody>{s.courses.map((c) => (
                <tr key={c.code}><td><b>{c.code}</b><small>{c.title}</small></td><td className="num">{c.credits}</td>
                  <td><span className={`grade g-${c.point === 0 ? 'f' : 'ok'}`}>{c.grade}</span></td><td className="num">{c.point == null ? '–' : c.point.toFixed(2)}</td></tr>
              ))}</tbody>
            </table></div>
          )}
        </section>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------- Excel upload (shared)

// Choose a file, see good rows and mistakes, then save. `toRows` turns sheet rows into what the server expects.
function UploadBox({ template, example, guide, toRows, onPreview }) {
  const input = useRef();
  const [err, setErr] = useState('');
  async function choose(file) {
    if (!file) return;
    setErr('');
    try {
      const raw = await readSheet(file);
      if (!raw.length) { setErr('The file has no rows.'); return; }
      onPreview(toRows(raw), file.name);
    } catch (e) { setErr(e.message || 'Could not read this file.'); }
    input.current.value = '';
  }
  return (
    <div className="upload-box">
      <div className="inline">
        <button type="button" className="btn soft sm" onClick={template}><Icon name="download" size={15} />Empty template</button>
        <button type="button" className="btn soft sm" onClick={example}><Icon name="download" size={15} />Filled example</button>
        <button type="button" className="btn sm" onClick={() => input.current.click()}><Icon name="upload" size={15} />Upload Excel</button>
        <input ref={input} type="file" hidden accept=".xlsx,.xls,.csv" onChange={(e) => choose(e.target.files[0])} />
      </div>
      <ul className="guide">{guide.map((g) => <li key={g}>{g}</li>)}</ul>
      {err && <p className="err">{err}</p>}
    </div>
  );
}

function PreviewTable({ p }) {
  const bad = p.rows.filter((r) => r.errors.length);
  return (
    <>
      <p className="mt-s"><span className="ok-text"><b>{p.valid} ready</b></span>{p.invalid ? <>, <span className="bad-text"><b>{p.invalid} need fixing</b></span></> : null}. Nothing is saved until you press Save.</p>
      {bad.length > 0 && (
        <div className="tbl-wrap mt-s"><table className="tbl compact">
          <thead><tr><th>Row</th><th>Student</th><th>Problem</th></tr></thead>
          <tbody>{bad.slice(0, 15).map((r) => <tr key={r.line} className="bad-row"><td>{r.line}</td><td>{r.sid || '(empty)'}</td><td>{r.errors.join('. ')}</td></tr>)}</tbody>
        </table></div>
      )}
    </>
  );
}

// ---------------------------------------------------------------- schools and colleges

function MarkSheet({ exam, course, onClose, onSaved }) {
  const { terms: t } = useApp();
  const state = useApi(`/results/exams/${exam.id}/sheet/${course}`);
  const [rows, setRows] = useState(null);
  const [preview, setPreview] = useState(null);
  const [reason, setReason] = useState('');
  const [run, busy, , msg] = useSave();
  const list = rows || (state.data ? state.data.rows : []);
  const set = (i, patch) => setRows(list.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const published = exam.status === 'published';
  const body = (submit) => ({ rows: (preview ? preview.rows : list).map((r) => ({ studentId: r.studentId, sid: r.sid, marks: r.absent ? 'AB' : r.marks, remarks: r.remarks })), submit, reason });
  async function save(submit) {
    const d = await run(() => api(`/results/exams/${exam.id}/sheet/${course}`, { method: 'PUT', body: body(submit) }), (x) => (submit ? `Saved ${x.saved} and sent to the results office.` : `Saved ${x.saved}.`));
    if (d) onSaved();
  }
  async function check(sheetRows, name) {
    const d = await run(() => api(`/results/exams/${exam.id}/sheet/${course}`, { method: 'PUT', body: { mode: 'preview', rows: sheetRows } }));
    if (d) setPreview({ ...d, name, rows: d.rows });
  }
  const header = [t.sid, 'Name', `Marks (out of ${exam.total})`, 'Remarks'];
  const studs = state.data ? state.data.rows : [];
  return (
    <Modal wide title={`${course}: ${exam.name}`} sub={`${exam.group}. Out of ${exam.total}, pass mark ${exam.passMark}. Type AB for absent.`} onClose={onClose}
      footer={<>
        <button className="btn ghost" onClick={onClose}>Close</button>
        <button className="btn ghost" disabled={busy} onClick={() => save(false)}>Save draft</button>
        <button className="btn" disabled={busy} onClick={() => save(true)}>{published ? 'Save change' : 'Save and send'}</button>
      </>}>
      <FormAlert msg={msg} />
      {published && <div className="field"><label htmlFor="ms-why">These results are published. Why are you changing them?</label><input id="ms-why" type="text" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Re-checked the script; added 2 marks" /></div>}
      <UploadBox
        template={() => downloadSheet(`${course}-${exam.name}-marks.xlsx`, header, studs.map((s) => [s.sid, s.name, '', '']))}
        example={() => downloadSheet(`${course}-example.xlsx`, header, [[studs[0]?.sid || '8A-07', studs[0]?.name || 'Ayan Rahman', 78, ''], [studs[1]?.sid || '8A-15', studs[1]?.name || 'Nabila Islam', 'AB', 'Was sick']])}
        guide={[`One student per row. Keep the ${t.sid} column as it is.`, `Marks from 0 to ${exam.total}. Write AB if absent.`, 'Upload, check the result, then press Save.']}
        toRows={(raw) => raw.map((r, i) => ({ line: i + 2, sid: pick(r, [t.sid, 'Student ID', 'ID', 'Roll', 'Roll no']), marks: pick(r, [`Marks (out of ${exam.total})`, 'Marks', 'Mark', 'Score']), remarks: pick(r, ['Remarks', 'Note']) }))}
        onPreview={check} />
      {preview ? (
        <><h3 className="mt">From {preview.name}</h3><PreviewTable p={preview} /><button className="link small mt-s" onClick={() => setPreview(null)}>Type marks instead</button></>
      ) : (
        <Async state={state}>{() => (
          list.length ? (
            <div className="tbl-wrap mt"><table className="tbl compact sheet">
              <thead><tr><th>{t.sid}</th><th>Name</th><th className="num">Marks</th><th>Absent</th></tr></thead>
              <tbody>{list.map((r, i) => (
                <tr key={r.studentId}><td>{r.sid}</td><td>{r.name}</td>
                  <td className="num"><input type="number" min="0" max={exam.total} inputMode="decimal" aria-label={`Marks for ${r.name}`} disabled={r.absent}
                    value={r.marks == null ? '' : r.marks} onChange={(e) => set(i, { marks: e.target.value === '' ? null : e.target.value })} /></td>
                  <td><input type="checkbox" aria-label={`${r.name} was absent`} checked={r.absent} onChange={(e) => set(i, { absent: e.target.checked })} /></td></tr>
              ))}</tbody>
            </table></div>
          ) : <Empty text={`No students of ${exam.group} take ${course}.`} />
        )}</Async>
      )}
    </Modal>
  );
}

function NewExam({ setup, onClose, onSaved }) {
  const { terms: t } = useApp();
  const [f, setF] = useState({ name: '', group: setup.groups[0], date: '', total: 100, passMark: 33, subjects: [] });
  const [run, busy, errs, msg] = useSave();
  async function save() { if (await run(() => api('/results/exams', { method: 'POST', body: f }), 'Exam created. Teachers were told to enter marks.')) onSaved(); }
  const toggle = (code) => setF({ ...f, subjects: f.subjects.includes(code) ? f.subjects.filter((c) => c !== code) : [...f.subjects, code] });
  return (
    <Modal title="New exam" sub="Name it the way your institution does, for example Class Test 1, Half Yearly or Test Exam." onClose={onClose}
      footer={<><button className="btn ghost" onClick={onClose}>Cancel</button><button className="btn" disabled={busy} onClick={save}>Create exam</button></>}>
      <FormAlert msg={Object.keys(errs).length ? '' : msg} />
      <div className="field"><label htmlFor="ex-n">Exam name</label><input id="ex-n" type="text" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="e.g. Half Yearly" /><FieldErr errs={errs} k="name" /></div>
      <div className="two">
        <div className="field"><label htmlFor="ex-g">{t.group}</label><select id="ex-g" value={f.group} onChange={(e) => setF({ ...f, group: e.target.value })}>{setup.groups.map((g) => <option key={g}>{g}</option>)}</select></div>
        <div className="field"><label htmlFor="ex-d">Date</label><input id="ex-d" type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></div>
      </div>
      <div className="two">
        <div className="field"><label htmlFor="ex-t">Total marks per subject</label><input id="ex-t" type="number" value={f.total} onChange={(e) => setF({ ...f, total: e.target.value })} /><FieldErr errs={errs} k="total" /></div>
        <div className="field"><label htmlFor="ex-p">Pass mark</label><input id="ex-p" type="number" value={f.passMark} onChange={(e) => setF({ ...f, passMark: e.target.value })} /><FieldErr errs={errs} k="passMark" /></div>
      </div>
      <div className="field"><span className="label">{t.courses}</span>
        <div className="check-grid">{setup.courses.map((c) => (
          <label key={c.code} className="check-line"><input type="checkbox" checked={f.subjects.includes(c.code)} onChange={() => toggle(c.code)} /> {c.code} <small className="muted">{c.title}</small></label>
        ))}</div><FieldErr errs={errs} k="subjects" /></div>
    </Modal>
  );
}

// Published exams keep their subjects folded away, so the page stays short.
function SubjectList({ published, children }) {
  const list = <ul className="subject-list mt-s">{children}</ul>;
  return published ? <details className="mt-xs"><summary className="link small">Subjects and corrections</summary>{list}</details> : list;
}

function Exams({ setup }) {
  const state = useApi('/results/exams');
  const [sheet, setSheet] = useState(null);
  const [adding, setAdding] = useState(false);
  const [run, busy] = useSave();
  async function publish(e) { if (await run(() => api(`/results/exams/${e.id}/publish`, { method: 'POST' }), (d) => `${e.name} (${e.group}) published. ${d.told} students were told.`)) state.reload(); }
  async function remove(e) { if (await run(() => api(`/results/exams/${e.id}`, { method: 'DELETE' }), 'Exam deleted.')) state.reload(); }
  return (
    <Async state={state}>
      {(d) => (
        <>
          <div className="row-between">
            <p className="muted">{setup.canPublish ? 'Create an exam for a class. Teachers enter their subject marks; you check and publish.' : 'Enter marks for your subjects. The results office publishes them.'}</p>
            {setup.canPublish && <button className="btn" onClick={() => setAdding(true)}><Icon name="plus" size={16} />New exam</button>}
          </div>
          {d.exams.length ? (
            <div className="stack mt">
              {d.exams.map((e) => (
                <section className="card card-pad" key={e.id}>
                  <div className="row-between"><span><b>{e.name}</b> <span className="muted">· {e.group}</span></span><Pill status={e.status === 'published' ? 'Resolved' : 'Pending'} label={e.status === 'published' ? 'Published' : 'Draft'} /></div>
                  <SubjectList published={e.status === 'published'}>
                    {e.subjects.filter((s) => setup.canPublish || s.mine).map((s) => (
                      <li key={s.code}>
                        <span><b>{s.code}</b><small>{s.teacher || 'No teacher'} · {s.entered}/{s.students} entered{s.submitted ? ' · sent' : ''}</small></span>
                        {(s.mine || setup.canPublish) && <button className="btn sm ghost" onClick={() => setSheet({ e, code: s.code })}>{e.status === 'published' ? 'View or correct' : 'Enter marks'}</button>}
                      </li>
                    ))}
                  </SubjectList>
                  {setup.canPublish && e.status !== 'published' && (
                    <div className="inline mt-s">
                      <button className="btn sm" disabled={busy} onClick={() => publish(e)}>Publish to {e.group}</button>
                      {!e.ready && <span className="hint">Some marks are still missing.</span>}
                      <button className="link small" disabled={busy} onClick={() => remove(e)}>Delete</button>
                    </div>
                  )}
                </section>
              ))}
            </div>
          ) : <Empty text={setup.canPublish ? 'No exams yet. Create the first one.' : 'No exams need your marks right now.'} />}
          {adding && <NewExam setup={setup} onClose={() => setAdding(false)} onSaved={() => { setAdding(false); state.reload(); }} />}
          {sheet && <MarkSheet exam={sheet.e} course={sheet.code} onClose={() => setSheet(null)} onSaved={() => { setSheet(null); state.reload(); }} />}
        </>
      )}
    </Async>
  );
}

// ---------------------------------------------------------------- universities

function GradeSheet({ sheet, setup, onClose, onSaved }) {
  const path = `/results/sheets/${encodeURIComponent(sheet.semester)}/${sheet.course}`;
  const state = useApi(path);
  const [rows, setRows] = useState(null);
  const [preview, setPreview] = useState(null);
  const [reason, setReason] = useState('');
  const [run, busy, , msg] = useSave();
  const list = rows || (state.data ? state.data.rows : []);
  const letters = setup.grading.map((g) => g.grade).concat(['W', 'I']);
  const anyPublished = list.some((r) => r.status === 'published');
  async function save(submit) {
    const src = preview ? preview.rows : list;
    const d = await run(() => api(path, { method: 'PUT', body: { rows: src.map((r) => ({ studentId: r.studentId, sid: r.sid, grade: r.grade })), submit, reason } }),
      (x) => (submit ? `Saved ${x.saved} and sent to the exam controller.` : `Saved ${x.saved}.`));
    if (d) onSaved();
  }
  async function check(sheetRows, name) {
    const d = await run(() => api(path, { method: 'PUT', body: { mode: 'preview', rows: sheetRows } }));
    if (d) setPreview({ ...d, name });
  }
  const studs = state.data ? state.data.rows : [];
  return (
    <Modal wide title={`${sheet.course} grades`} sub={`${sheet.semester}. Choose a letter grade, or type marks (0 to 100) and we work out the grade.`} onClose={onClose}
      footer={<><button className="btn ghost" onClick={onClose}>Close</button><button className="btn ghost" disabled={busy} onClick={() => save(false)}>Save draft</button><button className="btn" disabled={busy} onClick={() => save(true)}>Save and send</button></>}>
      <FormAlert msg={msg} />
      {anyPublished && <div className="field"><label htmlFor="gs-why">Some grades are published. Why are you changing them?</label><input id="gs-why" type="text" value={reason} onChange={(e) => setReason(e.target.value)} /></div>}
      <UploadBox
        template={() => downloadSheet(`${sheet.course}-${sheet.semester}-grades.xlsx`, ['Student ID', 'Name', 'Grade'], studs.map((s) => [s.sid, s.name, '']))}
        example={() => downloadSheet(`${sheet.course}-example.xlsx`, ['Student ID', 'Name', 'Grade'], [['2023-1-60-145', 'Nusrat Jahan', 'A-'], ['2023-2-60-110', 'Mim Chowdhury', '72']])}
        guide={['One student per row. Grade can be a letter (A+, A, A-, ...) or marks out of 100.', 'W means withdrawn and I means incomplete; they do not count in GPA.']}
        toRows={(raw) => raw.map((r, i) => ({ line: i + 2, sid: pick(r, ['Student ID', 'ID', 'Reg No', 'Registration']), grade: pick(r, ['Grade', 'Letter grade', 'Marks', 'Total']) }))}
        onPreview={check} />
      {preview ? (
        <><h3 className="mt">From {preview.name}</h3><PreviewTable p={preview} /><button className="link small mt-s" onClick={() => setPreview(null)}>Type grades instead</button></>
      ) : (
        <Async state={state}>{() => (list.length ? (
          <div className="tbl-wrap mt"><table className="tbl compact sheet">
            <thead><tr><th>Student ID</th><th>Name</th><th>Grade</th><th /></tr></thead>
            <tbody>{list.map((r, i) => (
              <tr key={r.studentId}><td>{r.sid}</td><td>{r.name}</td>
                <td><select aria-label={`Grade for ${r.name}`} value={letters.includes(r.grade) ? r.grade : ''} onChange={(e) => setRows(list.map((x, j) => (j === i ? { ...x, grade: e.target.value } : x)))}>
                  <option value="">–</option>{letters.map((g) => <option key={g}>{g}</option>)}</select></td>
                <td>{r.status === 'published' ? <small className="ok-text">Published</small> : r.status ? <small className="muted">Draft</small> : null}</td></tr>
            ))}</tbody>
          </table></div>
        ) : <Empty text="No students are enrolled in this course." />)}</Async>
      )}
    </Modal>
  );
}

// The exam controller brings grades from the university's own system: upload, match columns once, check, save.
const FIELDS = [['sid', 'Student ID'], ['course', 'Course code'], ['semester', 'Semester'], ['grade', 'Grade'], ['credits', 'Credits'], ['title', 'Course title (optional)']];
const GUESS = { sid: ['student id', 'id', 'reg no', 'registration no', 'roll'], course: ['course', 'course code', 'code'], semester: ['semester', 'term', 'session'], grade: ['grade', 'letter grade', 'lg'], credits: ['credits', 'credit', 'ch', 'credit hours'], title: ['title', 'course title', 'course name'] };
function ImportGrades({ onClose, onSaved }) {
  const input = useRef();
  const [raw, setRaw] = useState(null);
  const [cols, setCols] = useState([]);
  const [map, setMap] = useState({});
  const [preview, setPreview] = useState(null);
  const [publish, setPublish] = useState(false);
  const [run, busy, , msg] = useSave();
  async function choose(file) {
    if (!file) return;
    const rows = await readSheet(file);
    const c = Object.keys(rows[0] || {});
    let saved = {};
    try { saved = JSON.parse(localStorage.getItem('campusly-grade-columns') || '{}'); } catch { saved = {}; }
    const m = {};
    FIELDS.forEach(([k]) => { m[k] = c.includes(saved[k]) ? saved[k] : c.find((x) => GUESS[k].includes(x.toLowerCase().trim())) || ''; });
    setRaw(rows); setCols(c); setMap(m); setPreview(null);
  }
  const rows = () => raw.map((r, i) => ({ line: i + 2, ...Object.fromEntries(FIELDS.map(([k]) => [k, map[k] ? r[map[k]] : ''])) }));
  async function check() {
    try { localStorage.setItem('campusly-grade-columns', JSON.stringify(map)); } catch { /* ignore */ }
    const d = await run(() => api('/results/import', { method: 'POST', body: { mode: 'preview', rows: rows() } }));
    if (d) setPreview(d);
  }
  async function save() { if (await run(() => api('/results/import', { method: 'POST', body: { rows: rows(), publish } }), (d) => `Saved ${d.saved} grades${d.published ? `, published ${d.published}` : ''}.`)) onSaved(); }
  return (
    <Modal wide title="Import grades from your system" sub="Export results from your own student system as Excel or CSV, then match its columns here once. We remember the match." onClose={onClose}
      footer={<><button className="btn ghost" onClick={onClose}>Cancel</button>{raw && !preview && <button className="btn" disabled={busy || !map.sid || !map.grade} onClick={check}>Check rows</button>}{preview && <button className="btn" disabled={busy || !preview.valid} onClick={save}>Save {preview.valid} grades</button>}</>}>
      <FormAlert msg={msg} />
      <div className="inline">
        <button type="button" className="btn soft sm" onClick={() => downloadSheet('grades-import-example.xlsx', ['Reg No', 'Course', 'Semester', 'Grade', 'Credits', 'Course title'], [['2023-1-60-145', 'CSE207', 'Fall 2025', 'A', 3, 'Data Structures'], ['2023-2-60-110', 'CSE207', 'Fall 2025', 'B+', 3, 'Data Structures']])}><Icon name="download" size={15} />Example file</button>
        <button type="button" className="btn sm" onClick={() => input.current.click()}><Icon name="upload" size={15} />Choose file</button>
        <input ref={input} type="file" hidden accept=".xlsx,.xls,.csv" onChange={(e) => choose(e.target.files[0])} />
      </div>
      {raw && !preview && (
        <>
          <p className="mt-s"><b>{raw.length} rows.</b> Which of your columns is which?</p>
          <div className="map-grid mt-s">{FIELDS.map(([k, label]) => (
            <label key={k} className="field"><span className="label">{label}</span>
              <select value={map[k]} onChange={(e) => setMap({ ...map, [k]: e.target.value })}><option value="">Not in my file</option>{cols.map((c) => <option key={c}>{c}</option>)}</select></label>
          ))}</div>
          <p className="hint">Semester must read like "Fall 2026". If your file has no Credits column, we use each course's credits.</p>
        </>
      )}
      {preview && (
        <>
          <PreviewTable p={preview} />
          <label className="check-line mt-s"><input type="checkbox" checked={publish} onChange={(e) => setPublish(e.target.checked)} /> Publish them to students now</label>
        </>
      )}
      <p className="hint mt">Automatic sync with your system needs your IT team and is planned for later. Until then, export and import works with any system.</p>
    </Modal>
  );
}

function ResultsSettings({ setup, onClose, onSaved }) {
  const { terms: t } = useApp();
  const [sem, setSem] = useState(setup.semester);
  const [scale, setScale] = useState(setup.grading);
  const [deg, setDeg] = useState(() => Object.fromEntries(setup.groups.map((g) => [g, { totalCredits: (setup.degree[g] || {}).totalCredits || '', required: ((setup.degree[g] || {}).required || []).join(', ') }])));
  const [run, busy, , msg] = useSave();
  async function save() {
    const degree = Object.fromEntries(Object.entries(deg).filter(([, d]) => d.totalCredits).map(([g, d]) => [g, { totalCredits: Number(d.totalCredits), required: d.required.split(',').map((x) => x.trim()).filter(Boolean) }]));
    if (await run(() => api('/results/settings', { method: 'PUT', body: { semester: sem, grading: scale, degree } }), 'Results settings saved.')) onSaved();
  }
  const isUni = setup.mode === 'university';
  return (
    <Modal wide title="Results settings" onClose={onClose}
      footer={<><button className="btn ghost" onClick={onClose}>Cancel</button><button className="btn" disabled={busy} onClick={save}>Save</button></>}>
      <FormAlert msg={msg} />
      {isUni && <div className="field"><label htmlFor="rs-sem">Current semester</label><input id="rs-sem" type="text" value={sem} onChange={(e) => setSem(e.target.value)} placeholder="Fall 2026" /></div>}
      <h3 className="mt">Grading scale</h3>
      <p className="hint">Lowest mark (%) for each grade. {isUni ? 'Starts with the UGC uniform scale.' : 'Starts with the Bangladesh board scale.'}</p>
      <div className="tbl-wrap mt-s"><table className="tbl compact sheet">
        <thead><tr><th>Grade</th><th className="num">From %</th><th className="num">Points</th></tr></thead>
        <tbody>{scale.map((g, i) => (
          <tr key={i}><td><input type="text" value={g.grade} aria-label="Grade" onChange={(e) => setScale(scale.map((x, j) => (j === i ? { ...x, grade: e.target.value } : x)))} /></td>
            <td className="num"><input type="number" value={g.min} aria-label="From %" onChange={(e) => setScale(scale.map((x, j) => (j === i ? { ...x, min: e.target.value } : x)))} /></td>
            <td className="num"><input type="number" step="0.25" value={g.point} aria-label="Points" onChange={(e) => setScale(scale.map((x, j) => (j === i ? { ...x, point: e.target.value } : x)))} /></td></tr>
        ))}</tbody>
      </table></div>
      {isUni && (
        <>
          <h3 className="mt">Degree requirements</h3>
          <p className="hint">Per {t.group.toLowerCase()}: total credits and the course codes everyone must pass. Leave empty if not used.</p>
          {setup.groups.map((g) => (
            <div className="two" key={g}>
              <div className="field"><label htmlFor={`dg-${g}`}>{g}: total credits</label><input id={`dg-${g}`} type="number" value={deg[g].totalCredits} onChange={(e) => setDeg({ ...deg, [g]: { ...deg[g], totalCredits: e.target.value } })} /></div>
              <div className="field"><label htmlFor={`dr-${g}`}>Required courses</label><input id={`dr-${g}`} type="text" value={deg[g].required} onChange={(e) => setDeg({ ...deg, [g]: { ...deg[g], required: e.target.value } })} placeholder="CSE302, CSE325" /></div>
            </div>
          ))}
        </>
      )}
    </Modal>
  );
}

// This semester's sheets first; earlier semesters (often imported) are folded away.
function SheetGroups({ sheets, current, children }) {
  const now = sheets.filter((s) => s.semester === current || s.drafts > 0);
  const earlier = sheets.filter((s) => !now.includes(s));
  return (
    <>
      <ul className="subject-list mt">{now.map(children)}</ul>
      {earlier.length > 0 && (
        <details className="earlier"><summary>Earlier semesters ({earlier.length} courses)</summary><ul className="subject-list mt-s">{earlier.map(children)}</ul></details>
      )}
    </>
  );
}

function Sheets({ setup }) {
  const state = useApi('/results/sheets');
  const [open, setOpen] = useState(null);
  const [importing, setImporting] = useState(false);
  const [run, busy] = useSave();
  async function publish(s) { if (await run(() => api(`/results/sheets/${encodeURIComponent(s.semester)}/${s.course}/publish`, { method: 'POST' }), (d) => `${d.published} ${s.course} grades published.`)) state.reload(); }
  return (
    <Async state={state}>
      {(d) => (
        <>
          <div className="row-between">
            <p className="muted">{setup.canPublish ? `Current semester: ${d.semester}. Teachers enter grades; you publish them.` : `Enter grades for your courses (${d.semester}). The exam controller publishes them.`}</p>
            {setup.canPublish && <button className="btn ghost" onClick={() => setImporting(true)}><Icon name="upload" size={16} />Import from your system</button>}
          </div>
          {d.sheets.length ? (
            <SheetGroups sheets={d.sheets} current={d.semester}>{(s) => (
                <li key={`${s.semester}-${s.course}`} className="card card-pad">
                  <span><b>{s.course}</b> <span className="muted">{s.title}</span><small>{s.semester} · {s.teacher || 'No teacher'} · {s.entered}/{s.students} entered{s.drafts ? ` · ${s.drafts} waiting to publish` : ''}{s.published ? ` · ${s.published} published` : ''}</small></span>
                  <span className="inline">
                    {(s.mine || setup.canPublish) && <button className="btn sm ghost" onClick={() => setOpen(s)}>{s.entered ? 'Open' : 'Enter grades'}</button>}
                    {setup.canPublish && s.drafts > 0 && <button className="btn sm" disabled={busy} onClick={() => publish(s)}>Publish</button>}
                  </span>
                </li>
              )}</SheetGroups>
          ) : <Empty text="No courses to grade yet." />}
          {open && <GradeSheet sheet={open} setup={setup} onClose={() => setOpen(null)} onSaved={() => { setOpen(null); state.reload(); }} />}
          {importing && <ImportGrades onClose={() => setImporting(false)} onSaved={() => { setImporting(false); state.reload(); }} />}
        </>
      )}
    </Async>
  );
}

export default function Results() {
  const { user } = useApp();
  return user.role === 'student' ? <StudentResults /> : <StaffResults />;
}

function StaffResults() {
  const setup = useApi('/results/setup');
  const [settings, setSettings] = useState(false);
  return (
    <Async state={setup}>
      {(s) => (
        <>
          {s.canPublish && <div className="row-end"><button className="link small" onClick={() => setSettings(true)}><Icon name="settings" size={14} /> Results settings</button></div>}
          {s.mode === 'university' ? <Sheets setup={s} /> : <Exams setup={s} />}
          {settings && <ResultsSettings setup={s} onClose={() => setSettings(false)} onSaved={() => { setSettings(false); setup.reload(); }} />}
        </>
      )}
    </Async>
  );
}
