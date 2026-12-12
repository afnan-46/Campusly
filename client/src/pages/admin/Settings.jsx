import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Icon from '../../components/Icon';
import SmsCard from '../../components/SmsCard';
import { ChangePassword, Devices, FormAlert, ListEditor, useSave } from '../../components/Modal';
import { Async } from '../../components/ui';
import { api } from '../../lib/api';
import { useApi } from '../../lib/useApi';
import { useApp } from '../../context/AppContext';
import { typeLabel } from '../../lib/terms';
import EmailCard from '../../components/EmailCard';

// Plain on/off switch.
export function Toggle({ on, onChange, label, disabled }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} className={`toggle${on ? ' on' : ''}`} disabled={disabled} onClick={() => onChange(!on)}>
      <span className="knob" />
    </button>
  );
}

const FEATURES = (t) => [
  ['results', 'Results', t.inst === 'university' ? 'Semester grades, CGPA and degree progress for students.' : 'Exam marks and GPA, published class by class.'],
  ['notices', 'Notice board', 'Short notices from the admin, teachers and offices.'],
  ['waitlist', 'Waitlist for full meetings', 'Students can wait for a full time slot and get it if someone cancels.'],
];

export default function Settings() {
  const { terms: t, refreshMeta, setUser } = useApp();
  const state = useApi('/admin/settings');
  const [s, setS] = useState(null);
  const [run, busy, , msg] = useSave();
  useEffect(() => { if (state.data) setS(state.data.settings); }, [state.data]);

  async function save(part, ok) {
    const d = await run(() => api('/admin/settings', { method: 'PATCH', body: part }), ok);
    if (d) { setS(d.settings); refreshMeta(); api('/auth/me').then((m) => setUser(m.user)).catch(() => {}); }
  }

  return (
    <Async state={state}>
      {() => s && (
        <>
          <section className="card card-pad">
            <h2><Icon name={s.type} size={18} /> {s.name}</h2>
            <p className="hint mt-xs">{typeLabel(s.type)}, short name {s.shortName}. Only the Campusly owner can change the name.</p>
            <div className="add-office mt">
              <div className="input-wrap"><Icon name="pin" size={18} className="lead-ic" />
                <input type="text" value={s.city || ''} onChange={(e) => setS({ ...s, city: e.target.value })} placeholder="City" aria-label="City" /></div>
              <button className="btn ghost" disabled={busy} onClick={() => save({ city: s.city }, 'City saved.')}>Save city</button>
            </div>
          </section>
          <FormAlert msg={msg} />
          <section className="card card-pad sec">
            <h2><Icon name="grid" size={18} /> Sections</h2>
            <p className="hint mt-xs">Turn off what {s.shortName} does not use. Turning a section off only hides it; nothing is deleted.</p>
            <div className="switch-list mt-s">
              {FEATURES(t).map(([key, label, help]) => (
                <div className="switch-row" key={key}>
                  <span><b>{label}</b><small>{help}</small></span>
                  <Toggle on={!!s.features[key]} label={label} disabled={busy}
                    onChange={(on) => save({ features: { [key]: on } }, `${label} is ${on ? 'on' : 'off'}.`)} />
                </div>
              ))}
            </div>
          </section>
          <section className="card card-pad sec">
            <h2><Icon name="users" size={18} /> Who does what</h2>
            <p className="hint mt-xs">Give each job to one office. Its staff get the page for it. If you choose "Admins", you do it yourself.</p>
            <div className="switch-list mt-s">
              {s.duties.map((d) => (
                <div className="switch-row job" key={d.key}>
                  <span><b>{d.label}</b><small>{d.help}</small></span>
                  <select aria-label={`Office for ${d.label}`} value={d.office || ''} disabled={busy}
                    onChange={(e) => save({ duties: { [d.key]: e.target.value || null } }, `${d.label}: ${e.target.value || 'Admins'}.`)}>
                    <option value="">Admins</option>
                    {s.offices.map((o) => <option key={o} value={o}>{o}</option>)}
                  </select>
                </div>
              ))}
            </div>
          </section>
          <div className="grid2 sec">
            <section className="card card-pad">
              <h2>{t.groups}</h2>
              <p className="hint mt-xs">Students pick one of these when they sign up{t.inst === 'school' ? ', for example Class 8' : ''}.</p>
              <ListEditor items={s.groups} onChange={(groups) => setS({ ...s, groups })} placeholder={`Add a ${t.group.toLowerCase()}`} label={`New ${t.group.toLowerCase()}`} />
              <button className="btn mt" disabled={busy} onClick={() => save({ groups: s.groups }, `${t.groups} saved.`)}>Save {t.groups.toLowerCase()}</button>
            </section>
            <section className="card card-pad">
              <h2>Places</h2>
              <p className="hint mt-xs">Suggested when someone reports a problem. They can still type any place.</p>
              <ListEditor items={s.locations} onChange={(locations) => setS({ ...s, locations })} placeholder="Add a room or area" label="New place" />
              <button className="btn mt" disabled={busy} onClick={() => save({ locations: s.locations }, 'Places saved.')}>Save places</button>
            </section>
          </div>
          <section className="card card-pad sec">
            <h2><Icon name="send" size={18} /> SMS alerts for {s.shortName}</h2>
            <p className="hint mt-xs">When this is on, people who saved a mobile number also get a text about important events. <Link className="link" to="/sms-log">See the SMS log</Link></p>
            <p className="mt"><span className={`dotline ${s.sms.enabled ? 'ok' : 'grey'}`}>{s.sms.enabled ? 'On' : 'Off'}</span></p>
            <button className="btn ghost mt" disabled={busy} onClick={() => save({ sms: { enabled: !s.sms.enabled } }, s.sms.enabled ? 'SMS alerts are off.' : 'SMS alerts are on.')}>{s.sms.enabled ? 'Turn off' : 'Turn on'}</button>
          </section>
          <div className="sec"><SmsCard /></div>
          <div className="sec"><EmailCard /></div>
          <div className="sec"><ChangePassword /></div>
          <div className="sec"><Devices /></div>
        </>
      )}
    </Async>
  );
}

// Settings for students, teachers and office staff.
export const MySettings = () => (
  <>
    <EmailCard />
    <div className="sec"><SmsCard /></div>
    <div className="sec"><ChangePassword /></div>
    <div className="sec"><Devices /></div>
  </>
);

// The Campusly owner's own account page.
export function Account() {
  const { user } = useApp();
  return (
    <>
      <section className="card card-pad">
        <h2><Icon name="crown" size={18} /> {user.name}</h2>
        <p className="hint mt-xs">{user.email}. Sign-in email for the Campusly company portal.</p>
      </section>
      <div className="sec"><EmailCard /></div>
      <div className="sec"><ChangePassword /></div>
      <div className="sec"><Devices /></div>
    </>
  );
}
