import { useCallback } from 'react';
import { Switch, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { Alert, Empty, List, Row, Screen, Status, T, st } from '../../components/ui';
import { bluetoothAvailable, nearby, useNearby, useNearbySwitch } from '../../nearby';
import S from '../../strings';
import { useColors } from '../../theme';

const N = S.nearby;

export default function Nearby() {
  const c = useColors();
  const s = useNearby();
  const sw = useNearbySwitch();
  useFocusEffect(useCallback(() => { nearby.setPageOpen(true); return () => nearby.setPageOpen(false); }, []));
  return (
    <Screen back title={N.title}>
      {bluetoothAvailable() ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={st.grow}><T kind="label">{N.switch}</T><T kind="small">{N.switchHint}</T></View>
          <Switch accessibilityLabel={N.switch} value={sw.on} disabled={sw.busy} onValueChange={sw.change} trackColor={{ true: c.accent }} />
        </View>
      ) : <T>{N.needsBuild}. {N.serverInstead}</T>}
      <Alert text={s.error ? N.failed(s.error) : ''} />
      <Status status={s.serverOn ? 'Confirmed' : 'Cancelled'} label={s.serverOn ? N.serverOn : N.serverOff} />
      {s.pending > 0 && <T kind="small">{N.waiting(s.pending)}</T>}
      {s.people.length ? (
        <List>
          {s.people.map((p, i) => {
            const last = s.items.filter((x) => x.peer === p.id).pop();
            return (
              <Row key={p.id} avatar={p.name} title={p.name} sub={last ? last.message.text : p.sub} last={i === s.people.length - 1}
                right={s.near.includes(p.id) ? <Status status="Confirmed" label={N.near} /> : null} onPress={() => router.push(`/nearby/${p.id}`)} />
            );
          })}
        </List>
      ) : <Empty text={N.nobody} />}
    </Screen>
  );
}
