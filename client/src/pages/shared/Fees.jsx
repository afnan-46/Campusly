import { useState } from 'react';
import Icon from '../../components/Icon';
import Modal, { FieldErr, FormAlert, useSave } from '../../components/Modal';
import { Async, Empty } from '../../components/ui';
import { api } from '../../lib/api';
import { useApi } from '../../lib/useApi';
import { fmtDay, fmtStamp, taka } from '../../lib/format';
import '../../registration.css';
import '../../hub.css';

const STATUS = { paid: ['done', 'Paid'], open: ['warn', 'Due'], overdue: ['bad', 'Overdue'] };
const METHODS = [['cash', 'Cash'], ['bank', 'Bank'], ['bkash', 'bKash'], ['nagad', 'Nagad'], ['card', 'Card'], ['other', 'Other']];

// Students and guardians: what is owed, what was paid, receipts. Payment goes to the institution.
export function FinancialAccount() {
  const st = useApi('/fees/me');
  const [pick, setPick] = useState(0);
  return (
    <Async state={st}>
      {(d) => {
        const a = d.accounts[Math.min(pick, d.accounts.length - 1)];
        if (!a) return <Empty text="No fees yet." />;
        return (
          <div className="ac">
            {d.accounts.length > 1 && <div className="seg" role="group" aria-label="Child">{d.accounts.map((x, i) => <button key={x.student.id} aria-pressed={i === pick} onClick={() => setPick(i)}>{x.student.name.split(' ')[0]}</button>)}</div>}
            <div className="card card-pad fee-head">
              <div><div className="muted small">{d.accounts.length > 1 ? `${a.student.name} · ` : ''}Balance</div><b className={`fee-bal ${a.overdue ? 'bad-text' : ''}`}>{taka(a.balance)}</b>
                {a.overdue > 0 && <div className="bad-text small">{taka(a.overdue)} is overdue</div>}</div>
              {a.balance > 0 && (d.payLink
                ? <a className="btn" href={d.payLink} target="_blank" rel="noreferrer noopener"><Icon name="wallet" size={16} /> Pay now</a>
                : null)}
            </div>
            {d.payNote && <p className="muted small">{d.payNote}{d.payLink ? ' The payment page belongs to your institution. Your balance updates when the accounts office records it.' : ''}</p>}
            <section className="card">
              <div className="card-pad"><h3 className="sec-title">Fees</h3></div>
              {a.items.length ? (
                <div className="tbl-wrap"><table className="tbl reg-tbl">
                  <thead><tr><th>Fee</th><th>Due date</th><th>Amount</th><th>Paid</th><th>Left</th><th /></tr></thead>
                  <tbody>{a.items.map((f) => (
                    <tr key={f.id}><td className="wrap"><b>{f.title}</b>{f.waived ? <><br /><small className="muted">Waived {taka(f.waived)}</small></> : null}</td><td>{fmtDay(f.dueDate)}</td><td>{taka(f.amount)}</td><td>{taka(f.paid)}</td><td><b>{taka(f.due)}</b></td>
                      <td><span className={`pill ${STATUS[f.status][0]}`}>{STATUS[f.status][1]}</span></td></tr>
                  ))}</tbody>
                </table></div>
              ) : <p className="card-pad muted">No fees.</p>}
            </section>
            <section className="card card-pad">
              <h3 className="sec-title">Receipts</h3>
              {a.receipts.length ? <ul className="sb-chosen">{a.receipts.map((r) => <li key={r.id}><span><b>{r.no}</b> · {r.fee}<br /><small className="muted">{fmtStamp(r.at)} · {r.method}{r.ref ? ` · ${r.ref}` : ''}</small></span><b>{taka(r.amount)}</b></li>)}</ul> : <p className="muted">No payments yet.</p>}
            </section>
          </div>
        );
      }}
    </Async>
  );
}

