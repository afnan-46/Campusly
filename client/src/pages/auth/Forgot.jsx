import { useState } from 'react';
import { Link } from 'react-router-dom';
import SignLayout from './SignLayout';
import Icon from '../../components/Icon';
import { api } from '../../lib/api';

export function Forgot() {
  const [id, setId] = useState('');
  const [err, setErr] = useState('');
  const [sent, setSent] = useState(null);
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setErr('');
    try {
      setSent(await api('/auth/forgot', { method: 'POST', body: { identifier: id } }));
    } catch (ex) {
      setErr(ex.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <SignLayout>
      <Link className="link back" to="/login"><Icon name="arrowl" size={16} />Back to sign in</Link>
      <h1>Forgot your password?</h1>
      <p className="sub">Enter your email or student ID. We tell the person who can help: your institution's admin, or for admins the Campusly team. They set a temporary password and give it to you. When you sign in with it, you choose your own.</p>
      {sent && <div className="alert ok" role="status"><Icon name="check" size={18} /><span>{sent.message}</span></div>}
      <form onSubmit={submit} noValidate>
        <div className="field"><label htmlFor="f-id">Email or student ID</label>
          <div className="input-wrap"><Icon name="mail" size={18} className="lead-ic" /><input id="f-id" type="text" value={id} onChange={(e) => setId(e.target.value)} placeholder="name@school.edu.bd or 2023-1-60-145" autoCapitalize="none" /></div>
          {err && <span className="err">{err}</span>}</div>
        <button className="btn lg mt" type="submit" disabled={busy || !!sent}>{busy ? 'Sending…' : sent ? 'Request sent' : 'Ask for a new password'}</button>
      </form>
    </SignLayout>
  );
}
