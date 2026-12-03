import { useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { Async, Btn, Choice, Empty, List, Row, Screen, Status, T } from '../../components/ui';
import { useApp } from '../../context/AppContext';
import { age } from '../../lib/format';
import { useApi } from '../../lib/useApi';
import S from '../../strings';
import { useColors } from '../../theme';

function ReportList({ reports, none, staff }) {
  const c = useColors();
  if (!reports.length) return <Empty text={none} />;
  return (
    <List>
      {reports.map((r, i) => (
        <Row key={r.id} title={r.title} chevron={false} last={i === reports.length - 1} onPress={() => router.push(`/report/${r.id}`)}
          sub={<>
            {r.priority === 'Urgent' && r.status !== 'Resolved' ? <T kind="small" bold color={c.bad}>{S.reports.urgent}. </T> : null}
            {staff ? S.reports.by(r.location, r.reporterName) : S.reports.sentTo(r.dept)}, {age(r.createdAt)}
          </>}
          right={<Status status={r.status} />} />
      ))}
    </List>
  );
}

// Office staff: the reports of their office.
function Queue() {
  const params = useLocalSearchParams();
  const [status, setStatus] = useState(params.filter || 'open');
  const state = useApi(`/reports?status=${encodeURIComponent(status)}&dept=all`);
  return (
    <Screen title={S.tabs.reports} state={state}>
      <Choice label={S.tabs.reports} value={status} onChange={setStatus} options={S.reports.filters} />
      <Async state={state}>{(d) => <ReportList staff reports={d.reports} none={S.reports.queueNone} />}</Async>
    </Screen>
  );
}

// Students and teachers: their own reports.
function Mine() {
  const { queued } = useApp();
  const [tab, setTab] = useState('all');
  const state = useApi('/reports/mine');
  const waiting = queued.filter((i) => i.path === '/reports');
  return (
    <Screen title={S.tabs.reports} state={state}>
      <Btn icon="plus" title={S.reports.create} onPress={() => router.push('/report-new')} />
      {waiting.length > 0 && (
        <>
          <T kind="h2">{S.reports.waitingTitle}</T>
          <List>{waiting.map((i, n) => <Row key={i.key} title={i.body.title} sub={S.reports.waitingLine} last={n === waiting.length - 1} />)}</List>
        </>
      )}
      <Async state={state}>
        {(d) => {
          const open = d.reports.filter((r) => r.status !== 'Resolved');
          const done = d.reports.filter((r) => r.status === 'Resolved');
          return (
            <>
              <Choice label={S.tabs.reports} value={tab} onChange={setTab}
                options={[['all', S.reports.all(d.reports.length)], ['open', S.reports.open(open.length)], ['done', S.reports.resolved(done.length)]]} />
              <ReportList reports={{ all: d.reports, open, done }[tab]} none={S.reports.none} />
            </>
          );
        }}
      </Async>
    </Screen>
  );
}

export default function Reports() {
  const { user } = useApp();
  if (!user) return null;
  return user.role === 'staff' ? <Queue /> : <Mine />;
}
