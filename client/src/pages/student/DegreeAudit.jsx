import { useState } from 'react';
import { Async, Empty } from '../../components/ui';
import { useApi } from '../../lib/useApi';
import '../../registration.css';

const LABEL = { done: 'Complete', progress: 'In progress', needed: 'Still needed' };

// Degree audit: requirement blocks with each course's status. Picking another program shows a What-If.
export default function DegreeAudit() {
  const [dept, setDept] = useState('');
  const st = useApi(`/account/audit${dept ? `?dept=${encodeURIComponent(dept)}` : ''}`);
  const [open, setOpen] = useState({});
  return (
    <Async state={st}>
      {(a) => (!a.program ? <Empty text="Your department has not published its degree requirements yet." /> : (
        <>
          {a.whatIf && <div className="banner warn"><span><b>What-If:</b> this is how your record would count toward {a.program.name}. Nothing changes until you officially switch.</span><button className="btn sm ghost" onClick={() => setDept('')}>Back to my program</button></div>}
          <div className="card card-pad au-head">
            <div className="au-main">
              <div className="muted small">{a.program.name}</div>
              <div className="au-bar" aria-label={`${a.percent}% complete`}><i style={{ width: `${a.percent}%` }} /><i className="soon" style={{ width: `${Math.min(100 - a.percent, Math.round((a.inProgress / a.program.totalCredits) * 100))}%` }} /></div>
              <div className="au-nums">
                <span><b>{a.creditsDone}</b> of {a.program.totalCredits} credits</span>
                <span><b>{a.inProgress}</b> in progress</span>
                <span className={a.cgpaOk ? '' : 'bad-text'}>CGPA <b>{a.cgpa ?? '—'}</b>{a.program.minCgpa ? ` (need ${a.program.minCgpa})` : ''}</span>
              </div>
            </div>
            <div className="field au-whatif">
              <label htmlFor="au-w">What-If: another program</label>
              <select id="au-w" value={dept || a.myDept} onChange={(e) => setDept(e.target.value === a.myDept ? '' : e.target.value)}>
                {a.programs.map((p) => <option key={p.dept} value={p.dept}>{p.name}{p.dept === a.myDept ? ' (mine)' : ''}</option>)}
              </select>
            </div>
          </div>
          <div className="au-legend muted small"><span className="au-dot st-done" /> Complete <span className="au-dot st-progress" /> In progress <span className="au-dot st-needed" /> Still needed</div>
          {a.blocks.map((b) => {
            const shut = open[b.id] === undefined ? b.status === 'done' : !open[b.id];
            return (
              <section key={b.id} className="card au-block">
                <button className="au-bhead" aria-expanded={!shut} onClick={() => setOpen({ ...open, [b.id]: shut })}>
                  <span className={`au-dot st-${b.status}`} />
                  <span className="au-bname"><b>{b.name}</b><small className="muted">{b.rule} · {b.doneCredits} of {b.need} credits</small></span>
                  <span className={`au-tag st-${b.status}`}>{LABEL[b.status]}</span>
                </button>
                {!shut && (
                  <ul className="au-rows">
                    {b.courses.map((c) => (
                      <li key={c.code}>
                        <span className={`au-dot st-${c.status}`} />
                        <span className="au-c"><b>{c.code}</b> {c.title}</span>
                        <span className="au-cr">{c.credits} cr</span>
                        <span className="au-g">{c.status === 'done' ? `${c.grade} · ${c.semester}` : c.note || LABEL[c.status]}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            );
          })}
          {a.extra.length > 0 && (
            <section className="card au-block">
              <div className="au-bhead static"><span className="au-bname"><b>Other courses</b><small className="muted">Count toward your total credits only</small></span></div>
              <ul className="au-rows">{a.extra.map((c) => <li key={c.code}><span className="au-dot st-done" /><span className="au-c"><b>{c.code}</b> {c.title}</span><span className="au-cr">{c.credits} cr</span><span className="au-g">{c.grade} · {c.semester}</span></li>)}</ul>
            </section>
          )}
        </>
      ))}
    </Async>
  );
}
