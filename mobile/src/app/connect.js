import AddressForm from '../components/AddressForm';
import { Welcome } from '../components/ui';
import { useApp } from '../context/AppContext';
import S from '../strings';

export default function Connect() {
  const { changeServer } = useApp();
  return (
    <Welcome title={S.connect.title} text={S.connect.text}>
      <AddressForm onSave={changeServer} />
    </Welcome>
  );
}
