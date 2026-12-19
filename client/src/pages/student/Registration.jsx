import { useEffect, useMemo, useState } from 'react';
import Icon from '../../components/Icon';
import Modal, { FormAlert, useSave } from '../../components/Modal';
import { Async, Empty } from '../../components/ui';
import { api } from '../../lib/api';
import { useApi } from '../../lib/useApi';
import { fmtDay, fmtTime } from '../../lib/format';
import { useApp } from '../../context/AppContext';
import WeekGrid, { meetText } from '../../components/WeekGrid';
import '../../registration.css';

const MODES = [['in_person', 'In person'], ['online', 'Online'], ['hybrid', 'Hybrid']];
const SORTS = [['days', 'Fewest days on campus'], ['late', 'Start later'], ['early', 'Finish earlier']];
const when = (iso) => (iso ? `${fmtDay(iso)}, ${fmtTime(new Date(iso).toTimeString().slice(0, 5))}` : '');
const seatText = (s) => (s.open > 0 ? `${s.open} of ${s.seats} seats open` : `Full${s.waitlist ? `, ${s.waitlist} waiting` : ''}`);

// Course registration for university students: plan in the Schedule Builder, then register.
export default function Registration() {
  const me = useApi('/registration/me');
  const [tab, setTab] = useState('builder');
  return (
    <Async state={me}>
      {(d) => (!d.term ? <Empty text="Registration has not been set up for the next term yet." /> : (
        <>
          <Header d={d} />
          <div className="tabs mt" role="tablist">
            <button role="tab" aria-selected={tab === 'builder'} className={tab === 'builder' ? 'on' : ''} onClick={() => setTab('builder')}>Schedule Builder</button>
            <button role="tab" aria-selected={tab === 'mine'} className={tab === 'mine' ? 'on' : ''} onClick={() => setTab('mine')}>My classes ({d.enrolled.length})</button>
          </div>
          {tab === 'builder' ? <Builder d={d} reload={me.reload} onDone={() => setTab('mine')} /> : <MyClasses d={d} reload={me.reload} />}
        </>
      ))}
    </Async>
  );
}

function Header({ d }) {
  const w = d.window;
  return (
    <>
      <div className="reg-head card card-pad">
        <div>
          <div className="muted small">{d.term.name} registration, {d.dept}</div>
          <b className="reg-state">{w.open ? 'Open now' : w.opensAt && new Date(w.opensAt) > new Date() ? `Opens ${when(w.opensAt)}` : 'Closed'}</b>
          <div className="muted small">{w.open ? `Add/drop until ${fmtDay(w.closesAt)}` : w.reason}</div>
        </div>
        <div className="reg-credits">
          <span className="big">{d.credits}</span>
          <span className="muted small">credits taken<br />need {d.rule.min}–{d.rule.max}</span>
        </div>
      </div>
      {d.holds.map((h) => (
        <div key={h.id} className="banner bad mt-s" role="alert"><span><b>Registration hold.</b> {h.reason}</span></div>
      ))}
    </>
  );
}