// The fees office.
export function FeesOffice() {
  const [q, setQ] = useState('');
  const [group, setGroup] = useState('');
  const st = useApi(`/fees/office?q=${encodeURIComponent(q)}&group=${encodeURIComponent(group)}`);
  const [charge, setCharge] = useState(false);
  const [open, setOpen] = useState(null);
  const [settings, setSettings] = useState(false);
  return (
    <Async state={st}>
      {(d) => (
        <>
          <div className="k-stats stats">
            <div className="stat card card-pad"><small className="muted">Billed</small><b>{taka(d.totals.billed)}</b></div>
            <div className="stat card card-pad"><small className="muted">Collected</small><b className="ok-text">{taka(d.totals.collected)}</b></div>
            <div className="stat card card-pad"><small className="muted">Outstanding</small><b className="warn-text">{taka(d.totals.outstanding)}</b></div>
          </div>
          <div className="toolbar row-between mt">
            <div className="fee-filters">
              <div className="input-wrap"><Icon name="search" size={18} className="lead-ic" /><input aria-label="Search students" placeholder="Name or ID" value={q} onChange={(e) => setQ(e.target.value)} /></div>
              <select aria-label="Class or department" value={group} onChange={(e) => setGroup(e.target.value)}><option value="">Everyone</option>{d.groups.map((g) => <option key={g}>{g}</option>)}</select>
            </div>
            <div className="row-end"><button className="btn ghost" onClick={() => setSettings(true)}><Icon name="settings" size={16} /> Payment link</button><button className="btn" onClick={() => setCharge(true)}><Icon name="plus" size={16} /> Add a fee</button></div>
          </div>
          {d.rows.length ? (
            <div className="tbl-wrap card mt-s"><table className="tbl reg-tbl">
              <thead><tr><th>Student</th><th>Class / dept</th><th>Balance</th><th>Overdue</th><th /></tr></thead>
              <tbody>{d.rows.map((r) => (
                <tr key={r.id}><td><b>{r.name}</b><br /><small className="muted">{r.sid}</small></td><td>{r.group}</td><td>{taka(r.balance)}</td><td className={r.overdue ? 'bad-text' : ''}>{r.overdue ? taka(r.overdue) : '—'}</td>
                  <td><button className="btn sm ghost" onClick={() => setOpen(r.id)}>Open</button></td></tr>
              ))}</tbody>
            </table></div>
          ) : <Empty text="No students found." />}
          {charge && <ChargeForm groups={d.groups} onClose={() => setCharge(false)} onDone={() => { setCharge(false); st.reload(); }} />}
          {open && <StudentFees id={open} onClose={() => { setOpen(null); st.reload(); }} />}
          {settings && <PaySettings s={d.settings} onClose={() => setSettings(false)} onDone={() => { setSettings(false); st.reload(); }} />}
        </>
      )}
    </Async>
  );
}

function ChargeForm({ groups, onClose, onDone }) {
  const [f, setF] = useState({ title: '', amount: '', dueDate: '', group: '*' });
  const [run, busy, errs, msg] = useSave();
  async function save() { if (await run(() => api('/fees/office/charge', { method: 'POST', body: f }), (d) => `Added to ${d.added} students. They were told.`)) onDone(); }
  return (
    <Modal title="Add a fee" sub="Every chosen student gets it on their account, and their guardians are told." onClose={onClose}
      footer={<><button className="btn ghost" onClick={onClose}>Cancel</button><button className="btn" disabled={busy} onClick={save}>Add fee</button></>}>
      <FormAlert msg={msg} />
      <div className="field"><label htmlFor="c-t">Fee name</label><input id="c-t" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="January monthly fee" /><FieldErr errs={errs} k="title" /></div>
      <div className="form-grid">
        <div className="field"><label htmlFor="c-a">Amount (৳)</label><input id="c-a" type="number" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} /><FieldErr errs={errs} k="amount" /></div>
        <div className="field"><label htmlFor="c-d">Due date</label><input id="c-d" type="date" value={f.dueDate} onChange={(e) => setF({ ...f, dueDate: e.target.value })} /><FieldErr errs={errs} k="dueDate" /></div>
      </div>
      <div className="field"><label htmlFor="c-g">Who pays</label><select id="c-g" value={f.group} onChange={(e) => setF({ ...f, group: e.target.value })}><option value="*">All students</option>{groups.map((g) => <option key={g}>{g}</option>)}</select><FieldErr errs={errs} k="group" /></div>
    </Modal>
  );
}

