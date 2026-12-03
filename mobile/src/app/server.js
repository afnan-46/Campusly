import AddressForm from '../components/AddressForm';
import { Screen, T, goBack } from '../components/ui';
import { useApp } from '../context/AppContext';
import S from '../strings';

export default function Server() {
  const { server, changeServer, toast } = useApp();
  async function save(address) {
    if (address === server) { toast(S.server.same); goBack(); return; }
    await changeServer(address);
    toast(S.server.changed);
  }
  return (
    <Screen back title={S.server.title}>
      <T>{S.server.text} {S.server.waitingKept}</T>
      <AddressForm initial={server} onSave={save} />
    </Screen>
  );
}
