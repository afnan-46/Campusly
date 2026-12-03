import { Empty, List, Row, Screen, T } from '../components/ui';
import { useApp } from '../context/AppContext';
import { fmtTime, hoursSorted } from '../lib/format';
import S from '../strings';

// A teacher's office hours. They are changed on the website.
export default function Hours() {
  const { user } = useApp();
  if (!user) return null;
  const hours = hoursSorted(user.hours);
  return (
    <Screen back title={S.hours.title}>
      <T>{S.hours.text}</T>
      {hours.length
        ? <List>{hours.map((h, i) => <Row key={h._id || `${h.day}${h.start}`} title={S.daysLong[h.day]} sub={S.hours.range(fmtTime(h.start), fmtTime(h.end))} last={i === hours.length - 1} />)}</List>
        : <Empty text={S.hours.none} />}
      <T kind="small">{S.hours.website}</T>
    </Screen>
  );
}
