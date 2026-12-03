import { useState } from 'react';
import { router } from 'expo-router';
import ApptRow from '../../components/ApptRow';
import { Async, Btn, Choice, Empty, List, Row, Screen } from '../../components/ui';
import { useApp } from '../../context/AppContext';
import { byDT, isUpcoming } from '../../lib/format';
import { useApi } from '../../lib/useApi';
import S from '../../strings';

export default function Appointments() {
  const { user, terms: t } = useApp();
  const state = useApi('/appointments');
  const [tab, setTab] = useState(null);
  const [adding, setAdding] = useState(false);
  if (!user) return null;
  const student = user.role === 'student';

  return (
    <Screen title={S.tabs.appointments} state={state}>
      <Async state={state}>
        {(d) => {
          const up = d.appointments.filter(isUpcoming).sort(byDT);
          const past = d.appointments.filter((a) => !isUpcoming(a)).sort(byDT).reverse();
          const requests = up.filter((a) => a.status === 'Pending');
          const meetings = up.filter((a) => a.status === 'Confirmed');
          const tabs = student
            ? [['up', S.appts.upcoming(up.length), up, S.appts.noUpcoming], ['past', S.appts.past(past.length), past, S.appts.noPast]]
            : [['req', S.appts.requests(requests.length), requests, S.appts.noRequests], ['conf', S.appts.confirmed(meetings.length), meetings, S.appts.noConfirmed],
              ['past', S.appts.past(past.length), past, S.appts.noPast]];
          const [on, , list, none] = tabs.find((x) => x[0] === tab) || tabs[0];
          return (
            <>
              {student && !adding && <Btn icon="plus" title={S.appts.book} onPress={() => setAdding(true)} />}
              {student && adding && (
                <List>
                  <Row icon="user" title={S.appts.withAdvisor(t.advisor)} onPress={() => { setAdding(false); router.push('/book-advisor'); }} />
                  <Row icon="book-open" title={S.appts.withInstructor(t.instructor)} last onPress={() => { setAdding(false); router.push('/book-course'); }} />
                </List>
              )}
              <Choice label={S.tabs.appointments} value={on} onChange={setTab} options={tabs} />
              {list.length
                ? <List>{list.map((a, i) => <ApptRow key={a.id} a={a} last={i === list.length - 1} onChanged={state.reload} />)}</List>
                : <Empty text={none} />}
            </>
          );
        }}
      </Async>
    </Screen>
  );
}
