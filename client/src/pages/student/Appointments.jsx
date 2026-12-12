import { useNavigate, useSearchParams } from 'react-router-dom';
import Icon from '../../components/Icon';
import ApptRow from '../../components/ApptRow';
import { Async, Empty } from '../../components/ui';
import { useApi } from '../../lib/useApi';
import { byDT, fmtDate, fmtTime, isUpcoming } from '../../lib/format';
import { api } from '../../lib/api';
import { useApp } from '../../context/AppContext';

export default function Appointments() {
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') === 'past' ? 'past' : 'up';
  const nav = useNavigate();
  const { terms: t, user, toast } = useApp();
  const wl = !!(user.institution && user.institution.features && user.institution.features.waitlist);
  const state = useApi({ a: '/appointments', w: wl ? '/appointments/waitlist' : null });
  async function leave(w) {
    try { await api(`/appointments/waitlist/${w.id}`, { method: 'DELETE' }); toast('You left the waitlist.'); state.reload(); } catch (e) { toast(e.message); }
  }

  return (
    <Async state={state}>
      {(all) => {
        const d = all.a;
        const waiting = (all.w && all.w.waiting) || [];
        const mine = d.appointments;
        const up = mine.filter(isUpcoming).sort(byDT);
        const past = mine.filter((a) => !isUpcoming(a)).sort(byDT).reverse();
        const list = tab === 'up' ? up : past;
        return (
          <>
            <div className="filters">
              <div className="chips" role="group" aria-label="Show">
                <button className="chip" aria-pressed={tab === 'up'} onClick={() => setParams({}, { replace: true })}>Upcoming ({up.length})</button>
                <button className="chip" aria-pressed={tab === 'past'} onClick={() => setParams({ tab: 'past' }, { replace: true })}>Past and cancelled ({past.length})</button>
              </div>
              <button className="btn sm" onClick={() => nav('/advisor')}><Icon name="cal" size={16} />New appointment</button>
            </div>
            {tab === 'up' && waiting.length > 0 && (
              <div className="sec">
                <h3>Waiting for a free slot</h3>
                <ul className="wait-list mt-s">
                  {waiting.map((w) => (
                    <li key={w.id}><span><b>{fmtDate(w.date)}, {fmtTime(w.time)}</b><small>{w.facultyName}{w.course ? `, ${w.course}` : ''}. If it opens up, we book it for you.</small></span>
                      <button className="btn sm ghost" onClick={() => leave(w)}>Leave</button></li>
                  ))}
                </ul>
              </div>
            )}
            <div className="sec">
              {list.length
                ? <div className="card"><div className="card-body">{list.map((a) => <ApptRow key={a.id} a={a} who="student" onChanged={state.reload} />)}</div></div>
                : <Empty text={tab === 'up' ? 'No upcoming appointments.' : 'No past appointments yet.'} label={tab === 'up' ? `Book my ${t.advisor.toLowerCase()}` : null} to="/advisor" />}
            </div>
          </>
        );
      }}
    </Async>
  );
}
