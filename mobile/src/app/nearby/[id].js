import { useCallback, useState } from 'react';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Alert, Btn, Empty, Field, List, Row, Screen } from '../../components/ui';
import { MESSAGE_MAX } from '../../config';
import { fmtStamp } from '../../lib/format';
import { nearby, useNearby } from '../../nearby';
import S from '../../strings';

const N = S.nearby;

// Where a message stands, in plain words.
function state(i) {
  if (!i.mine) return i.via === 'nearby' ? N.gotNearby : N.gotServer;
  if (i.refused) return N.refused(i.refused);
  if (i.uploaded) return i.via === 'nearby' ? N.sentBoth : N.sentServer;
  return i.via === 'nearby' ? N.sentNearby : N.queued;
}

export default function NearbyThread() {
  const { id } = useLocalSearchParams();
  const { people, items } = useNearby();
  const [text, setText] = useState('');
  const [err, setErr] = useState('');
  useFocusEffect(useCallback(() => { nearby.setPageOpen(true); return () => nearby.setPageOpen(false); }, []));
  const person = people.find((p) => p.id === id);
  if (!person) return <Screen back title={N.title}><Empty text={N.nobody} action={S.common.back} onPress={() => router.replace('/nearby')} /></Screen>;

  async function send() {
    const t = text;
    setText('');
    setErr('');
    if (!(await nearby.send(person, t))) { setText(t); setErr(S.offline.storageFull); }
  }
  const list = items.filter((i) => i.peer === id).reverse(); // newest first
  return (
    <Screen back title={person.name}>
      <Field accessibilityLabel={S.messages.write} placeholder={S.messages.write} multiline maxLength={MESSAGE_MAX} value={text} onChangeText={setText} />
      <Alert text={err} />
      <Btn icon="send" title={S.messages.send} disabled={!text.trim()} onPress={send} />
      {list.length
        ? <List>{list.map((i, n) => <Row key={`${i.message.from}-${i.message.id}`} title={i.message.text} last={n === list.length - 1}
          sub={[i.mine ? N.you : person.name, fmtStamp(i.message.createdAt), state(i)].join(', ')} />)}</List>
        : <Empty text={S.messages.empty} />}
    </Screen>
  );
}
