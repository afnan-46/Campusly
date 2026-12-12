import { View } from 'react-native';
import { Async, Empty, List, Row, Screen, T } from '../components/ui';
import { useApi } from '../lib/useApi';
import { fmtStamp } from '../lib/format';
import S from '../strings';

// The notice board, read only. Teachers and offices post notices on the website.
export default function Notices() {
  const state = useApi('/notices');
  return (
    <Screen back title={S.notices.title} state={state}>
      <Async state={state}>
        {(d) => (d.notices.length ? (
          <List>{d.notices.map((n, i) => (
            <View key={n.id}>
              <Row title={n.title} sub={`${n.body}\n${S.notices.by(n)}, ${fmtStamp(n.createdAt)}`} bold={n.pinned} last={i === d.notices.length - 1} />
            </View>
          ))}</List>
        ) : <Empty text={S.notices.none} />)}
      </Async>
    </Screen>
  );
}
