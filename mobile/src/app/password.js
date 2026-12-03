import PasswordForm from '../components/PasswordForm';
import { Screen, goBack } from '../components/ui';
import S from '../strings';

export default function Password() {
  return <Screen back title={S.password.title}><PasswordForm onDone={goBack} /></Screen>;
}
