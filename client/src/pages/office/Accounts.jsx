import { useEffect, useState } from 'react';
import Icon from '../../components/Icon';
import Modal, { FieldErr, FormAlert, useSave } from '../../components/Modal';
import { Async, Empty } from '../../components/ui';
import { api } from '../../lib/api';
import { useApi } from '../../lib/useApi';
import { fmtStamp } from '../../lib/format';

// Account support: help people who cannot get in. You never see or set a password:
// you send a code to their email, unlock, unblock, fix their email after checking them in person, or sign them out.
function statusOf(p) {
  if (p.status === 'blocked') return ['bad', 'Blocked'];
  if (p.locked) return ['warn', 'Locked'];
  if (!p.hasPassword) return ['grey', 'Not started'];
  if (p.needsHelp) return ['warn', 'Asked for help'];
  if (p.email && !p.emailVerified) return ['grey', 'Email not confirmed'];
  return ['ok', 'Fine'];
}

function Help({ person: first, onClose, onChanged }) {
  const [p, setP] = useState(first);
  const [mode, setMode] = useState(null); // email | unblock
  const [email, setEmail] = useState(first.email);
  const [checked, setChecked] = useState(false);
  const [note, setNote] = useState('');
  const [done, setDone] = useState('');
  const [run, busy, errs, msg] = useSave();
  async function act(path, body) {
    const d = await run(() => api(`/support/people/${p.id}/${path}`, { method: 'POST', body: body || {} }));
    if (d) { if (d.person) setP(d.person); setDone(d.message); setMode(null); onChanged(); }
  }
  const [s, label] = statusOf(p);
  return (
    <Modal title={p.name} sub={`${p.roleLabel}${p.sid ? `, ${p.sid}` : ''}${p.dept ? `, ${p.dept}` : ''}`} onClose={onClose}
      footer={<button className="btn ghost" onClick={onClose}>Close</button>}>
      {done && <div className="alert ok" role="status"><Icon name="check" size={18} /><span>{done}</span></div>}
      <FormAlert msg={Object.keys(errs).length ? '' : msg} />
      <dl className="detail-grid">
        <dt>Status</dt><dd><span className={`dotline ${s}`}>{label}</span></dd>
        <dt>Email</dt><dd>{p.email || <span className="muted">None</span>}{p.email && !p.emailVerified ? <small className="muted"> (not confirmed yet)</small> : null}</dd>
        {p.status === 'blocked' && <><dt>Blocked for</dt><dd>{p.blockedReason || 'No reason saved'}</dd></>}
        <dt>Signed in on</dt><dd>{p.devices} device{p.devices === 1 ? '' : 's'}</dd>
      </dl>

      {mode === null && (
        <div className="action-list mt">
          {p.status === 'blocked' && <button className="action" onClick={() => setMode('unblock')}><Icon name="unlock" /><span><b>Unblock</b><small>Read why it was blocked, talk to them, then unblock.</small></span></button>}
          {p.locked && <button className="action" disabled={busy} onClick={() => act('unlock')}><Icon name="unlock" /><span><b>Unlock sign-in</b><small>Too many wrong passwords. Let them try again now.</small></span></button>}
          <button className="action" disabled={busy || !p.email || p.status === 'blocked'} onClick={() => act('send-code')}><Icon name="mail" /><span><b>Email a password code</b><small>{p.email ? 'They use it on the sign-in page to choose a new password.' : 'Add their email first.'}</small></span></button>
          <button className="action" onClick={() => setMode('email')}><Icon name="edit" /><span><b>{p.email ? 'Change email' : 'Add email'}</b><small>Only after checking their ID card face to face.</small></span></button>
          <button className="action" disabled={busy || !p.devices} onClick={() => act('sign-out')}><Icon name="out" /><span><b>Sign out everywhere</b><small>Lost phone or a shared computer.</small></span></button>
        </div>
      )}

      {mode === 'unblock' && (
        <div className="mt">
          <div className="field"><label htmlFor="ub-note">Your note (kept in the history)</label>
            <textarea id="ub-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Spoke to the student and their guardian. They understand the rules." /></div>
          <div className="inline"><button className="btn" disabled={busy || note.trim().length < 5} onClick={() => act('unblock', { note })}>Unblock</button><button className="btn ghost" onClick={() => setMode(null)}>Back</button></div>
        </div>
      )}

      {mode === 'email' && (
        <div className="mt">
          <div className="field"><label htmlFor="ch-mail">New email</label><input id="ch-mail" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@gmail.com" /><FieldErr errs={errs} k="email" /></div>
          <label className="check-line"><input type="checkbox" checked={checked} onChange={(e) => setChecked(e.target.checked)} /> I checked who this person is (ID card, face to face).</label>
          <p className="hint mt-s">They will be signed out, and they confirm the new email with a code when they next sign in.</p>
          <div className="inline mt-s"><button className="btn" disabled={busy || !checked} onClick={() => act('email', { email, checked })}>Save email</button><button className="btn ghost" onClick={() => setMode(null)}>Back</button></div>
        </div>
      )}
    </Modal>
  );
}

function History() {
  const state = useApi('/support/log');
  return (
    <Async state={state}>
      {(d) => (d.entries.length ? (
        <ul className="history">
          {d.entries.map((e) => (
            <li key={e.id}><b>{e.action}</b>: {e.targetName}<small>{e.byName}, {fmtStamp(e.createdAt)}{e.note ? `. ${e.note}` : ''}</small></li>
          ))}
        </ul>
      ) : <Empty text="Nothing done yet." />)}
    </Async>
  );
}

export default function Accounts() {
  const [tab, setTab] = useState('people');
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(null);
  useEffect(() => { const t = setTimeout(() => setQuery(q.trim()), 300); return () => clearTimeout(t); }, [q]);
  const state = useApi(`/support/people${query.length >= 2 ? `?q=${encodeURIComponent(query)}` : ''}`, [query]);
  return (
    <>
      <p className="muted">Help people who cannot sign in. You never see their password: they choose it with a code sent to their email.</p>
      <div className="seg mt" role="tablist" aria-label="View">
        <button role="tab" aria-selected={tab === 'people'} aria-pressed={tab === 'people'} onClick={() => setTab('people')}>People</button>
        <button role="tab" aria-selected={tab === 'history'} aria-pressed={tab === 'history'} onClick={() => setTab('history')}>History</button>
      </div>
      {tab === 'history' ? <div className="sec"><History /></div> : (
        <>
          <div className="input-wrap mt"><Icon name="search" size={18} className="lead-ic" />
            <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name, ID or email" aria-label="Search people" /></div>
          <Async state={state}>
            {(d) => (
              <>
                <h3 className="mt">{d.attention ? 'Needs attention' : `Results for "${query}"`}</h3>
                {d.people.length ? (
                  <ul className="people-list mt-s">
                    {d.people.map((p) => {
                      const [s, label] = statusOf(p);
                      return (
                        <li key={p.id}><button type="button" onClick={() => setOpen(p)}>
                          <span><b>{p.name}</b><small>{p.roleLabel}{p.sid ? `, ${p.sid}` : ''}{p.email ? `, ${p.email}` : ''}</small></span>
                          <span className={`dotline ${s}`}>{label}</span>
                        </button></li>
                      );
                    })}
                  </ul>
                ) : <Empty text={d.attention ? 'Nobody needs help right now. Search to find anyone.' : 'No one found.'} />}
              </>
            )}
          </Async>
        </>
      )}
      {open && <Help person={open} onClose={() => setOpen(null)} onChanged={state.reload} />}
    </>
  );
}
