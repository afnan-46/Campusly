import { fmtTime, toMin } from '../lib/format';

const ALL_DAYS = ['Sat', 'Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
const HUES = ['c1', 'c2', 'c3', 'c4', 'c5', 'c6', 'c7'];

// "Sun, Tue 8:30 AM–10:00 AM" (meetings with the same times are grouped).
export function meetText(s) {
  const groups = {};
  (s.meetings || []).forEach((m) => { const k = `${m.start}-${m.end}`; (groups[k] = groups[k] || { ...m, days: [] }).days.push(m.day); });
  return Object.values(groups).map((g) => `${g.days.join(', ')} ${fmtTime(g.start)}–${fmtTime(g.end)}`).join('; ') || 'Time to be announced';
}

// A week timetable. Laptop: days across, hours down. Phone: the same grid, scrolls sideways if needed.
export default function WeekGrid({ sections = [], personal = [], onPick }) {
  const used = new Set(['Sun', 'Mon', 'Tue', 'Wed', 'Thu']);
  sections.forEach((s) => s.meetings.forEach((m) => used.add(m.day)));
  personal.forEach((p) => used.add(p.day));
  const days = ALL_DAYS.filter((d) => used.has(d));
  const times = [...sections.flatMap((s) => s.meetings), ...personal];
  const from = Math.min(8 * 60, ...times.map((m) => toMin(m.start)));
  const to = Math.max(17 * 60, ...times.map((m) => toMin(m.end)));
  const top = Math.floor(from / 60) * 60;
  const span = Math.ceil(to / 60) * 60 - top;
  const pct = (t) => ((toMin(t) - top) / span) * 100;
  const hours = Array.from({ length: span / 60 + 1 }, (_, i) => top + i * 60);
  const color = {};
  sections.forEach((s, i) => { color[s.code] = HUES[i % HUES.length]; });
  return (
    <div className="wk-wrap" role="img" aria-label="Weekly timetable">
      <div className="wk" style={{ gridTemplateColumns: `3.2rem repeat(${days.length}, minmax(5.5rem, 1fr))` }}>
        <div />
        {days.map((d) => <div key={d} className="wk-day">{d}</div>)}
        <div className="wk-hours">
          {hours.map((h) => <span key={h} style={{ top: `${((h - top) / span) * 100}%` }}>{fmtTime(`${String(Math.floor(h / 60)).padStart(2, '0')}:00`).replace(':00', '')}</span>)}
        </div>
        {days.map((d) => (
          <div key={d} className="wk-col">
            {hours.map((h) => <i key={h} style={{ top: `${((h - top) / span) * 100}%` }} />)}
            {personal.filter((p) => p.day === d).map((p, k) => (
              <div key={`p${k}`} className="wk-blk busy" style={{ top: `${pct(p.start)}%`, height: `${pct(p.end) - pct(p.start)}%` }}><b>{p.label || 'Busy'}</b></div>
            ))}
            {sections.flatMap((s) => s.meetings.filter((m) => m.day === d).map((m, k) => (
              <button key={`${s.id}${k}`} type="button" className={`wk-blk ${color[s.code]}`} style={{ top: `${pct(m.start)}%`, height: `${pct(m.end) - pct(m.start)}%` }}
                onClick={onPick ? () => onPick(s) : undefined} tabIndex={onPick ? 0 : -1}>
                <b>{s.label || `${s.code}.${s.sec}`}</b><small>{fmtTime(m.start)}</small><small>{s.room || s.modeLabel}</small>
              </button>
            )))}
          </div>
        ))}
      </div>
    </div>
  );
}