function StudentFees({ id, onClose }) {
  const st = useApi(`/fees/office/students/${id}`);
  const [pay, setPay] = useState(null);
  const [run, busy, errs, msg] = useSave();
  const [f, setF] = useState({ amount: '', method: 'cash', ref: '', reason: '' });
  async function go() {
    const path = pay.mode === 'pay' ? 'payment' : 'waive';
    if (await run(() => api(`/fees/office/fees/${pay.fee.id}/${path}`, { method: 'POST', body: f }), pay.mode === 'pay' ? 'Payment recorded. A receipt was sent.' : 'Waiver saved.')) { setPay(null); st.reload(); }
  }
  return (
    <Modal wide title="Student account" onClose={onClose}>
      <FormAlert msg={msg} />
      <Async state={st}>
        {(a) => (
          <>
            <p><b>{a.student.name}</b> <span className="muted">{a.student.sid} · {a.student.group}</span> · Balance <b>{taka(a.balance)}</b></p>
            <ul className="hub-subs">{a.items.map((x) => (
              <li key={x.id}>
                <div className="row-between"><span><b>{x.title}</b><br /><small className="muted">Due {fmtDay(x.dueDate)} · {taka(x.amount)} · paid {taka(x.paid)}{x.waived ? ` · waived ${taka(x.waived)}` : ''}</small></span><span className={`pill ${STATUS[x.status][0]}`}>{x.due ? `${taka(x.due)} left` : 'Paid'}</span></div>
                {x.due > 0 && (pay && pay.fee.id === x.id ? (
                  <div className="mt-s">
                    {pay.mode === 'pay' ? (
                      <div className="hub-mark" style={{ gridTemplateColumns: '110px 110px minmax(0,1fr) auto' }}>
                        <input aria-label="Amount" type="number" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} placeholder={String(x.due)} />
                        <select aria-label="Method" value={f.method} onChange={(e) => setF({ ...f, method: e.target.value })}>{METHODS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
                        <input aria-label="Reference" value={f.ref} onChange={(e) => setF({ ...f, ref: e.target.value })} placeholder="Transaction / slip no." />
                        <button className="btn sm" disabled={busy} onClick={go}>Record</button>
                      </div>
                    ) : (
                      <div className="hub-mark"><input aria-label="Amount" type="number" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} /><input aria-label="Reason" value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} placeholder="e.g. 50% merit scholarship" /><button className="btn sm" disabled={busy} onClick={go}>Waive</button></div>
                    )}
                    <FieldErr errs={errs} k="amount" />
                  </div>
                ) : (
                  <div className="row-end mt-s"><button className="btn sm ghost" onClick={() => { setF({ amount: x.due, method: 'cash', ref: '', reason: '' }); setPay({ fee: x, mode: 'waive' }); }}>Waive</button><button className="btn sm" onClick={() => { setF({ amount: x.due, method: 'cash', ref: '', reason: '' }); setPay({ fee: x, mode: 'pay' }); }}>Record payment</button></div>
                ))}
              </li>
            ))}</ul>
          </>
        )}
      </Async>
    </Modal>
  );
}

function PaySettings({ s, onClose, onDone }) {
  const [f, setF] = useState(s);
  const [run, busy, errs, msg] = useSave();
  return (
    <Modal title="How students pay" sub="Money goes straight to your institution. Campusly only shows the link." onClose={onClose}
      footer={<><button className="btn ghost" onClick={onClose}>Cancel</button><button className="btn" disabled={busy} onClick={async () => { if (await run(() => api('/fees/office/settings', { method: 'PUT', body: f }), 'Saved.')) onDone(); }}>Save</button></>}>
      <FormAlert msg={msg} />
      <div className="field"><label htmlFor="ps-l">Your online payment page (optional)</label><input id="ps-l" value={f.payLink} onChange={(e) => setF({ ...f, payLink: e.target.value })} placeholder="https://" /><FieldErr errs={errs} k="payLink" /></div>
      <div className="field"><label htmlFor="ps-n">Note for students and guardians</label><textarea id="ps-n" value={f.payNote} onChange={(e) => setF({ ...f, payNote: e.target.value })} placeholder="e.g. Pay at the accounts office, Sunday to Thursday, 9 am to 1 pm." /></div>
      <label className="check-line"><input type="checkbox" checked={!!f.holdOnOverdue} onChange={(e) => setF({ ...f, holdOnOverdue: e.target.checked })} /> Students with overdue fees cannot register for courses (universities)</label>
    </Modal>
  );
}
