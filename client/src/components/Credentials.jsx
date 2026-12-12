import { useState } from 'react';
import Icon from './Icon';

// "Account ready": how the new person signs in. There is no password to hand over:
// they choose their own with a code sent to their email.
export default function Credentials({ name, email, sid, institution, note, company }) {
  const [copied, setCopied] = useState('');
  const login = `${window.location.origin}${company ? '/company/login' : '/login'}`;
  const who = sid || email;
  const text = `Hello ${name},\n${institution ? `Your ${institution} account on Campusly is ready.\n` : 'Your Campusly account is ready.\n'}`
    + `1. Open ${login}\n2. Enter ${sid ? `your ID ${sid} or your email ${email}` : `your email ${email}`}\n`
    + '3. Choose "First time or forgot password?"\n4. We email you a 6-digit code. Enter it and choose your own password.';
  async function copy() {
    try { await navigator.clipboard.writeText(text); setCopied('msg'); setTimeout(() => setCopied(''), 1800); } catch { setCopied('select'); }
  }
  return (
    <div>
      <div className="cred">
        {institution && <div><span>Institution</span><b>{institution}</b></div>}
        <div><span>Name</span><b>{name}</b></div>
        {sid && <div><span>ID</span><b>{sid}</b></div>}
        {email && <div><span>Email</span><b>{email}</b></div>}
      </div>
      <p className="hint mt-s">{note || `No password is made. ${name.split(' ')[0]} signs in with ${who || 'their ID'}, chooses "First time or forgot password?", and sets their own password with a code we email them. We also sent them a welcome email.`}</p>
      <div className="inline">
        <button type="button" className="btn soft sm" onClick={copy}><Icon name="copy" size={15} />{copied === 'msg' ? 'Copied' : 'Copy instructions to send'}</button>
      </div>
      {copied === 'select' && <pre className="copy-fallback">{text}</pre>}
    </div>
  );
}
