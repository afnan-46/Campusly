import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import Icon from '../../components/Icon';
import { api } from '../../lib/api';
import { useApi } from '../../lib/useApi';
import { Async } from '../../components/ui';
import { taka } from '../../lib/format';
import { TYPES } from '../../lib/terms';
import { EmailWithCode } from '../../components/CodeField';

const COUNTRIES = [
  ['bd', 'Bangladesh'], ['in', 'India'], ['pk', 'Pakistan'], ['np', 'Nepal'], ['lk', 'Sri Lanka'], ['my', 'Malaysia'],
  ['ae', 'United Arab Emirates'], ['sa', 'Saudi Arabia'], ['gb', 'United Kingdom'], ['us', 'United States'], ['ca', 'Canada'], ['au', 'Australia'],
];

// Suggests real schools, colleges and universities in the chosen country while the name is typed.
function useSuggestions(q, country) {
  const [list, setList] = useState([]);
  const last = useRef('');
  useEffect(() => {
    const text = q.trim();
    if (text.length < 3) { setList([]); return undefined; }
    const t = setTimeout(() => {
      last.current = text;
      api(`/public/places?q=${encodeURIComponent(text)}&country=${country}`).then((d) => { if (last.current === text) setList(d.places); }).catch(() => setList([]));
    }, 450);
    return () => clearTimeout(t);
  }, [q, country]);
  return [list, setList];
}

