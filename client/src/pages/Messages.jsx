import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import Icon from '../components/Icon';
import Modal from '../components/Modal';
import { Async, Empty, ErrorBox, Loading } from '../components/ui';
import { api, cachePut, outbox } from '../lib/api';
import { fmtStamp, initials } from '../lib/format';
import { useApi } from '../lib/useApi';
import { useApp } from '../context/AppContext';

const POLL_MS = 5000;
const KEEP = 200;

// Runs fn now, every 5 seconds while the page is visible, and again when `again` changes.
function usePoll(fn, again) {
  useEffect(() => {
    fn();
    const id = setInterval(() => { if (!document.hidden) fn(); }, POLL_MS);
    return () => clearInterval(id);
  }, [fn, again]);
}

// crypto.randomUUID does not exist on plain http pages (campus-server mode), getRandomValues does.
// Links are refused by the server and get a student blocked, so catch them here before sending.
const LINK_RE = /(https?:\/\/|www\.|\b(bit\.ly|t\.me|wa\.me)\b)|(^|[^@\w.])([a-z0-9-]{2,}\.)+(com|net|org|info|xyz|io|me|co|ly|gg|tv|link|site|online|top|app|dev|in|bd)(\/|\b)/i;
const hasLink = (t) => LINK_RE.test(t.replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, ' '));

const newClientId = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');

function NewMessage({ onPick, onClose }) {
  const state = useApi('/messages/contacts');
  const [q, setQ] = useState('');
  return (
    <Modal title="New message" onClose={onClose}>
      <div className="input-wrap"><Icon name="search" size={18} className="lead-ic" />
        <input type="text" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name" aria-label="Search people" /></div>
      <Async state={state}>
        {(d) => {
          const hits = d.contacts.filter((c) => `${c.name} ${c.sub}`.toLowerCase().includes(q.trim().toLowerCase()));
          return (
            <div className="msg-list mt-s">
              {hits.slice(0, 50).map((c) => (
                <button key={c.id} type="button" className="msg-row" onClick={() => onPick(c.id)}>
                  <span className="avatar">{initials(c.name)}</span>
                  <span className="msg-who"><b>{c.name}</b><small>{c.sub}</small></span>
                </button>
              ))}
              {!hits.length && <p className="muted">{d.contacts.length ? 'Nobody matches your search.' : 'There is nobody you can message yet.'}</p>}
              {hits.length > 50 && <p className="hint">Type a name to see more people.</p>}
            </div>
          );
        }}
      </Async>
    </Modal>
  );
}

