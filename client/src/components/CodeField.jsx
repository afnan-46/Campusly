import { useEffect, useState } from 'react';

// The 6-digit code box, with a "send again" link that waits a little between sends.
export function CodeBox({ id = 'code', value, onChange, error, sentTo, devCode, onResend, autoFocus = true }) {
  const [wait, setWait] = useState(45);
  useEffect(() => {
    if (wait <= 0) return undefined;
    const t = setTimeout(() => setWait(wait - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);
  return (
    <div className="field">
      <label htmlFor={id}>6-digit code</label>
      <input id={id} className="code-input" type="text" inputMode="numeric" autoComplete="one-time-code" maxLength={6} autoFocus={autoFocus}
        value={value} onChange={(e) => onChange(e.target.value.replace(/\D/g, '').slice(0, 6))} placeholder="••••••" />
      {sentTo && <span className="hint">We sent it to <b>{sentTo}</b>. Check the spam folder too.</span>}
      {devCode && <span className="hint dev-code">Demo: your code is <b>{devCode}</b> (demo emails are not real, so it is shown here).</span>}
      {error && <span className="err">{error}</span>}
      {onResend && (
        <span className="hint">{wait > 0 ? `You can ask for a new code in ${wait}s.` : <button type="button" className="link" onClick={() => { setWait(45); onResend(); }}>Send a new code</button>}</span>
      )}
    </div>
  );
}

// An email field with a "Send code" button; after sending, the code box appears below it.
// Calls send(email) -> { sentTo, devCode } and reports the code with onCode.
export function EmailWithCode({ idPrefix, email, setEmail, code, setCode, send, emailError, codeError, label = 'Email', hint }) {
  const [sent, setSent] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  async function go() {
    setErr(''); setBusy(true);
    try { setSent(await send(email.trim())); } catch (ex) { setErr((ex.fields && ex.fields.email) || ex.message); } finally { setBusy(false); }
  }
  return (
    <>
      <div className="field">
        <label htmlFor={`${idPrefix}-email`}>{label}</label>
        <div className="input-row">
          <input id={`${idPrefix}-email`} type="email" value={email} autoComplete="email" autoCapitalize="none"
            onChange={(e) => { setEmail(e.target.value); if (sent) { setSent(null); setCode(''); } }} placeholder="name@gmail.com" />
          <button type="button" className="btn ghost" onClick={go} disabled={busy || email.trim().length < 5}>{busy ? 'Sending…' : sent ? 'Sent' : 'Send code'}</button>
        </div>
        {hint && !sent && <span className="hint">{hint}</span>}
        {(err || emailError) && <span className="err">{err || emailError}</span>}
      </div>
      {sent && <CodeBox id={`${idPrefix}-emailCode`} value={code} onChange={setCode} error={codeError} sentTo={sent.sentTo} devCode={sent.devCode} onResend={go} autoFocus />}
    </>
  );
}
