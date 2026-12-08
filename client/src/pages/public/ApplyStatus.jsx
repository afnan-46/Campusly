import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../../lib/api';
import { fmtDay } from '../../lib/format';

const WORDS = {
  new: ['warn', 'Received', 'We have your application and will start reviewing it soon.'],
  reviewing: ['warn', 'Being reviewed', 'Our team is checking your application and payment.'],
  approved: ['ok', 'Approved', 'Your institution is ready.'],
  rejected: ['bad', 'Not approved', 'We could not approve this application.'],
};

export default function ApplyStatus() {
  const [sp] = useSearchParams();
  const [code, setCode] = useState(sp.get('code') || '');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [res, setRes] = useState(null);
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [setErrMsg, setSetErr] = useState('');
  const [done, setDone] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e) {
    e.preventDefault();
    setBusy(true); setErr(''); setRes(null); setDone('');
    const q = `email=${encodeURIComponent(email.trim())}${phone.trim() ? `&phone=${encodeURIComponent(phone.trim())}` : ''}`;
    try { setRes(await api(`/public/apply/${encodeURIComponent(code.trim())}?${q}`)); } catch (ex) { setErr(ex.message); } finally { setBusy(false); }
  }
  async function setPassword(e) {
    e.preventDefault();
    setSetErr('');
    if (pw.length < 8) { setSetErr('Use at least 8 characters.'); return; }
    if (pw !== pw2) { setSetErr('The passwords do not match.'); return; }
    setBusy(true);
    try {
      const d = await api(`/public/apply/${encodeURIComponent(code.trim())}/password`, { method: 'POST', body: { email: email.trim(), phone: phone.trim(), password: pw } });
      setDone(d.message); setPw(''); setPw2('');
    } catch (ex) { setSetErr(ex.message); } finally { setBusy(false); }
  }
  const w = res && WORDS[res.status];
  return (
    <div className="wrap"><div className="page-narrow" style={{ maxWidth: 520 }}>
      <h1>Check your application</h1>
      <p className="lead mt-xs">Enter the application number you received and the email you applied with.</p>
      <form className="fsec" onSubmit={submit} noValidate>
        <div className="field" style={{ marginTop: 0 }}><label htmlFor="as-code">Application number</label><input id="as-code" type="text" value={code} onChange={(e) => setCode(e.target.value)} placeholder="APP-1003" /></div>
        <div className="field"><label htmlFor="as-mail">Email</label><input id="as-mail" type="text" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@school.edu.bd" autoComplete="email" /></div>
        <div className="field"><label htmlFor="as-phone">Mobile number you applied with</label><input id="as-phone" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="01712345678" autoComplete="tel" /><span className="hint">Needed to set your admin password after approval.</span></div>
        {err && <div className="alert" role="alert"><span>{err}</span></div>}
        <button className="btn mt" type="submit" disabled={busy}>{busy ? 'Checking…' : 'Check status'}</button>
      </form>
      {res && (
        <div className="fsec" role="status">
          <span className={`dotline ${w[0]}`}>{w[1]}</span>
          <h2 style={{ marginTop: 8 }}>{res.institution}</h2>
          <p className="muted mt-xs">{w[2]}</p>
          {res.rejectReason && <p className="mt-s"><b>Reason:</b> {res.rejectReason}</p>}
          <p className="hint mt-s">Applied on {fmtDay(res.createdAt)}{res.decidedAt ? `. Decided on ${fmtDay(res.decidedAt)}` : ''}.</p>
          {res.status === 'approved' && res.canSetPassword && !done && (
            <form className="mt" onSubmit={setPassword} noValidate>
              <h3>Set your admin password</h3>
              <p className="hint">Your admin account is <b>{res.adminEmail}</b>. Choose your password now. You can do this once.</p>
              <div className="field"><label htmlFor="as-pw">New password</label><input id="as-pw" type="password" value={pw} onChange={(e) => setPw(e.target.value)} placeholder="At least 8 characters" autoComplete="new-password" /></div>
              <div className="field"><label htmlFor="as-pw2">Confirm password</label><input id="as-pw2" type="password" value={pw2} onChange={(e) => setPw2(e.target.value)} autoComplete="new-password" /></div>
              {setErrMsg && <div className="alert" role="alert"><span>{setErrMsg}</span></div>}
              <button className="btn mt" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Set password'}</button>
            </form>
          )}
          {res.status === 'approved' && res.setupNeedsPhone && <p className="hint mt-s">To set your admin password, enter the mobile number you applied with and check again.</p>}
          {done && <div className="alert mt" role="status"><span>{done}</span></div>}
          {res.status === 'approved' && (done || !res.canSetPassword) && <Link className="btn mt" to="/login">Go to sign in</Link>}
          {res.status === 'rejected' && <Link className="btn ghost mt" to="/apply">Apply again</Link>}
        </div>
      )}
    </div></div>
  );
}
