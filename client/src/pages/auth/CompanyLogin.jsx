import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import SignLayout from './SignLayout';
import Icon from '../../components/Icon';
import { api, deviceKey } from '../../lib/api';
import { useApp } from '../../context/AppContext';
import GoogleButton from '../../components/GoogleButton';
import { CodeStep, ResetStep } from './steps';

// Separate sign-in for the Campusly company: the owner and office staff.
// A new device always needs a code from the work email.
export default function CompanyLogin() {
  const { login } = useApp();
  const loc = useLocation();
  const [email, setEmail] = useState(loc.state?.email || '');
  const [pw, setPw] = useState('');
  const [step, setStep] = useState('pw'); // pw | code | reset
  const [ch, setCh] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [demo, setDemo] = useState(null);
  useEffect(() => { api('/auth/demo-accounts?role=company').then(setDemo).catch(() => {}); }, []);
  function handle(d) {
    if (d.token) { login(d.token, d.user); return; }
    setCh(d); setStep('code'); setBusy(false);
  }
  async function submit(e) {
    e.preventDefault();
    setBusy(true); setErr('');
    try { handle(await api('/auth/company-login', { method: 'POST', body: { email, password: pw, deviceKey: deviceKey() } })); } catch (ex) { setErr(ex.message); setBusy(false); }
  }
  async function google(credential) {
    setErr('');
    try { handle(await api('/auth/google', { method: 'POST', body: { credential, deviceKey: deviceKey() } })); } catch (ex) { setErr(ex.message); }
  }
  if (step === 'code' && ch) return <SignLayout><CodeStep ch={ch} setCh={setCh} onDone={handle} onBack={() => setStep('pw')} /></SignLayout>;
  if (step === 'reset') return <SignLayout><ResetStep identifier={email.trim()} onDone={handle} onBack={() => setStep('pw')} /></SignLayout>;
  return (
    <SignLayout>
      <span className="company-tag">Campusly staff</span>
      <h1 style={{ marginTop: 12 }}>Company sign in</h1>
      <p className="sub">For the Campusly owner and office team. Institutions sign in <Link className="link" to="/login">here</Link> instead.</p>
      <form onSubmit={submit} noValidate>
        <div className="field"><label htmlFor="c-mail">Work email</label><input id="c-mail" type="text" autoFocus value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" autoCapitalize="none" /></div>
        <div className="field"><div className="label-row"><label htmlFor="c-pw">Password</label>
          <button type="button" className="link small" onClick={() => { if (email.trim().length < 5) { setErr('Enter your work email first.'); return; } setErr(''); setStep('reset'); }}>First time or forgot password?</button></div>
          <input id="c-pw" type="password" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="current-password" /></div>
        {err && <div className="alert" role="alert"><Icon name="info" size={18} /><span>{err}</span></div>}
        <button className="btn lg mt" type="submit" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
        <GoogleButton onCredential={google} />
      </form>
      {demo && demo.enabled && demo.accounts.length > 0 && (
        <details className="demo-box"><summary>Try a demo account</summary>
          <div className="demo-group">
            {demo.accounts.map((a) => (
              <button type="button" className="demo-line" key={a.id} onClick={() => { setEmail(a.identifier); setPw(a.password); }}><b>{a.name}</b><span>{a.sub}</span></button>
            ))}
          </div>
        </details>
      )}
    </SignLayout>
  );
}
