import { Btn, Screen, T } from '../components/ui';
import { useApp } from '../context/AppContext';
import S from '../strings';

export default function AdminNotice() {
  const { logout } = useApp();
  return (
    <Screen title={S.app}>
      <T kind="h2">{S.adminNotice.title}</T>
      <T>{S.adminNotice.text}</T>
      <Btn title={S.more.signOut} onPress={() => logout()} />
    </Screen>
  );
}