function Thread({ id, onBack, onChange }) {
  const { user, liveTick, loadNotifs, queued, setQueued, toast } = useApp();
  const [info, setInfo] = useState(null);
  const [list, setList] = useState([]);
  const [error, setError] = useState(null);
  const [text, setText] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const all = useRef([]);
  // Time of the newest message received by polling. Sent messages do not move it, or one that arrived just before would be missed.
  const cursor = useRef('');
  const clientId = useRef('');

  const merge = useCallback((more) => {
    const known = new Set(all.current.map((m) => m.id));
    const fresh = more.filter((m) => !known.has(m.id));
    if (!fresh.length) return;
    const nearEnd = window.innerHeight + window.scrollY > document.documentElement.scrollHeight - 160;
    const first = !all.current.length;
    all.current = [...all.current, ...fresh].sort((a, b) => a.createdAt.localeCompare(b.createdAt)).slice(-KEEP);
    setList(all.current);
    if (first || nearEnd) requestAnimationFrame(() => window.scrollTo(0, document.documentElement.scrollHeight));
  }, []);

  const load = useCallback(async () => {
    try {
      const path = `/messages/${id}`;
      const d = await api(cursor.current ? `${path}?after=${encodeURIComponent(cursor.current)}` : path);
      if (d.messages.length) cursor.current = d.messages[d.messages.length - 1].createdAt;
      merge(d.messages);
      setInfo(d);
      setError(null);
      cachePut(path, { ...d, messages: all.current }); // the whole thread stays readable offline
      if (d.messages.some((m) => m.fromId === id && !m.readAt) && !document.hidden) {
        await api(`/messages/${id}/read`, { method: 'POST' }).catch(() => {}); // a paused institution can read but not mark as read
        loadNotifs();
        onChange();
      }
    } catch (e) { setError(e); }
  }, [id, merge, loadNotifs, onChange]);
  usePoll(load, liveTick);

  async function send(e) {
    e.preventDefault();
    const t = text.trim();
    if (!t || busy) return;
    if (hasLink(t)) { setErr('Links are not allowed in Campusly messages. Remove the link and send again.'); return; }
    if (!clientId.current) clientId.current = newClientId(); // kept for a retry, so it is never delivered twice
    const body = { to: id, text: t, clientId: clientId.current };
    setBusy(true);
    setErr('');
    try {
      const d = await api('/messages', { method: 'POST', body });
      merge([d.message]);
      onChange();
      load(); // refreshes how many more messages a student can send before a reply
    } catch (ex) {
      if (ex.status === 401 || (ex.status === 403 && /blocked/i.test(ex.message))) { setErr(ex.message); setTimeout(() => window.location.assign('/login'), 4000); return; }
      if (ex.status !== 0) { setErr(ex.message); return; }
      outbox.add({ owner: user.id, path: '/messages', body });
      setQueued(outbox.count());
    } finally { setBusy(false); }
    clientId.current = '';
    setText('');
    requestAnimationFrame(() => window.scrollTo(0, document.documentElement.scrollHeight));
  }
  const [holding, setHolding] = useState(false);
  const [holdReason, setHoldReason] = useState('');
  async function hold() {
    setBusy(true); setErr('');
    try {
      const d = await api(`/messages/${id}/hold`, { method: 'POST', body: { reason: holdReason } });
      toast(d.message); setHolding(false); setHoldReason(''); load();
    } catch (ex) { setErr((ex.fields && ex.fields.reason) || ex.message); } finally { setBusy(false); }
  }
  async function liftHold() {
    try { await api(`/messages/${id}/hold`, { method: 'DELETE' }); toast('Hold lifted.'); load(); } catch (ex) { setErr(ex.message); }
  }
  async function report(m) {
    try {
      await api(`/messages/${m.id}/report`, { method: 'POST', body: {} });
      all.current = all.current.map((x) => (x.id === m.id ? { ...x, reported: true } : x));
      setList(all.current);
    } catch (ex) { setErr(ex.message); }
  }
  function onKey(e) {
    // Enter sends on computers. On phones it makes a new line, and the button sends.
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && matchMedia('(pointer:fine)').matches) send(e);
  }

  const back = <button type="button" className="link back msg-back" onClick={onBack}><Icon name="arrowl" size={16} />All messages</button>;
  if (!info) return <section className="msg-thread">{back}{error ? <ErrorBox error={error} onRetry={load} /> : <Loading />}</section>;
  const waiting = queued ? outbox.list().filter((i) => i.owner === user.id && i.path === '/messages' && i.body.to === id && !list.some((m) => m.clientId === i.body.clientId)) : [];
  return (
    <section className="msg-thread" aria-label={`Messages with ${info.person.name}`}>
      {back}
      <header className="msg-head"><span className="avatar">{initials(info.person.name)}</span><span className="msg-who"><b>{info.person.name}</b><small>{info.person.sub}</small></span>
        {info.canHold && !info.hold && <button type="button" className="btn sm ghost" onClick={() => setHolding(true)}><Icon name="pause" size={15} />Hold</button>}
      </header>
      {info.hold && (
        <div className="banner grey msg-hold" role="status"><span><b>On hold.</b> {info.person.name.split(' ')[0]} cannot message you. Your reason: {info.hold.reason}</span>
          <button type="button" className="btn sm ghost" onClick={liftHold}>Lift hold</button></div>
      )}
      {holding && (
        <Modal title={`Put ${info.person.name} on hold`} sub="They cannot message you until you lift it. The office that handles holds gets your reason." onClose={() => setHolding(false)}
          footer={<><button className="btn ghost" onClick={() => setHolding(false)}>Cancel</button><button className="btn" disabled={busy || holdReason.trim().length < 10} onClick={hold}>Put on hold</button></>}>
          <div className="field"><label htmlFor="hold-r">Reason</label>
            <textarea id="hold-r" value={holdReason} onChange={(e) => setHoldReason(e.target.value)} placeholder="e.g. Sends the same question many times a day after I answered it." />
            <span className="hint">Be clear and polite. The office will read it.</span></div>
          {err && <p className="err" role="alert">{err}</p>}
        </Modal>
      )}
      <div className="msg-body" role="log" aria-live="polite">
        {!list.length && !waiting.length && <p className="muted msg-none">No messages yet. Say hello.</p>}
        {list.map((m) => (
          <div key={m.id} className={`msg${m.fromId === user.id ? ' mine' : ''}`}>
            <p>{m.text}</p>
            <time>{fmtStamp(m.createdAt)}
              {m.fromId !== user.id && (m.reported ? <span className="msg-reported"> · Reported</span> : <button type="button" className="msg-report" onClick={() => report(m)}>Report</button>)}
            </time>
          </div>
        ))}
        {waiting.map((i) => (
          <div key={i.body.clientId} className="msg mine"><p>{i.body.text}</p><time>Waiting for connection</time></div>
        ))}
      </div>
      {info.canSend ? (
        <form className="msg-form" onSubmit={send}>
          {info.note && <p className="msg-note">{info.note}</p>}
          {err && <p className="err" role="alert">{err}</p>}
          <div>
            <textarea rows={1} maxLength={1000} value={text} placeholder="Write a message" aria-label="Write a message" onKeyDown={onKey}
              onChange={(e) => { setText(e.target.value); clientId.current = ''; }} />
            <button className="btn" type="submit" disabled={busy || !text.trim()} aria-label="Send"><Icon name="send" size={18} /></button>
          </div>
          <p className="msg-rules">For study and campus matters only. No links or offensive words: a student who sends them is blocked.{user.role === 'student' ? ' You can send 3 messages before a reply.' : ''}</p>
        </form>
      ) : <p className="hint msg-form">{info.reason}</p>}
    </section>
  );
}

