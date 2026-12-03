import { useEffect, useRef } from 'react';
import { router } from 'expo-router';
import { Empty, List, Row, Screen } from '../components/ui';
import { useApp } from '../context/AppContext';
import { fmtStamp } from '../lib/format';
import S from '../strings';

// Notification links are website addresses. This gives the matching page of the app.
function target(link, user) {
  const path = String(link || '');
  const person = path.match(/^\/messages\?with=([\w-]+)/);
  if (person) return `/message/${person[1]}`;
  if (path.startsWith('/messages')) return '/messages';
  if (path.startsWith('/reports') || path.startsWith('/queue')) return '/reports';
  if (path.startsWith('/hours')) return '/hours';
  return user.role === 'staff' ? '/reports' : '/appointments';
}

export default function Notifications() {
  const { user, notifs, markAllRead } = useApp();
  // Which ones were new when the page was opened.
  const fresh = useRef(null);
  if (!fresh.current) fresh.current = notifs.notifications.filter((n) => !n.read).map((n) => n.id);
  const unread = notifs.unread;
  useEffect(() => { if (unread) markAllRead(); }, [unread, markAllRead]);
  if (!user) return null;
  const list = notifs.notifications;
  return (
    <Screen back title={S.notifications.title}>
      {list.length
        ? <List>{list.map((n, i) => <Row key={n.id} title={n.text} sub={fmtStamp(n.at)} bold={fresh.current.includes(n.id)} last={i === list.length - 1} onPress={() => router.push(target(n.link, user))} />)}</List>
        : <Empty text={S.notifications.none} />}
    </Screen>
  );
}
