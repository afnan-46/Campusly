import { useState } from 'react';
import Icon from '../../components/Icon';
import Modal, { FieldErr, FormAlert, useSave } from '../../components/Modal';
import { Async, Empty } from '../../components/ui';
import { api } from '../../lib/api';
import { useApi } from '../../lib/useApi';
import { useApp } from '../../context/AppContext';
import { fmtStamp } from '../../lib/format';

// One notice card.
export function NoticeItem({ n, onDelete }) {
  return (
    <li className={`notice${n.pinned ? ' pinned' : ''}`}>
      <b>{n.pinned && <Icon name="notice" size={14} />} {n.title}</b>
      <p>{n.body}</p>
      <div className="notice-foot"><small className="muted">{n.authorName} ({n.authorRole}), to {n.audience}. {fmtStamp(n.createdAt)}</small>
        {onDelete && n.canDelete && <button type="button" className="link small" onClick={() => onDelete(n)}>Delete</button>}</div>
    </li>
  );
}

function PostForm({ d, onClose, onSaved }) {
  const { user, terms: t } = useApp();
  const first = d.canPostAll ? { kind: 'all' } : { kind: 'course', code: d.courses[0] || '' };
  const [f, setF] = useState({ title: '', body: '', audience: first, until: '', pinned: false });
  const [run, busy, errs, msg] = useSave();
  const aud = f.audience;
  const audValue = aud.kind === 'all' ? 'all' : aud.kind === 'group' ? `g:${aud.group}` : `c:${aud.code}`;
  function setAud(v) {
    if (v === 'all') setF({ ...f, audience: { kind: 'all' } });
    else if (v.startsWith('g:')) setF({ ...f, audience: { kind: 'group', group: v.slice(2) } });
    else setF({ ...f, audience: { kind: 'course', code: v.slice(2) } });
  }
  async function save() {
    if (await run(() => api('/notices', { method: 'POST', body: { ...f, until: f.until || null } }), 'Notice posted.')) onSaved();
  }
  return (
    <Modal title="Post a notice" sub="Students see it on their home page. Keep it short." onClose={onClose}
      footer={<><button className="btn ghost" onClick={onClose}>Cancel</button><button className="btn" disabled={busy} onClick={save}>Post notice</button></>}>
      <FormAlert msg={Object.keys(errs).length ? '' : msg} />
      <div className="field"><label htmlFor="n-to">Who should see it?</label>
        <select id="n-to" value={audValue} onChange={(e) => setAud(e.target.value)}>
          {d.canPostAll && <option value="all">Everyone</option>}
          {d.groups.length > 0 && <optgroup label={t.groups}>{d.groups.map((g) => <option key={g} value={`g:${g}`}>{g}</option>)}</optgroup>}
          {d.courses.length > 0 && <optgroup label={`Students of a ${t.course.toLowerCase()}`}>{d.courses.map((c) => <option key={c} value={`c:${c}`}>{c}</option>)}</optgroup>}
        </select><FieldErr errs={errs} k="audience" /></div>
      <div className="field"><label htmlFor="n-title">Title</label><input id="n-title" type="text" maxLength={90} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="e.g. Class test moved to Sunday" /><FieldErr errs={errs} k="title" /></div>
      <div className="field"><label htmlFor="n-body">Notice</label><textarea id="n-body" maxLength={1500} value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} /><FieldErr errs={errs} k="body" /></div>
      <div className="field"><label htmlFor="n-until">Show until <span className="muted">(optional)</span></label><input id="n-until" type="date" value={f.until} onChange={(e) => setF({ ...f, until: e.target.value })} /><FieldErr errs={errs} k="until" /></div>
      {user.role === 'admin' && <label className="check-line"><input type="checkbox" checked={f.pinned} onChange={(e) => setF({ ...f, pinned: e.target.checked })} /> Pin to the top</label>}
    </Modal>
  );
}

export default function Notices() {
  const state = useApi('/notices');
  const [posting, setPosting] = useState(false);
  const [run] = useSave();
  async function remove(n) { if (await run(() => api(`/notices/${n.id}`, { method: 'DELETE' }), 'Notice deleted.')) state.reload(); }
  return (
    <Async state={state}>
      {(d) => (
        <>
          <div className="row-between">
            <p className="muted">{d.canPost ? 'Notices for students. Old ones disappear after their date.' : 'News from your institution.'}</p>
            {d.canPost && <button className="btn" onClick={() => setPosting(true)}><Icon name="plus" size={16} />Post a notice</button>}
          </div>
          {d.notices.length ? <ul className="notice-list mt">{d.notices.map((n) => <NoticeItem key={n.id} n={n} onDelete={remove} />)}</ul>
            : <Empty text="No notices right now." />}
          {posting && <PostForm d={d} onClose={() => setPosting(false)} onSaved={() => { setPosting(false); state.reload(); }} />}
        </>
      )}
    </Async>
  );
}
