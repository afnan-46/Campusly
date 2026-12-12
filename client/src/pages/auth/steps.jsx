import { useState } from 'react';
import Icon from '../../components/Icon';
import { CodeBox } from '../../components/CodeField';
import { api, deviceKey } from '../../lib/api';

const Alert = ({ text }) => (text ? <div className="alert" role="alert"><Icon name="info" size={18} /><span>{text}</span></div> : null);

// After the right password: enter the code sent by email. ch = { challenge, sentTo, devCode, reason }.
export function CodeStep({ ch, setCh, onDone, onBack }) {
  const [code, setCode] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e) {
    e.preventDefault();
    if (code.length !== 6) { setErr('Enter the 6-digit code from the email.'); return; }
    setBusy(true); setErr('');
    try {
      onDone(await api('/auth/otp/verify', { method: 'POST', body: { challenge: ch.challenge, code, deviceKey: deviceKey() } }));
    } catch (ex) { setErr(ex.message); setBusy(false); }
  }
  async function resend() {
    try { setCh({ ...ch, ...(await api('/auth/otp/resend', { method: 'POST', body: { challenge: ch.challenge } })) }); } catch (ex) { setErr(ex.message); }
  }
  return (
    <form onSubmit={submit} noValidate>
      <button type="button" className="link back" onClick={onBack}><Icon name="arrowl" size={16} />Back</button>
      <h1>Check your email</h1>
      <p className="sub">{ch.reason === 'device'
        ? 'You are signing in on a new device. To keep your institution safe, enter the code we emailed you.'
        : 'One last step: enter the code we emailed you. This proves the email is yours. You only do this once.'}</p>
      <CodeBox value={code} onChange={setCode} sentTo={ch.sentTo} devCode={ch.devCode} onResend={resend} />
      <Alert text={err} />
      <button className="btn lg mt" type="submit" disabled={busy}>{busy ? 'Checking…' : 'Continue'}</button>
    </form>
  );
}

// An account with no email adds one, then gets a code there.
export function EmailStep({ ch, setCh, onBack }) {
  const [email, setEmail] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e) {
    e.preventDefault();
    setBusy(true); setErr('');
    try { setCh({ ...ch, ...(await api('/auth/otp/email', { method: 'POST', body: { challenge: ch.challenge, email: email.trim() } })) }); } catch (ex) { setErr((ex.fields && ex.fields.email) || ex.message); setBusy(false); }
  }
  return (
    <form onSubmit={submit} noValidate>
      <button type="button" className="link back" onClick={onBack}><Icon name="arrowl" size={16} />Back</button>
      <h1>Add your email</h1>
      <p className="sub">Your account has no email yet. Add one you can open, like your Gmail. Sign-in and password codes go there.</p>
      <div className="field"><label htmlFor="e-mail">Email</label><input id="e-mail" type="email" autoFocus value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@gmail.com" autoComplete="email" autoCapitalize="none" /></div>
      <Alert text={err} />
      <button className="btn lg mt" type="submit" disabled={busy}>{busy ? 'Sending…' : 'Send me a code'}</button>
    </form>
  );
}

// First password, or a forgotten one: email a code, then choose a password with it.
export function ResetStep({ institutionId, identifier, first, onDone, onBack }) {
  const [sent, setSent] = useState(null);
  const [code, setCode] = useState('');
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [show, setShow] = useState(false);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  async function send() {
    setBusy(true); setErr('');
    try { setSent(await api('/auth/code/send', { method: 'POST', body: { institutionId, identifier } })); } catch (ex) { setErr(ex.message); } finally { setBusy(false); }
  }
  async function submit(e) {
    e.preventDefault();
    if (code.length !== 6) { setErr('Enter the 6-digit code from the email.'); return; }
    if (pw.length < 8) { setErr('Use at least 8 characters for your password.'); return; }
    if (pw !== pw2) { setErr('The two passwords do not match.'); return; }
    setBusy(true); setErr('');
    try {
      onDone(await api('/auth/code/reset', { method: 'POST', body: { institutionId, identifier, code, password: pw, deviceKey: deviceKey() } }));
    } catch (ex) { setErr((ex.fields && ex.fields.password) || ex.message); setBusy(false); }
  }
  return (
    <>
      <button type="button" className="link back" onClick={onBack}><Icon name="arrowl" size={16} />Back</button>
      <h1>{first ? 'Choose your password' : 'Forgot your password?'}</h1>
      {!sent ? (
        <>
          <p className="sub">{first ? 'Welcome! Your account is ready. ' : ''}We will email a 6-digit code to the email on your account. With it, you choose {first ? 'your' : 'a new'} password.</p>
          <p className="hint">Account for <b>{identifier}</b></p>
          <Alert text={err} />
          <button className="btn lg mt" type="button" onClick={send} disabled={busy}>{busy ? 'Sending…' : 'Email me a code'}</button>
          <p className="hint mt">No email on your account, or you cannot open it? Visit your institution's account support office. They check who you are and help you.</p>
        </>
      ) : (
        <form onSubmit={submit} noValidate>
          <div className="alert ok" role="status"><Icon name="check" size={18} /><span>{sent.message}</span></div>
          <CodeBox value={code} onChange={setCode} devCode={sent.devCode} onResend={send} />
          <div className="field"><label htmlFor="r-pw">New password</label>
            <div className="input-wrap">
              <input id="r-pw" type={show ? 'text' : 'password'} className="has-toggle" style={{ paddingLeft: 16 }} value={pw} onChange={(e) => setPw(e.target.value)} placeholder="At least 8 characters" autoComplete="new-password" />
              <button type="button" className="pw-toggle" onClick={() => setShow(!show)} aria-label={show ? 'Hide password' : 'Show password'}><Icon name={show ? 'eyeoff' : 'eye'} size={18} /></button>
            </div></div>
          <div className="field"><label htmlFor="r-pw2">Type it again</label><input id="r-pw2" type={show ? 'text' : 'password'} value={pw2} onChange={(e) => setPw2(e.target.value)} autoComplete="new-password" /></div>
          <Alert text={err} />
          <button className="btn lg mt" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save password and sign in'}</button>
        </form>
      )}
    </>
  );
}
