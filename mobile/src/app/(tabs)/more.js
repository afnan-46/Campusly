import { Alert as Ask } from 'react-native';
import { router } from 'expo-router';
import { Count, List, Row, Screen, ThemeChoice } from '../../components/ui';
import { useApp } from '../../context/AppContext';
import { roleLabel, subFor } from '../../lib/format';
import { bluetoothAvailable, nearby, useNearby } from '../../nearby';
import S from '../../strings';
import { useColors } from '../../theme';

export default function More() {
  const { user, server, logout, notifs, queued, terms: t } = useApp();
  const c = useColors();
  const near = useNearby();
  const unsent = queued.length + near.pending;
  if (!user) return null;
  const f = (user.institution && user.institution.features) || {};
  const signOut = () => Ask.alert(S.more.signOutAsk, unsent ? S.more.signOutWaiting(unsent) : S.more.signOutPlain, [
    { text: S.common.cancel, style: 'cancel' },
    { text: S.more.signOut, style: 'destructive', onPress: async () => { await nearby.close().catch(() => {}); logout(); } },
  ]);
  return (
    <Screen title={S.more.title}>
      <List><Row avatar={user.name} title={user.name} sub={[roleLabel(user.role, t), subFor(user)].filter(Boolean).join(', ')} last /></List>
      <List>
        <Row icon="bell" title={S.more.notifications} right={<Count n={notifs.unread} />} onPress={() => router.push('/notifications')} />
        {f.results && user.role === 'student' && <Row icon="award" title={t.inst === 'university' ? S.results.titleUni : S.results.title} onPress={() => router.push('/results')} />}
        {f.notices && <Row icon="volume-2" title={S.notices.title} onPress={() => router.push('/notices')} />}
        <Row icon="user" title={S.more.account} onPress={() => router.push('/account')} />
        <Row icon="lock" title={S.more.password} onPress={() => router.push('/password')} />
        <Row icon="radio" title={S.nearby.title} sub={bluetoothAvailable() ? (near.bluetoothOn ? S.nearby.on : S.nearby.off) : S.nearby.needsBuild} onPress={() => router.push('/nearby')} />
        <Row icon="server" title={S.more.server} sub={server} onPress={() => router.push('/server')} last />
      </List>
      <ThemeChoice />
      <List><Row icon="log-out" title={S.more.signOut} color={c.bad} chevron={false} onPress={signOut} last /></List>
    </Screen>
  );
}
