import { View } from 'react-native';
import { Async, Empty, List, Row, Screen, T } from '../components/ui';
import { useApp } from '../context/AppContext';
import { useApi } from '../lib/useApi';
import S from '../strings';

// A student's published results: exams (schools and colleges) or semester grades (universities). Read only.
export default function Results() {
  const { terms: t } = useApp();
  const state = useApi('/results/me');
  const R = S.results;
  return (
    <Screen back title={t.inst === 'university' ? R.titleUni : R.title} state={state}>
      <Async state={state}>
        {(d) => (d.mode === 'exams' ? (
          d.exams.length ? d.exams.map((e) => (
            <View key={e.id}>
              <T kind="h2">{e.name}</T>
              <T kind="small">{`${e.passed ? R.gpa(e.gpa.toFixed(2)) : R.failed} · ${R.marks(e.totalMarks, e.outOf, e.percent)}`}</T>
              <List>{e.subjects.map((s, i) => (
                <Row key={s.code} title={s.title} sub={s.absent ? R.absent : s.marks == null ? '-' : `${s.marks}/${s.total}`} right={<T bold>{s.grade}</T>} last={i === e.subjects.length - 1} />
              ))}</List>
            </View>
          )) : <Empty text={R.none} />
        ) : d.semesters.length ? (
          <>
            <List>
              <Row title={R.cgpa} right={<T bold>{d.cgpa == null ? '-' : d.cgpa.toFixed(2)}</T>} />
              <Row title={R.creditsDone} right={<T bold>{d.creditsDone}</T>} last={!d.degree} />
              {d.degree && <Row title={R.creditsLeft} sub={R.degree(d.creditsDone, d.degree.totalCredits, d.degree.percent)} right={<T bold>{d.degree.creditsLeft}</T>} last />}
            </List>
            {d.semesters.map((s) => (
              <View key={s.semester}>
                <T kind="h2">{s.semester}</T>
                <T kind="small">{R.semester(s)}</T>
                <List>{s.courses.map((c, i) => (
                  <Row key={c.code} title={c.code} sub={`${c.title}, ${c.credits} credits`} right={<T bold>{c.grade}</T>} last={i === s.courses.length - 1} />
                ))}</List>
              </View>
            ))}
          </>
        ) : <Empty text={R.none} />)}
      </Async>
    </Screen>
  );
}
