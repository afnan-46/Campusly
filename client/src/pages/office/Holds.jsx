import { useState } from 'react';
import Icon from '../../components/Icon';
import Modal, { FormAlert, useSave } from '../../components/Modal';
import { Async, Empty } from '../../components/ui';
import { api } from '../../lib/api';
import { useApi } from '../../lib/useApi';
import { fmtStamp } from '../../lib/format';

// Message holds: teachers put a student's messages on hold with a reason. This office reads why, talks to them, and can lift it.
export default function Holds() {
  const state = useApi('/messages/holds/all');
  const [lift, setLift] = useState(null);
  const [note, setNote] = useState('');
  const [run, busy, , msg] = useSave();
  async function go() {
    if (await run(() => api('/messages/holds/lift', { method: 'POST', body: { studentId: lift.studentId, teacherId: lift.teacherId, note } }), `${lift.studentName} can message ${lift.teacherName} again.`)) {
      setLift(null); setNote(''); state.reload();
    }
  }
  return (
    <>
      <p className="muted">When a teacher stops a student from messaging them, the reason comes here. Talk to them both, then lift the hold when it is sorted.</p>
      <Async state={state}>
        {(d) => (d.holds.length ? (
          <ul className="hold-list mt">
            {d.holds.map((h) => (
              <li key={`${h.studentId}-${h.teacherId}`} className="card card-pad">
                <div className="row-between"><b>{h.studentName}</b><small className="muted">{fmtStamp(h.createdAt)}</small></div>
                <small className="muted">{h.sid}, {h.dept}. Put on hold by {h.teacherName}.</small>
                <p className="mt-s"><Icon name="pause" size={16} /> {h.reason}</p>
                <button className="btn sm ghost mt-s" onClick={() => setLift(h)}>Lift hold</button>
              </li>
            ))}
          </ul>
        ) : <Empty text="No student is on hold." />)}
      </Async>
      {lift && (
        <Modal title={`Lift the hold on ${lift.studentName}`} sub={`They can message ${lift.teacherName} again.`} onClose={() => setLift(null)}
          footer={<><button className="btn ghost" onClick={() => setLift(null)}>Cancel</button><button className="btn" disabled={busy || note.trim().length < 5} onClick={go}>Lift hold</button></>}>
          <FormAlert msg={msg} />
          <div className="field"><label htmlFor="lift-note">Your note (the teacher sees it)</label>
            <textarea id="lift-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Talked with the student; they will keep questions for office hours." /></div>
        </Modal>
      )}
    </>
  );
}
