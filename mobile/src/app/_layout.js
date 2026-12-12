import { View } from 'react-native';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Btn, Loading, T, Toast, st } from '../components/ui';
import { AppProvider, useApp } from '../context/AppContext';
import { NearbyRunner } from '../nearby';
import S from '../strings';
import { useColors } from '../theme';

// Which pages exist depends on where the person is: not connected, signed out, or signed in.
function Pages() {
  const { booting, phase } = useApp();
  const c = useColors();
  if (booting) return <View style={[st.fill, { backgroundColor: c.bg, justifyContent: 'center' }]}><Loading /></View>;
  return (
    <View style={[st.fill, { backgroundColor: c.bg }]}>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.bg } }}>
        <Stack.Protected guard={phase === 'app'}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="book-advisor" />
          <Stack.Screen name="book-course" />
          <Stack.Screen name="hours" />
          <Stack.Screen name="report-new" />
          <Stack.Screen name="report/[id]" />
          <Stack.Screen name="message/[id]" />
          <Stack.Screen name="message-new" />
          <Stack.Screen name="notifications" />
          <Stack.Screen name="results" />
          <Stack.Screen name="notices" />
          <Stack.Screen name="account" />
          <Stack.Screen name="password" />
          <Stack.Screen name="server" />
          <Stack.Screen name="nearby/index" />
          <Stack.Screen name="nearby/[id]" />
        </Stack.Protected>
        <Stack.Protected guard={phase === 'connect'}><Stack.Screen name="connect" /></Stack.Protected>
        <Stack.Protected guard={phase === 'signin'}><Stack.Screen name="sign-in" /></Stack.Protected>
        <Stack.Protected guard={phase === 'password'}><Stack.Screen name="new-password" /></Stack.Protected>
        <Stack.Protected guard={phase === 'admin'}><Stack.Screen name="admin-notice" /></Stack.Protected>
      </Stack>
      <Toast />
      <NearbyRunner />
      <StatusBar style={c.dark ? 'light' : 'dark'} />
    </View>
  );
}

// Shown instead of a white screen if a page has a fault.
export function ErrorBoundary({ error, retry }) {
  const c = useColors();
  return (
    <View style={[st.fill, { backgroundColor: c.bg, justifyContent: 'center', padding: 24, gap: 14 }]}>
      <T kind="h2">{S.error.crash}</T>
      <T kind="small">{error.message}</T>
      <Btn title={S.common.retry} onPress={retry} />
    </View>
  );
}

export default function Layout() {
  return <SafeAreaProvider><AppProvider><Pages /></AppProvider></SafeAreaProvider>;
}
