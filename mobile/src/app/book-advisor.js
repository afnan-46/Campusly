import Booking from '../components/Booking';
import { Alert, Async, Empty, List, Row, Screen } from '../components/ui';
import { useApp } from '../context/AppContext';
import { fmtWhen, isUpcoming } from '../lib/format';
import { useApi } from '../lib/useApi';
import S from '../strings';

function Page({ advisorId }) {
  const { terms: t } = useApp();
  const state = useApi({ adv: `/faculty/${advisorId}`, appts: '/appointments' });
  return (
    <Screen back title={S.booking.advisorTitle(t.advisor)} state={state}>
      <Async state={state}>
        {(d) => {
          const f = d.adv.faculty;
          const mine = d.appts.appointments.filter((a) => a.facultyId === f.id && isUpcoming(a));
          return (
            <>
              <List><Row avatar={f.name} title={f.name} sub={[f.title, f.room].filter(Boolean).join(', ')} last /></List>
              <Alert tone="warn" text={mine.length ? S.booking.existing(mine.map(fmtWhen).join('; ')) : ''} />
              <Booking f={f} type="Advising" course={null} onRefresh={state.reload} />
            </>
          );
        }}
      </Async>
    </Screen>
  );
}

export default function BookAdvisor() {
  const { user, terms: t } = useApp();
  if (!user) return null;
  if (!user.advisorId) return <Screen back title={S.booking.advisorTitle(t.advisor)}><Empty text={S.booking.noAdvisor(t)} /></Screen>;
  return <Page advisorId={user.advisorId} />;
}
