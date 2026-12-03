import { router } from 'expo-router';
import { Async, Btn, Count, Empty, List, Row, Screen } from '../../components/ui';
import { useApp } from '../../context/AppContext';
import { useApi } from '../../lib/useApi';
import { usePoll } from '../../lib/usePoll';
import S from '../../strings';

export default function Messages() {
  const { user } = useApp();
  const state = useApi('/messages');
  usePoll(state.reload);
  if (!user) return null;
  return (
    <Screen title={S.messages.title} state={state}>
      <Btn icon="plus" title={S.messages.create} onPress={() => router.push('/message-new')} />
      <Async state={state}>
        {(d) => (d.conversations.length ? (
          <List>
            {d.conversations.map((x, i) => (
              <Row key={x.person.id} avatar={x.person.name} title={x.person.name} bold={x.unread > 0} chevron={false} right={<Count n={x.unread} />}
                sub={x.last.fromId === user.id ? S.messages.you(x.last.text) : x.last.text} last={i === d.conversations.length - 1} onPress={() => router.push(`/message/${x.person.id}`)} />
            ))}
          </List>
        ) : <Empty text={S.messages.none} />)}
      </Async>
    </Screen>
  );
}
