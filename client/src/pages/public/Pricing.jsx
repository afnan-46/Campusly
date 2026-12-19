import { useState } from 'react';
import { Link } from 'react-router-dom';
import Icon from '../../components/Icon';
import { api } from '../../lib/api';
import { useApi } from '../../lib/useApi';
import { Async } from '../../components/ui';
import { taka } from '../../lib/format';

const rows = (p) => [
  [p.limits.students ? `Up to ${p.limits.students.toLocaleString('en-IN')} students` : 'Unlimited students', true],
  [p.limits.staff ? `Up to ${p.limits.staff} teachers and staff` : 'Unlimited teachers and staff', true],
  [p.portal === 'university' ? 'Course registration, Schedule Builder, Degree Audit and CourseHub' : 'ClassHub, attendance, homework and parent access', true],
  ['Appointments, messages and campus reports', true],
  ['Import students from Excel', !!p.features.import],
  [`${p.features.insights} insights`, true],
  ['Campus server option (works without internet)', !!p.features.campusServer],
  [`${p.features.support} support`, true],
];

export default function Pricing() {
  const state = useApi('/public/plans');
  const [cycle, setCycle] = useState('monthly');
  const [portal, setPortal] = useState('k12');
  return (
    <div className="wrap">
      <div className="page-narrow" style={{ textAlign: 'center', maxWidth: 760 }}>
        <h1>Simple plans for every institution</h1>
        <p className="lead" style={{ margin: '10px auto 0' }}>Students and teachers always use Campusly for free. Pay only for your institution, and save when you pay ahead.</p>
      </div>
      <Async state={state}>
        {(d) => {
          const c = d.cycles.find((x) => x.key === cycle);
          return (
            <>
              <div style={{ textAlign: 'center' }}>
                <div className="cycle" role="group" aria-label="Type of institution" style={{ marginBottom: 10 }}>
                  <button aria-pressed={portal === 'k12'} onClick={() => setPortal('k12')}>Schools and colleges</button>
                  <button aria-pressed={portal === 'university'} onClick={() => setPortal('university')}>Universities</button>
                </div>
                <br />
                <div className="cycle" role="group" aria-label="Billing period">
                  {d.cycles.map((x) => (
                    <button key={x.key} aria-pressed={cycle === x.key} onClick={() => setCycle(x.key)}>
                      {x.name}{x.months === 12 ? <span className="save">2 months free</span> : x.discount ? <span className="save">Save {Math.round(x.discount * 100)}%</span> : null}
                    </button>
                  ))}
                </div>
              </div>
              <div className="plans">
                {d.plans.filter((p) => p.portal === portal).map((p) => {
                  const total = p.prices[cycle];
                  const perMonth = total ? Math.round(total / c.months / 10) * 10 : null;
                  return (
                    <div key={p.key} className={`plan${p.popular ? ' pop' : ''}`}>
                      {p.popular && <span className="badge">Most chosen</span>}
                      <h3>{p.name}</h3>
                      <p className="for">{p.bestFor}{p.features.campusServer ? '. Campus-server option available' : ''}</p>
                      {p.custom ? (
                        <><div className="price"><b>Custom</b><span>price</span></div><p className="bill">We agree the price with you and send an invoice</p></>
                      ) : (
                        <><div className="price"><b>{taka(perMonth)}</b><span>per month</span></div>
                          <p className="bill">{c.months === 1 ? 'Billed every month' : `${taka(total)} billed every ${c.months === 6 ? '6 months' : 'year'}`}</p></>
                      )}
                      <ul>
                        {rows(p).map(([t, yes]) => (
                          <li key={t} className={yes ? '' : 'no'}><Icon name={yes ? 'check' : 'x'} size={16} />{t}</li>
                        ))}
                      </ul>
                      <Link className={`btn${p.popular ? '' : ' ghost'}`} to={`/apply?plan=${p.key}&cycle=${cycle}`}>{p.custom ? 'Contact us' : `Choose ${p.name}`}</Link>
                    </div>
                  );
                })}
              </div>
              <div className="note-card"><Icon name="info" size={18} /><span><b>Want to try it first?</b> Ask us for a pilot. We can give your institution a free trial or a discount for the first months before you decide.</span></div>
              <h2 style={{ marginTop: 38 }}>Common questions</h2>
              <div className="faq">
                <details><summary>Do students, teachers or parents pay anything?</summary><p>No. Students, teachers and parents use Campusly for free. Only the institution pays for its plan.</p></details>
                <details><summary>How do we pay?</summary><p>Send the amount by bKash or Nagad, then enter the transaction ID from the SMS when you apply or renew. We check it and activate your plan.</p></details>
                <details><summary>What happens if our plan ends?</summary><p>Your data stays safe. Students and teachers see that access is paused, and your admin can renew from the Billing page.</p></details>
                <details><summary>Can we change plans later?</summary><p>Yes. Upgrade or renew any time from Billing. Paying for 6 months saves 5%, and paying for a full year gives you 2 months free.</p></details>
              </div>
            </>
          );
        }}
      </Async>
    </div>
  );
}