// ---------- Schedule Builder ----------
function Builder({ d, reload, onDone }) {
  const { toast } = useApp();
  const courses = useApi('/registration/courses');
  const [codes, setCodes] = useState(() => { try { return JSON.parse(localStorage.getItem('sb-codes')) || []; } catch { return []; } });
  const [pinned, setPinned] = useState([]);
  const [modes, setModes] = useState(['in_person', 'online', 'hybrid']);
  const [includeFull, setIncludeFull] = useState(false);
  const [sort, setSort] = useState('days');
  const [personal, setPersonal] = useState(d.personal || []);
  const [res, setRes] = useState(null);
  const [i, setI] = useState(0);
  const [q, setQ] = useState('');
  const [detail, setDetail] = useState(null);
  const [addTime, setAddTime] = useState(false);
  const [run, busy, , msg] = useSave();

  useEffect(() => { try { localStorage.setItem('sb-codes', JSON.stringify(codes)); } catch { /* ignore */ } }, [codes]);
  useEffect(() => {
    if (!codes.length) { setRes(null); return; }
    let live = true;
    api('/registration/generate', { method: 'POST', body: { codes, pinned, personal, modes, includeFull, sort } })
      .then((r) => { if (live) { setRes(r); setI(0); } })
      .catch((e) => { if (live) setRes({ error: e.message, options: [], total: 0, missing: [] }); });
    return () => { live = false; };
  }, [JSON.stringify([codes, pinned, personal, modes, includeFull, sort])]); // eslint-disable-line react-hooks/exhaustive-deps

  const all = (courses.data && courses.data.courses) || [];
  const chosen = codes.map((c) => all.find((x) => x.code === c)).filter(Boolean);
  const credits = chosen.reduce((n, c) => n + c.credits, 0);
  const opt = res && res.options[i];
  const matches = q.trim() ? all.filter((c) => !codes.includes(c.code) && `${c.code} ${c.title}`.toLowerCase().includes(q.trim().toLowerCase())).slice(0, 6) : [];

  function add(c) {
    if (c.missing.length) { toast(`${c.code} needs ${c.missing.join(', ')} first.`); return; }
    setCodes([...codes, c.code]); setQ('');
  }
  const remove = (code) => { setCodes(codes.filter((x) => x !== code)); setPinned(pinned.filter((id) => !all.find((c) => c.code === code)?.sections.some((s) => s.id === id))); };
  const togglePin = (s) => setPinned((p) => (p.includes(s.id) ? p.filter((x) => x !== s.id) : [...p.filter((id) => !all.find((c) => c.code === s.code)?.sections.some((x) => x.id === id)), s.id]));
  async function savePersonal(list) { setPersonal(list); await api('/registration/personal', { method: 'PUT', body: { personal: list } }).catch(() => {}); }
  async function save() {
    if (await run(() => api('/registration/builds', { method: 'POST', body: { sectionIds: opt.sections.map((s) => s.id) } }), 'Saved to your favourite builds.')) reload();
  }
  async function register(ids) {
    const r = await run(() => api('/registration/enroll', { method: 'POST', body: { sectionIds: ids, waitlist: true } }));
    if (r) {
      toast([r.registered.length ? `Registered: ${r.registered.join(', ')}` : '', r.waitlisted.length ? `Waitlist: ${r.waitlisted.join(', ')}` : ''].filter(Boolean).join('. ') || 'Done.');
      reload(); onDone();
    }
  }
  const over = credits > d.rule.max;

  return (
    <div className="sb mt">
      <aside className="sb-side">
        <div className="card card-pad">
          <label className="lbl" htmlFor="sb-q">Add courses</label>
          <div className="input-wrap"><Icon name="search" size={18} className="lead-ic" /><input id="sb-q" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Code or title, e.g. CSE360" /></div>
          {matches.length > 0 && (
            <ul className="sb-suggest">
              {matches.map((c) => (
                <li key={c.code}><button onClick={() => add(c)} className={c.missing.length ? 'locked' : ''}>
                  <b>{c.code}</b> {c.title}<small>{c.credits} cr{c.missing.length ? ` · needs ${c.missing.join(', ')}` : ` · ${c.sections.length} section${c.sections.length > 1 ? 's' : ''}`}</small>
                </button></li>
              ))}
            </ul>
          )}
          <ul className="sb-chosen">
            {chosen.map((c) => (
              <li key={c.code}><div><b>{c.code}</b> <span className="muted">{c.title}</span></div><button className="icon-btn" aria-label={`Remove ${c.code}`} onClick={() => remove(c.code)}><Icon name="x" size={16} /></button></li>
            ))}
          </ul>
          {!chosen.length && <p className="muted small mt-s">Pick the courses you want. The builder makes every timetable that has no clash.</p>}
          <div className={`sb-credit ${over ? 'bad' : credits && credits < d.rule.min ? 'warn' : ''}`}>
            <span>{credits} credits</span><span className="muted">your department: {d.rule.min}–{d.rule.max}</span>
          </div>
        </div>

        <div className="card card-pad mt-s">
          <div className="lbl">Filters</div>
          <div className="chips">
            {MODES.map(([k, l]) => (
              <button key={k} className={`chip${modes.includes(k) ? ' on' : ''}`} aria-pressed={modes.includes(k)} onClick={() => setModes(modes.includes(k) ? modes.filter((x) => x !== k) : [...modes, k])}>{l}</button>
            ))}
          </div>
          <label className="check-line mt-s"><input type="checkbox" checked={includeFull} onChange={(e) => setIncludeFull(e.target.checked)} /> Show full sections (waitlist)</label>
          <label className="lbl mt-s" htmlFor="sb-sort">Sort</label>
          <select id="sb-sort" value={sort} onChange={(e) => setSort(e.target.value)}>{SORTS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        </div>

        <div className="card card-pad mt-s">
          <div className="row-between"><span className="lbl">My busy times</span><button className="btn sm ghost" onClick={() => setAddTime(true)}><Icon name="plus" size={14} /> Add</button></div>
          {personal.length ? (
            <ul className="sb-chosen">
              {personal.map((t, k) => <li key={k}><span>{t.label || 'Busy'}: {t.day} {fmtTime(t.start)}–{fmtTime(t.end)}</span><button className="icon-btn" aria-label="Remove" onClick={() => savePersonal(personal.filter((_, j) => j !== k))}><Icon name="x" size={16} /></button></li>)}
            </ul>
          ) : <p className="muted small">Job, travel or prayer times. Classes are never placed there.</p>}
        </div>

        {d.builds.length > 0 && (
          <div className="card card-pad mt-s">
            <div className="lbl">Favourite builds</div>
            <ul className="sb-builds">
              {d.builds.map((b) => (
                <li key={b.id}>
                  <div><b>{b.name}</b><small className="muted">{b.sections.map((s) => `${s.code}.${s.sec}`).join(', ')}</small></div>
                  <div className="row-end">
                    <button className="btn sm" disabled={!d.window.open || busy} onClick={() => register(b.sections.filter((s) => !s.mine).map((s) => s.id))}>Register</button>
                    <button className="icon-btn" aria-label={`Delete ${b.name}`} onClick={async () => { await api(`/registration/builds/${b.id}`, { method: 'DELETE' }); reload(); }}><Icon name="trash" size={16} /></button>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}
      </aside>

      <section className="sb-main">
        <FormAlert msg={msg} />
        {!codes.length ? <Empty text="Add courses on the left to see timetables." /> : !res ? <div className="card card-pad muted">Building timetables…</div> : (
          <>
            {res.missing.length > 0 && <div className="banner warn"><span>No section fits for <b>{res.missing.join(', ')}</b> with these filters and busy times.</span></div>}
            {res.total === 0 ? <Empty text={res.error || 'No timetable without a clash. Remove a course, unpin a section, or show full sections.'} /> : (
              <>
                <div className="sb-pager card card-pad">
                  <button className="icon-btn" aria-label="Previous" disabled={i === 0} onClick={() => setI(i - 1)}><Icon name="arrowl" /></button>
                  <div className="sb-count"><b>{i + 1} of {res.total > res.options.length ? `${res.options.length}+` : res.options.length}</b><small className="muted">{opt.days} days on campus · {fmtTime(opt.start)}–{fmtTime(opt.end)} · {opt.credits} cr</small></div>
                  <button className="icon-btn" aria-label="Next" disabled={i >= res.options.length - 1} onClick={() => setI(i + 1)}><Icon name="arrowr" /></button>
                  <button className="btn sm ghost" onClick={() => setI(Math.floor(Math.random() * res.options.length))}><Icon name="refresh" size={14} /> Shuffle</button>
                </div>
                <WeekGrid sections={opt.sections} personal={personal} onPick={setDetail} />
                <ul className="sb-secs">
                  {opt.sections.map((s) => (
                    <li key={s.id} className="card card-pad">
                      <button className="sb-sec" onClick={() => setDetail(s)}>
                        <b>{s.code}.{s.sec}</b> <span>{s.title}</span>
                        <small className="muted">{meetText(s)} · {s.room || s.modeLabel} · {s.faculty ? s.faculty.name : 'Teacher to be announced'}</small>
                        <small className={s.open ? 'ok-text' : 'warn-text'}>{seatText(s)}</small>
                      </button>
                      <button className={`btn sm ${pinned.includes(s.id) ? '' : 'ghost'}`} aria-pressed={pinned.includes(s.id)} onClick={() => togglePin(s)}><Icon name="pin" size={14} /> {pinned.includes(s.id) ? 'Pinned' : 'Pin'}</button>
                    </li>
                  ))}
                </ul>
                <div className="row-end mt">
                  <button className="btn ghost" disabled={busy || d.builds.length >= 5} onClick={save}><Icon name="award" size={16} /> Save as favourite</button>
                  <button className="btn" disabled={busy || !d.window.open || over} onClick={() => register(opt.sections.filter((s) => !s.mine).map((s) => s.id))}>Register this build</button>
                </div>
                {!d.window.open && <p className="muted small right mt-s">{d.window.reason}</p>}
                {over && <p className="err right mt-s">This is over your {d.rule.max}-credit limit.</p>}
              </>
            )}
          </>
        )}
      </section>
      {detail && <ClassDetails s={detail} onClose={() => setDetail(null)} />}
      {addTime && <BusyTime onClose={() => setAddTime(false)} onAdd={(t) => { savePersonal([...personal, t]); setAddTime(false); }} />}
    </div>
  );
}

function ClassDetails({ s, onClose }) {
  return (
    <Modal title={`${s.code}.${s.sec} ${s.title}`} sub={`${s.credits} credits`} onClose={onClose}>
      <dl className="dl">
        <dt>Teacher</dt><dd>{s.faculty ? s.faculty.name : 'To be announced'}</dd>
        <dt>Class times</dt><dd>{meetText(s)}</dd>
        <dt>Room</dt><dd>{s.room || '—'} ({s.modeLabel})</dd>
        <dt>Seats</dt><dd>{seatText(s)}</dd>
        <dt>Prerequisites</dt><dd>{s.prereqs.length ? s.prereqs.join(', ') : 'None'}</dd>
        {s.restrictDept && <><dt>Only for</dt><dd>{s.restrictDept} students</dd></>}
      </dl>
    </Modal>
  );
}

function BusyTime({ onClose, onAdd }) {
  const [t, setT] = useState({ label: '', day: 'Sun', start: '15:00', end: '18:00' });
  const ok = t.start < t.end;
  return (
    <Modal title="Add a busy time" sub="The builder won't place classes here." onClose={onClose}
      footer={<><button className="btn ghost" onClick={onClose}>Cancel</button><button className="btn" disabled={!ok} onClick={() => onAdd(t)}>Add</button></>}>
      <div className="field"><label htmlFor="bt-l">What is it? (optional)</label><input id="bt-l" value={t.label} onChange={(e) => setT({ ...t, label: e.target.value })} placeholder="e.g. Part-time job" /></div>
      <div className="form-grid">
        <div className="field"><label htmlFor="bt-d">Day</label><select id="bt-d" value={t.day} onChange={(e) => setT({ ...t, day: e.target.value })}>{['Sat', 'Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri'].map((x) => <option key={x}>{x}</option>)}</select></div>
        <div className="field"><label htmlFor="bt-s">From</label><input id="bt-s" type="time" value={t.start} onChange={(e) => setT({ ...t, start: e.target.value })} /></div>
        <div className="field"><label htmlFor="bt-e">To</label><input id="bt-e" type="time" value={t.end} onChange={(e) => setT({ ...t, end: e.target.value })} /></div>
      </div>
    </Modal>
  );
}

// ---------- My classes: drop, swap, waitlists ----------
function MyClasses({ d, reload }) {
  const [run, busy, , msg] = useSave();
  const [swap, setSwap] = useState(null);
  async function drop(s) {
    if (await run(() => api('/registration/drop', { method: 'POST', body: { sectionId: s.id } }), `Dropped ${s.code}.`)) reload();
  }
  async function leave(s) {
    if (await run(() => api('/registration/waitlist/leave', { method: 'POST', body: { sectionId: s.id } }), `Left the ${s.code} waitlist.`)) reload();
  }
  return (
    <div className="mt">
      <FormAlert msg={msg} />
      {d.enrolled.length ? (
        <>
          <WeekGrid sections={d.enrolled} personal={d.personal} />
          <ul className="sb-secs mt">
            {d.enrolled.map((s) => (
              <li key={s.id} className="card card-pad">
                <div className="sb-sec"><b>{s.code}.{s.sec}</b> <span>{s.title}</span><small className="muted">{meetText(s)} · {s.room || s.modeLabel} · {s.faculty ? s.faculty.name : 'Teacher to be announced'}</small></div>
                {d.window.open && (
                  <div className="row-end">
                    <button className="btn sm ghost" disabled={busy} onClick={() => setSwap(s)}>Swap</button>
                    <button className="btn sm ghost danger" disabled={busy} onClick={() => drop(s)}>Drop</button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </>
      ) : <Empty text="You are not registered for any class this term yet." />}
      {d.waitlisted.length > 0 && (
        <>
          <h3 className="sec-title mt">Waitlists</h3>
          <ul className="sb-secs">
            {d.waitlisted.map((s) => (
              <li key={s.id} className="card card-pad">
                <div className="sb-sec"><b>{s.code}.{s.sec}</b> <span>{s.title}</span><small className="muted">Position {s.waitPos} of {s.waitlist}. You get the seat automatically if one opens.</small></div>
                <button className="btn sm ghost" disabled={busy} onClick={() => leave(s)}>Leave</button>
              </li>
            ))}
          </ul>
        </>
      )}
      {!d.window.open && d.enrolled.length > 0 && <p className="muted small mt">{d.window.reason} After add/drop, ask the registrar office about withdrawing (W).</p>}
      {swap && <Swap from={swap} onClose={() => setSwap(null)} onDone={() => { setSwap(null); reload(); }} />}
    </div>
  );
}

function Swap({ from, onClose, onDone }) {
  const courses = useApi(`/registration/courses?q=${encodeURIComponent(from.code)}`);
  const [to, setTo] = useState('');
  const [run, busy, , msg] = useSave();
  const list = useMemo(() => ((courses.data && courses.data.courses.find((c) => c.code === from.code)) || { sections: [] }).sections.filter((s) => s.id !== from.id), [courses.data, from]);
  async function go() {
    if (await run(() => api('/registration/swap', { method: 'POST', body: { fromSectionId: from.id, toSectionId: to } }), 'Section changed.')) onDone();
  }
  return (
    <Modal title={`Swap ${from.code} section`} sub={`You keep section ${from.sec} unless the new one works.`} onClose={onClose}
      footer={<><button className="btn ghost" onClick={onClose}>Cancel</button><button className="btn" disabled={!to || busy} onClick={go}>Swap</button></>}>
      <FormAlert msg={msg} />
      {list.length ? (
        <div className="opt-list">
          {list.map((s) => (
            <label key={s.id} className={`opt${to === s.id ? ' on' : ''}`}>
              <input type="radio" name="swap" value={s.id} checked={to === s.id} onChange={() => setTo(s.id)} disabled={!s.open} />
              <span><b>Section {s.sec}</b> · {meetText(s)}<br /><small className="muted">{s.faculty ? s.faculty.name : ''} · {seatText(s)}</small></span>
            </label>
          ))}
        </div>
      ) : <p className="muted">There is no other section of {from.code}.</p>}
    </Modal>
  );
}
