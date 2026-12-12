import { useState } from 'react';
import Icon from './Icon';
import { EmailWithCode } from './CodeField';
import { api } from '../lib/api';
import { useApp } from '../context/AppContext';

// Your sign-in email. Changing it needs a code sent to the new address.
export default function EmailCard() {
  const { user, setUser, toast } = useApp();
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  async function save(e) {
    e.preventDefault();
    if (code.length !== 6) { setErr('Enter the 6-digit code.'); return; }
    setBusy(true); setErr('');
    try {
      const d = await api('/auth/email', { method: 'POST', body: { code } });
      setUser(d.user); toast(d.message); setOpen(false); setEmail(''); setCode('');
    } catch (ex) { setErr(ex.message); } finally { setBusy(false); }
  }
  return (
    <section className="card card-pad">
      <h2><Icon name="mail" size={18} /> Email</h2>
      <p className="mt-xs">{user.email ? <b>{user.email}</b> : <span className="muted">No email yet</span>}
        {user.email && <span className={`dotline ${user.emailVerified ? 'ok' : 'warn'}`} style={{ marginLeft: 10 }}>{user.emailVerified ? 'Confirmed' : 'Not confirmed'}</span>}</p>
      <p className="hint mt-xs">Sign-in and password codes go to this email.</p>
      {!open ? <button className="btn ghost mt" onClick={() => setOpen(true)}>Change email</button> : (
        <form onSubmit={save} noValidate className="mt-s">
          <EmailWithCode idPrefix="me" label="New email" email={email} setEmail={setEmail} code={code} setCode={setCode}
            send={(v) => api('/auth/email/code', { method: 'POST', body: { email: v } })} codeError={err} />
          <div className="inline mt-s">
            <button className="btn" type="submit" disabled={busy || code.length !== 6}>{busy ? 'Saving…' : 'Save new email'}</button>
            <button className="btn ghost" type="button" onClick={() => { setOpen(false); setErr(''); }}>Cancel</button>
          </div>
        </form>
      )}
    </section>
  );
}