function Form({ plans }) {
  const [sp] = useSearchParams();
  const [f, setF] = useState({
    type: '', country: 'bd', name: '', shortName: '', city: '', address: '', contactName: '', designation: '', email: '', phone: '', students: '',
    plan: sp.get('plan') || '', cycle: sp.get('cycle') || 'monthly', method: 'bkash', trxId: '', payerNumber: '', message: '',
    listed: false, notListed: false, website: '', proof: '', proofName: '',
  });
  const [errs, setErrs] = useState({});
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(null);
  const [emailCode, setEmailCode] = useState('');
  const [nameFocus, setNameFocus] = useState(false);
  const [places, setPlaces] = useSuggestions(f.listed ? '' : f.name, f.country);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  // Typing a new name means it is no longer the institution picked from the list.
  const setName = (e) => setF({ ...f, name: e.target.value, listed: false });
  const pickPlace = (p) => {
    const type = f.type || (p.kind === 'university' ? 'university' : p.kind === 'college' ? 'college' : p.kind ? 'school' : '');
    setF({ ...f, type, name: p.name, city: p.city || f.city, address: p.address, listed: true, notListed: false });
    setPlaces([]);
  };
  const portal = f.type === 'university' ? 'university' : 'k12';
  const myPlans = plans.plans.filter((p) => p.portal === portal);
  const plan = myPlans.find((p) => p.key === f.plan) || null;
  const price = plan && plan.prices[f.cycle];
  const custom = !!(plan && plan.custom);
  function pickProof(e) {
    const file = e.target.files[0];
    if (!file) return;
    if (file.size > 1.5 * 1024 * 1024) { setErrs({ ...errs, proof: 'The file is too big. Use a file under 1.5 MB.' }); return; }
    const r = new FileReader();
    r.onload = () => setF((x) => ({ ...x, proof: r.result, proofName: file.name }));
    r.readAsDataURL(file);
  }
  const er = (k) => errs[k] && <span className="err">{errs[k]}</span>;

  async function submit(e) {
    e.preventDefault();
    setBusy(true); setErr(''); setErrs({});
    try {
      const body = { ...f, students: Number(f.students), emailCode };
      delete body.notListed;
      if (f.listed) { delete body.proof; delete body.website; }
      if (custom) { delete body.trxId; delete body.payerNumber; delete body.method; }
      setDone(await api('/public/apply', { method: 'POST', body }));
      window.scrollTo(0, 0);
    } catch (ex) {
      setErrs(ex.fields || {});
      setErr(ex.message);
      const first = Object.keys(ex.fields || {})[0];
      if (first) document.getElementById(`ap-${first}`)?.focus();
    } finally { setBusy(false); }
  }

  if (done) {
    return (
      <div className="fsec done" role="status">
        <span className="tick"><Icon name="check" size={30} /></span>
        <h2>Application sent</h2>
        <p className="muted">Keep this number. We will contact you on <b>{f.email}</b> or <b>{f.phone}</b>.</p>
        <p className="bigcode">{done.code}</p>
        <p className="hint">Usually reviewed within one working day.</p>
        <div className="hero-actions-pub" style={{ justifyContent: 'center' }}>
          <Link className="btn" to={`/apply/status?code=${done.code}`}>Check status</Link>
          <Link className="btn ghost" to="/">Back to home</Link>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={submit} noValidate>
      <section className="fsec">
        <h2><span className="n">1</span>Your institution</h2>
        <div className="typepick" role="group" aria-label="Type of institution">
          {TYPES.map((t) => (
            <button type="button" key={t.key} aria-pressed={f.type === t.key} onClick={() => setF({ ...f, type: t.key, plan: (t.key === 'university') === (portal === 'university') ? f.plan : '' })}>
              <Icon name={t.icon} size={22} /><b>{t.label}</b><small>{t.blurb}</small>
            </button>
          ))}
        </div>
        {er('type')}
        <div className="field"><label htmlFor="ap-country">Country</label>
          <select id="ap-country" value={f.country} onChange={(e) => setF({ ...f, country: e.target.value, listed: false })}>
            {COUNTRIES.map(([k, n]) => <option key={k} value={k}>{n}</option>)}
          </select>{er('country')}
        </div>
        <div className="field suggest">
          <label htmlFor="ap-name">Full name of the institution</label>
          <input id="ap-name" type="text" value={f.name} onChange={setName} placeholder="e.g. BRAC University" autoComplete="off"
            onFocus={() => setNameFocus(true)} onBlur={() => setTimeout(() => setNameFocus(false), 150)} aria-autocomplete="list" aria-controls="ap-places" />
          {nameFocus && places.length > 0 && (
            <ul className="suggest-list" id="ap-places" role="listbox">
              {places.map((p) => (
                <li key={`${p.name}-${p.address}`}><button type="button" role="option" aria-selected="false" onMouseDown={(e) => e.preventDefault()} onClick={() => pickPlace(p)}>
                  <b>{p.name}</b><small>{p.address}</small></button></li>
              ))}
            </ul>
          )}
          {f.listed
            ? <span className="hint" style={{ color: 'var(--ok)' }}><Icon name="check" size={14} /> Found in the list of institutions.</span>
            : <span className="hint">Start typing and pick your institution from the list. Only schools, colleges and universities are shown.</span>}
          {er('name')}
        </div>
        {!f.listed && (
          <label className="check-line" style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 6 }}>
            <input type="checkbox" checked={f.notListed} onChange={(e) => setF({ ...f, notListed: e.target.checked })} />
            My institution is not in the list
          </label>
        )}
        {!f.listed && f.notListed && (
          <div className="paybox" style={{ marginTop: 10 }}>
            <b>Show us it is a real institution.</b> We check this by hand before your account opens.
            <div className="field mt-s"><label htmlFor="ap-website">Official website</label><input id="ap-website" type="text" value={f.website} onChange={set('website')} placeholder="e.g. www.yourschool.edu.bd" />{er('website')}</div>
            <div className="field"><label htmlFor="ap-proof">Proof document <span className="muted">(registration certificate, licence or official letter; PDF or photo, under 1.5 MB)</span></label>
              <input id="ap-proof" type="file" accept="application/pdf,image/jpeg,image/png,image/webp" onChange={pickProof} />
              {f.proofName && <span className="hint">Attached: {f.proofName}</span>}{er('proof')}</div>
          </div>
        )}
        {!f.listed && !f.notListed && (er('website') || er('proof'))}
        <div className="two">
          <div className="field"><label htmlFor="ap-city">City or district</label><input id="ap-city" type="text" value={f.city} onChange={set('city')} placeholder="e.g. Dhaka" />{er('city')}</div>
          <div className="field"><label htmlFor="ap-students">About how many students?</label><input id="ap-students" type="number" min="1" inputMode="numeric" value={f.students} onChange={set('students')} placeholder="e.g. 800" />{er('students')}</div>
        </div>
        <div className="field"><label htmlFor="ap-address">Address <span className="muted">(area and city)</span></label><input id="ap-address" type="text" value={f.address} onChange={set('address')} placeholder="e.g. Merul Badda, Dhaka" /></div>
      </section>

      <section className="fsec">
        <h2><span className="n">2</span>Who will manage Campusly?</h2>
        <p className="hint mt-xs">This person becomes your first admin. They sign in with this email, so we check it with a code.</p>
        <div className="two">
          <div className="field"><label htmlFor="ap-contactName">Full name</label><input id="ap-contactName" type="text" value={f.contactName} onChange={set('contactName')} autoComplete="name" />{er('contactName')}</div>
          <div className="field"><label htmlFor="ap-designation">Position</label><input id="ap-designation" type="text" value={f.designation} onChange={set('designation')} placeholder="e.g. Principal" /></div>
        </div>
        <EmailWithCode idPrefix="ap" email={f.email} setEmail={(v) => setF((x) => ({ ...x, email: v }))} code={emailCode} setCode={setEmailCode}
          emailError={errs.email} codeError={errs.emailCode} send={(email) => api('/public/apply/email-code', { method: 'POST', body: { email } })} />
        <div className="field"><label htmlFor="ap-phone">Mobile number</label><input id="ap-phone" type="text" inputMode="tel" value={f.phone} onChange={set('phone')} placeholder={f.country === 'bd' ? '01712345678' : '+14155550123'} autoComplete="tel" />{er('phone')}</div>
      </section>

      <section className="fsec">
        <h2><span className="n">3</span>Plan and payment</h2>
        {!f.type && <p className="hint">Choose the type of institution first to see its plans.</p>}
        <div className="opt-list" role="group" aria-label="Plan">
          {f.type && myPlans.map((p) => (
            <button type="button" key={p.key} className="opt" aria-pressed={f.plan === p.key} onClick={() => setF({ ...f, plan: p.key })}>
              <span><b>{p.name}</b><small>{/\d/.test(p.bestFor) ? p.bestFor : `${p.bestFor}. ${p.limits.students ? `Up to ${p.limits.students.toLocaleString('en-IN')} students` : 'Unlimited students'}`}</small></span>
              <span className="pr">{p.custom ? 'Custom' : taka(p.prices[f.cycle])}</span>
            </button>
          ))}
        </div>
        {er('plan')}
        <div className="field"><span className="label">Billing period</span>
          <div className="seg" role="group" aria-label="Billing period">
            {plans.cycles.map((c) => <button type="button" key={c.key} aria-pressed={f.cycle === c.key} onClick={() => setF({ ...f, cycle: c.key })}>{c.name}{c.months === 12 ? ' (2 months free)' : c.discount ? ` (save ${Math.round(c.discount * 100)}%)` : ''}</button>)}
          </div>
        </div>
        {!plan ? null : custom ? (
          <div className="paybox"><b>No payment now.</b> We will contact you to agree a price for {plan.name} and send an invoice.</div>
        ) : (
          <div className="paybox">
            <span className="muted">Amount to send</span>
            <div className="amount">{taka(price)}</div>
            <div className="seg" role="group" aria-label="Payment method" style={{ marginTop: 12 }}>
              <button type="button" aria-pressed={f.method === 'bkash'} onClick={() => setF({ ...f, method: 'bkash' })}>bKash</button>
              <button type="button" aria-pressed={f.method === 'nagad'} onClick={() => setF({ ...f, method: 'nagad' })}>Nagad</button>
            </div>
            {er('method')}
            <ol>
              <li>Open {f.method === 'bkash' ? 'bKash' : 'Nagad'} and choose Send Money (or Payment).</li>
              <li>Send {taka(price)} to <span className="paynum">{plans.payTo[f.method]}</span></li>
              <li>Copy the transaction ID from the SMS and enter it below.</li>
            </ol>
            <div className="two">
              <div className="field"><label htmlFor="ap-trxId">Transaction ID</label><input id="ap-trxId" type="text" value={f.trxId} onChange={set('trxId')} placeholder="e.g. BK7H2M9XQ1" autoCapitalize="characters" />{er('trxId')}</div>
              <div className="field"><label htmlFor="ap-payerNumber">Number you paid from</label><input id="ap-payerNumber" type="text" inputMode="tel" value={f.payerNumber} onChange={set('payerNumber')} placeholder="01712345678" />{er('payerNumber')}</div>
            </div>
          </div>
        )}
        <div className="field"><label htmlFor="ap-message">Anything we should know? <span className="muted">(optional)</span></label><textarea id="ap-message" value={f.message} onChange={set('message')} /></div>
      </section>

      {err && <div className="alert" role="alert"><Icon name="info" size={18} /><span>{err}</span></div>}
      <button className="btn lg mt" type="submit" disabled={busy}>{busy ? 'Sending…' : !plan || custom ? 'Send application' : `Send application and ${taka(price)} payment details`}</button>
      <p className="hint center mt-s">Students, teachers and parents never pay. By applying you agree that we may contact you about your application.</p>
    </form>
  );
}

export default function Apply() {
  const state = useApi('/public/plans');
  return (
    <div className="wrap"><div className="page-narrow">
      <h1>Apply for Campusly</h1>
      <p className="lead mt-xs">Three short steps. We review your application and set up your institution, usually within one working day.</p>
      <Async state={state}>{(d) => <Form plans={d} />}</Async>
    </div></div>
  );
}
