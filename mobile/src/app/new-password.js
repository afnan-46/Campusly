import PasswordForm from '../components/PasswordForm';
import { LinkBtn, Screen, T } from '../components/ui';
import { useApp } from '../context/AppContext';
import { firstName } from '../lib/format';
import S from '../strings';

// After signing in with a temporary password, nothing else opens until a new one is set.
export default function NewPassword() {
  const { user, logout } = useApp();
  if (!user) return null;
  return (
    <Screen title={S.password.forcedTitle}>
      <T>{S.password.forcedText(firstName(user))}</T>
      <PasswordForm forced />
      <LinkBtn title={S.more.signOut} onPress={() => logout()} />
    </Screen>
  );
}
