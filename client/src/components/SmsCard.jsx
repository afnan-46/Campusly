import { useState } from 'react';
import Icon from './Icon';
import { FieldErr, FormAlert, useSave } from './Modal';
import { api } from '../lib/api';
import { localPhone } from '../lib/format';
import { useApp } from '../context/AppContext';

// Your own mobile number and SMS switch.
export default function SmsCard() {
  const { user, setUser } = useApp();
  const [phone, setPhone] = useState(localPhone(user.phone));
  const [on, setOn] = useState(user.phone ? !!user.smsAlerts : true);
  const [run, busy, errs, msg] = useSave();
  async function submit(e) {
    e.preventDefault();
    const body = phone.trim() ? { phone, smsAlerts: on } : { phone: '' };
    const d = await run(() => api('/auth/me', { method: 'PATCH', body }), 'SMS settings saved.');
    if (d) { setUser(d.user); setPhone(localPhone(d.user.phone)); }
  }
  return (
    <form className="card card-pad" onSubmit={submit} noValidate>
      <h2><Icon name="bell" size={18} /> My SMS alerts</h2>
      <p className="hint mt-xs">We text you only about important things, such as a confirmed meeting or an update to your report. Your institution must also have SMS alerts switched on.</p>
      <div className="field mt"><label htmlFor="sms-phone">Mobile number</label>
        <input id="sms-phone" type="text" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="01712345678" autoComplete="tel" /><FieldErr errs={errs} k="phone" /></div>
      <div className="field"><label className="check"><input type="checkbox" checked={on} disabled={!phone.trim()} onChange={(e) => setOn(e.target.checked)} />
        <span>Send me SMS alerts</span></label></div>
      <FormAlert msg={Object.keys(errs).length ? '' : msg} />
      <button className="btn mt" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save SMS settings'}</button>
    </form>
  );
}
