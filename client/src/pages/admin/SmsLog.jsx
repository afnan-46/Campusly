import { Async } from '../../components/ui';
import { useApi } from '../../lib/useApi';
import { fmtStamp, localPhone } from '../../lib/format';

const STATUS = {
  sent: ['ok', 'Sent'],
  simulated: ['grey', 'Simulated, not sent'],
  queued: ['warn', 'Sending'],
  failed: ['bad', 'Failed'],
  limit: ['grey', 'Not sent, daily limit'],
  offline: ['grey', 'Not sent, campus mode'],
};

export default function SmsLog() {
  const state = useApi('/admin/sms-log');
  return (
    <>
      <p className="muted" style={{ maxWidth: 560, marginBottom: 14 }}>The last 50 text messages. Each person gets at most 20 a day. Texts about anonymous reports are not listed here.</p>
      <Async state={state}>
        {(d) => (d.entries.length ? (
          <div className="tbl-wrap"><table className="tbl">
            <thead><tr><th>When</th><th>To</th><th>Message</th><th>Status</th></tr></thead>
            <tbody>{d.entries.map((s) => {
              const [tone, label] = STATUS[s.status] || ['grey', s.status];
              return (
                <tr key={s.id}>
                  <td className="nowrap">{fmtStamp(s.createdAt)}</td>
                  <td className="nowrap"><b>{s.name}</b><small>{localPhone(s.to)}</small></td>
                  <td style={{ minWidth: 240 }}>{s.text}</td>
                  <td className="nowrap"><span className={`dotline ${tone}`}>{label}</span></td>
                </tr>);
            })}</tbody>
          </table></div>
        ) : <div className="empty"><p>No text messages yet. Switch SMS alerts on in Settings, then they appear here.</p></div>)}
      </Async>
    </>
  );
}
