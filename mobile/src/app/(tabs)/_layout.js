import { Tabs } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon } from '../../components/ui';
import { useApp } from '../../context/AppContext';
import S from '../../strings';
import { useColors } from '../../theme';

const icon = (name) => function TabIcon({ color }) { return <Icon name={name} size={23} color={color} />; };

export default function TabsLayout() {
  const { user, chat, notifs } = useApp();
  const c = useColors();
  const insets = useSafeAreaInsets();
  const badge = (n) => (n > 0 ? n : undefined);
  return (
    <Tabs screenOptions={{
      headerShown: false,
      tabBarActiveTintColor: c.accentInk,
      tabBarInactiveTintColor: c.muted,
      tabBarStyle: { backgroundColor: c.surface, borderTopColor: c.line, height: 58 + insets.bottom },
      tabBarLabelStyle: { fontSize: 10.5, fontWeight: '600', marginHorizontal: -6 },
      tabBarAllowFontScaling: false,
      tabBarLabelPosition: 'below-icon',
      tabBarBadgeStyle: { backgroundColor: c.accent, color: c.onAccent },
      sceneStyle: { backgroundColor: c.bg },
    }}>
      <Tabs.Screen name="index" options={{ title: S.tabs.home, tabBarIcon: icon('home') }} />
      {/* Office staff have no appointments. */}
      <Tabs.Screen name="appointments" options={{ title: S.tabs.appointments, tabBarIcon: icon('calendar'), href: user && user.role === 'staff' ? null : undefined }} />
      <Tabs.Screen name="reports" options={{ title: S.tabs.reports, tabBarIcon: icon('flag') }} />
      <Tabs.Screen name="messages" options={{ title: S.tabs.messages, tabBarIcon: icon('message-circle'), tabBarBadge: badge(chat.unread), href: chat.on ? undefined : null }} />
      <Tabs.Screen name="more" options={{ title: S.tabs.more, tabBarIcon: icon('menu'), tabBarBadge: badge(notifs.unread) }} />
    </Tabs>
  );
}
