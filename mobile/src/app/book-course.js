import { useState } from 'react';
import { useLocalSearchParams } from 'expo-router';
import Booking from '../components/Booking';
import { Async, Empty, LinkBtn, List, Row, Screen, T } from '../components/ui';
import { useApp } from '../context/AppContext';
import { fmtWhen } from '../lib/format';
import { useApi } from '../lib/useApi';
import S from '../strings';

export default function BookCourse() {
  const { terms: t } = useApp();
  const params = useLocalSearchParams();
  const [code, setCode] = useState(params.course || null);
  const state = useApi('/faculty/courses');
  return (
    <Screen back title={S.booking.courseTitle(t.instructor)} state={state}>
      <Async state={state}>
        {(d) => {
          if (!d.courses.length) return <Empty text={S.booking.noCourses(t)} />;
          const x = d.courses.find((k) => k.code === code && k.faculty);
          if (x) {
            return (
              <>
                <List><Row avatar={x.faculty.name} title={x.faculty.name} sub={[`${x.code} ${x.title}`, x.faculty.room].filter(Boolean).join(', ')} last /></List>
                <LinkBtn icon="chevron-left" title={S.booking.otherCourse(t)} onPress={() => setCode(null)} />
                <Booking key={x.code} f={x.faculty} type="Course" course={x.code} onRefresh={state.reload} />
              </>
            );
          }
          return (
            <>
              <T>{S.booking.pickCourse(t)}</T>
              <List>
                {d.courses.map((k, i) => {
                  const next = k.faculty && k.faculty.nextFree;
                  const who = k.faculty ? k.faculty.name : S.booking.noTeacher;
                  return (
                    <Row key={k.code} title={`${k.code} ${k.title}`} last={i === d.courses.length - 1} onPress={k.faculty ? () => setCode(k.code) : undefined}
                      sub={[k.section && S.booking.section(k.section), who, k.faculty && (next ? S.booking.nextFree(fmtWhen(next)) : S.booking.noFree)].filter(Boolean).join(', ')} />
                  );
                })}
              </List>
            </>
          );
        }}
      </Async>
    </Screen>
  );
}