export default function Messages() {
  const { user, liveTick } = useApp();
  const [params, setParams] = useSearchParams();
  const withId = params.get('with');
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [adding, setAdding] = useState(false);
  const load = useCallback(() => api('/messages').then((d) => { setData(d); setError(null); }).catch(setError), []);
  usePoll(load, liveTick);
  const open = (id) => { setAdding(false); setParams(id ? { with: id } : {}); };

  return (
    <div className={`msgs${withId ? ' open' : ''}`}>
      <section className="msg-side" aria-label="Conversations">
        <button type="button" className="btn" onClick={() => setAdding(true)}><Icon name="plus" size={16} />New message</button>
        {!data && (error ? <ErrorBox error={error} onRetry={load} /> : <Loading />)}
        {data && !data.conversations.length && <Empty text="No messages yet." />}
        {data && data.conversations.length > 0 && (
          <div className="msg-list">
            {data.conversations.map((c) => (
              <button key={c.person.id} type="button" className={`msg-row${c.unread ? ' unread' : ''}`} aria-current={c.person.id === withId ? 'true' : undefined} onClick={() => open(c.person.id)}>
                <span className="avatar">{initials(c.person.name)}</span>
                <span className="msg-who"><b>{c.person.name}</b><small>{c.last.fromId === user.id ? 'You: ' : ''}{c.last.text}</small></span>
                {c.unread > 0 && <span className="count" aria-label={`${c.unread} unread`}>{c.unread}</span>}
              </button>
            ))}
          </div>
        )}
      </section>
      {withId ? <Thread key={withId} id={withId} onBack={() => open(null)} onChange={load} /> : <p className="muted msg-pick">Choose a conversation, or start a new one.</p>}
      {adding && <NewMessage onPick={open} onClose={() => setAdding(false)} />}
    </div>
  );
}
