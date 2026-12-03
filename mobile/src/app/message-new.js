import { useState } from 'react';
import { router } from 'expo-router';
import { Async, Empty, Field, List, Row, Screen, T } from '../components/ui';
import { CONTACTS_SHOWN } from '../config';
import { useApi } from '../lib/useApi';
import S from '../strings';

export default function MessageNew() {
  const state = useApi('/messages/contacts');
  const [q, setQ] = useState('');
  return (
    <Screen back title={S.messages.create} state={state}>
      <Field value={q} onChangeText={setQ} placeholder={S.messages.search} autoCorrect={false} />
      <Async state={state}>
        {(d) => {
          const hits = d.contacts.filter((x) => `${x.name} ${x.sub}`.toLowerCase().includes(q.trim().toLowerCase()));
          const some = hits.slice(0, CONTACTS_SHOWN);
          if (!hits.length) return <Empty text={d.contacts.length ? S.messages.noMatch : S.messages.nobody} />;
          return (
            <>
              <List>{some.map((x, i) => <Row key={x.id} avatar={x.name} title={x.name} sub={x.sub} last={i === some.length - 1} onPress={() => router.replace(`/message/${x.id}`)} />)}</List>
              {hits.length > some.length && <T kind="small">{S.messages.moreNames}</T>}
            </>
          );
        }}
      </Async>
    </Screen>
  );
}
