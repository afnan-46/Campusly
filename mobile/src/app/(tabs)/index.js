import { router } from 'expo-router';
import { Async, Empty, List, Row, Screen, Status, T } from '../../components/ui';
import { useApp } from '../../context/AppContext';
import { age, apptLabel, byDT, firstName, fmtWhen, greet, isUpcoming, ymd } from '../../lib/format';
import { useApi } from '../../lib/useApi';
import S from '../../strings';

const PATHS = {
  student: { appts: '/appointments', reps: '/reports/mine' },
  faculty: { appts: '/appointments' },
  staff: { sum: '/reports/summary', list: '/reports?status=open&dept=all' },
};

// Calm home: two actions and at most two recent items.
function build(user, t, d, chatOn) {
  const report = (r) => ({ key: r.id, title: r.title, sub: user.role === 'staff' ? S.time.dateTime(r.location, age(r.createdAt)) : S.reports.sentTo(r.dept), status: r.status, to: `/report/${r.id}` });
  const appt = (a) => ({ key: a.id, title: fmtWhen(a), sub: `${user.role === 'student' ? a.facultyName : a.studentName}, ${apptLabel(a, t)}`, status: a.status, to: '/appointments' });

  if (user.role === 'student') {
    const next = d.appts.appointments.filter(isUpcoming).sort(byDT);
    const open = d.reps.reports.filter((r) => r.status !== 'Resolved');
    return {
      text: user.institution ? user.institution.name : '',
      actions: [
        ['user', S.home.bookAdvisor(t.advisor), S.home.bookAdvisorSub, '/book-advisor'],
        ['book-open', S.home.meetInstructor(t.instructor), S.home.meetInstructorSub(t.course), '/book-course'],
      ],
      recent: [...next.slice(0, open.length ? 1 : 2).map(appt), ...open.slice(0, next.length ? 1 : 2).map(report)],
    };
  }
  if (user.role === 'faculty') {
    const all = d.appts.appointments.filter(isUpcoming).sort(byDT);
    const waiting = all.filter((a) => a.status === 'Pending');
    const meetings = all.filter((a) => a.status === 'Confirmed');
    const today = meetings.filter((a) => a.date === ymd(new Date()));
    return {
      text: S.home.needReply(waiting.length) + S.home.today(today.length),
      actions: [['calendar', S.home.schedule, S.home.scheduleSub, '/appointments'], ['clock', S.home.hours, S.home.hoursSub, '/hours']],
      recent: [...waiting, ...meetings].slice(0, 2).map(appt),
    };
  }
  return {
    text: S.home.staffText(user.office, d.sum.total - d.sum.counts.Resolved),
    actions: [
      ['inbox', S.home.queue, S.home.queueSub(d.sum.counts.Submitted), '/reports'],
      chatOn ? ['message-circle', S.home.writeMessage, S.home.writeMessageSub, '/messages'] : ['list', S.home.allReports, S.home.allReportsSub, '/reports?filter=all'],
    ],
    recent: d.list.reports.slice(0, 2).map(report),
  };
}

export default function Home() {
  const { user, terms: t, chat } = useApp();
  const state = useApi(PATHS[user ? user.role : 'student'] || PATHS.student);
  if (!user) return null;
  return (
    <Screen title={`${greet()}, ${firstName(user)}`} state={state}>
      <Async state={state}>
        {(d) => {
          const page = build(user, t, d, chat.on);
          return (
            <>
              <T kind="small">{page.text}</T>
              <List>{page.actions.map(([icon, title, sub, to], i) => <Row key={to} icon={icon} title={title} sub={sub} last={i === 1} onPress={() => router.push(to)} />)}</List>
              <T kind="h2">{S.home.recent}</T>
              {page.recent.length
                ? <List>{page.recent.map((x, i) => <Row key={x.key} title={x.title} sub={x.sub} chevron={false} right={<Status status={x.status} />} last={i === page.recent.length - 1} onPress={() => router.push(x.to)} />)}</List>
                : <Empty text={S.home.nothing} />}
            </>
          );
        }}
      </Async>
    </Screen>
  );
}
