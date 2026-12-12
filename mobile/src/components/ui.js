import { useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import Feather from '@expo/vector-icons/Feather';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApp } from '../context/AppContext';
import { initials } from '../lib/format';
import S from '../strings';
import { statusColor, useColors, setTheme, useTheme } from '../theme';

export const Icon = ({ name, size = 20, color }) => <Feather name={name} size={size} color={color} aria-hidden />;

// kind: title | h2 | body | small | label
export function T({ kind = 'body', color, bold, style, children, ...rest }) {
  const c = useColors();
  const tone = { title: c.ink, h2: c.ink, body: c.text, small: c.muted, label: c.ink }[kind];
  return <Text style={[st[kind], { color: color || tone }, bold && st.bold, style]} {...rest}>{children}</Text>;
}

export function Btn({ title, onPress, kind = 'main', icon, busy, disabled, style }) {
  const c = useColors();
  const look = {
    main: { bg: c.accent, fg: c.onAccent, line: c.accent },
    ghost: { bg: c.surface, fg: c.ink, line: c.line2 },
    danger: { bg: c.surface, fg: c.bad, line: c.line2 },
  }[kind];
  const off = busy || disabled;
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ disabled: !!off, busy: !!busy }} disabled={off} onPress={onPress}
      style={({ pressed }) => [st.btn, { backgroundColor: look.bg, borderColor: look.line, opacity: off ? 0.5 : pressed ? 0.8 : 1 }, style]}>
      {icon && <Icon name={icon} size={18} color={look.fg} />}
      <Text style={[st.btnText, { color: look.fg }]}>{title}</Text>
    </Pressable>
  );
}

export function LinkBtn({ title, onPress, icon, style }) {
  const c = useColors();
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [st.link, { opacity: pressed ? 0.6 : 1 }, style]}>
      {icon && <Icon name={icon} size={18} color={c.accentInk} />}
      <Text style={[st.linkText, { color: c.accentInk }]}>{title}</Text>
    </Pressable>
  );
}

export function Field({ label, hint, error, password, multiline, style, ...input }) {
  const c = useColors();
  const [show, setShow] = useState(false);
  return (
    <View style={[st.field, style]}>
      {label && <T kind="label">{label}</T>}
      <View>
        <TextInput accessibilityLabel={label || input.placeholder} placeholderTextColor={c.muted} multiline={multiline} secureTextEntry={password && !show}
          autoCapitalize={password ? 'none' : undefined} autoCorrect={password ? false : undefined}
          style={[st.input, { backgroundColor: c.surface, color: c.ink, borderColor: error ? c.bad : c.line2 }, multiline && st.area, password && st.withEye]} {...input} />
        {password && (
          <Pressable accessibilityRole="button" accessibilityLabel={show ? S.signIn.hide : S.signIn.show} onPress={() => setShow(!show)} style={st.eye}>
            <Icon name={show ? 'eye-off' : 'eye'} color={c.muted} />
          </Pressable>
        )}
      </View>
      {error ? <T kind="small" color={c.bad} accessibilityRole="alert">{error}</T> : hint ? <T kind="small">{hint}</T> : null}
    </View>
  );
}

// A dot and plain coloured words, never a filled box.
export function Status({ status, label }) {
  const c = useColors();
  const color = statusColor(c, status);
  return (
    <View style={st.status}>
      <View style={[st.dot, { backgroundColor: color }]} />
      <Text style={[st.statusText, { color }]}>{label || S.appts.status[status] || status}</Text>
    </View>
  );
}

export function Avatar({ name }) {
  const c = useColors();
  return <View style={[st.avatar, { backgroundColor: c.accentSoft }]}><Text style={[st.avatarText, { color: c.accentInk }]}>{initials(name)}</Text></View>;
}

export function Count({ n }) {
  const c = useColors();
  if (!n) return null;
  return <View accessibilityLabel={S.common.unread(n)} style={[st.count, { backgroundColor: c.accent }]}><Text style={[st.countText, { color: c.onAccent }]}>{n}</Text></View>;
}

// One line of a list, with a thin line under it.
export function Row({ icon, avatar, title, sub, right, onPress, chevron = !!onPress, bold, last, color }) {
  const c = useColors();
  return (
    <Pressable accessibilityRole={onPress ? 'button' : undefined} disabled={!onPress} onPress={onPress}
      style={({ pressed }) => [st.row, { borderBottomColor: c.line, backgroundColor: pressed ? c.soft : 'transparent' }, last && st.noLine]}>
      {icon && <View style={[st.avatar, { backgroundColor: c.accentSoft }]}><Icon name={icon} color={c.accentInk} /></View>}
      {avatar && <Avatar name={avatar} />}
      <View style={st.grow}>
        <T bold color={color || c.ink}>{title}</T>
        {sub ? <T kind="small" numberOfLines={2} bold={bold} color={bold ? c.ink : undefined}>{sub}</T> : null}
      </View>
      {right}
      {chevron && <Icon name="chevron-right" color={c.muted} />}
    </Pressable>
  );
}

export function List({ children, style }) {
  const c = useColors();
  return <View style={[st.list, { backgroundColor: c.surface, borderColor: c.line }, style]}>{children}</View>;
}

// Choices next to each other. options: [value, label]
export function Choice({ options, value, onChange, label }) {
  const c = useColors();
  return (
    <View style={st.choices} accessibilityRole="radiogroup" accessibilityLabel={label}>
      {options.map(([v, text]) => {
        const on = v === value;
        return (
          <Pressable key={v} accessibilityRole="radio" aria-checked={on} onPress={() => onChange(v)}
            style={[st.choice, { backgroundColor: on ? c.accentSoft : c.surface, borderColor: on ? c.accent : c.line2 }]}>
            <Text style={[st.choiceText, { color: on ? c.accentInk : c.text }]}>{text}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Alert({ text, tone = 'bad' }) {
  const c = useColors();
  if (!text) return null;
  const color = tone === 'warn' ? c.butterInk : tone === 'ok' ? (c.mintInk || c.ok) : c.bad;
  const bg = tone === 'warn' ? c.butter : tone === 'ok' ? (c.mint || c.soft) : c.accentSoft;
  return (
    <View accessibilityRole={tone === 'ok' ? 'text' : 'alert'} style={[st.alert, { backgroundColor: bg }]}>
      <Icon name={tone === 'ok' ? 'check' : 'info'} size={18} color={color} /><T color={color} style={st.grow}>{text}</T>
    </View>
  );
}

export function Empty({ text, action, onPress }) {
  return <View style={st.empty}><T kind="small" style={st.center}>{text}</T>{action && <LinkBtn title={action} onPress={onPress} />}</View>;
}

export function Loading() {
  const c = useColors();
  return <View style={st.empty}><ActivityIndicator color={c.accent} accessibilityLabel={S.common.loading} /></View>;
}

// Shows the spinner, the error, or the page.
export function Async({ state, children }) {
  if (state.data) return children(state.data);
  if (!state.error) return <Loading />;
  return (
    <View style={st.empty}>
      <T bold>{S.error.title}</T>
      <T kind="small" style={st.center}>{state.error.message}</T>
      <LinkBtn title={S.common.retry} onPress={state.reload} />
    </View>
  );
}

export function goBack() {
  if (router.canGoBack()) router.back(); else router.replace('/');
}

// The frame of every page: safe areas, title, the offline and paused notices, and the content.
export function Screen({ title, back, children, state, scroll = true, right, onBack = goBack }) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { user, online, queued } = useApp();
  const paused = user && user.access && user.access.state !== 'active';
  const notices = user ? (
    <>
      {!online && (
        <View accessibilityRole="alert" style={[st.offline, { backgroundColor: c.sunken }]}>
          <Icon name="wifi-off" size={15} color={c.text} />
          <T kind="small" color={c.text} style={st.grow}><T kind="small" bold color={c.ink}>{S.offline.banner}. </T>{S.offline.detail}{queued.length ? ` ${S.offline.waiting(queued.length)}` : ''}</T>
        </View>
      )}
      {paused && (
        <View accessibilityRole="alert" style={[st.offline, { backgroundColor: c.sunken }]}>
          <T kind="small" color={c.text} style={st.grow}><T kind="small" bold color={c.ink}>{S.paused.title} </T>{S.paused.text}</T>
        </View>
      )}
    </>
  ) : null;
  return (
    <View style={[st.fill, { backgroundColor: c.bg, paddingTop: insets.top }]}>
      {(title || back) && (
        <View style={st.header}>
          {back && <Pressable accessibilityRole="button" accessibilityLabel={S.common.back} onPress={onBack} style={st.backBtn}><Icon name="chevron-left" size={28} color={c.ink} /></Pressable>}
          <Text accessibilityRole="header" numberOfLines={back ? 1 : 2} style={[back ? st.h2 : st.title, st.grow, { color: c.ink }]}>{title}</Text>
          {right}
        </View>
      )}
      {notices}
      {scroll ? (
        <ScrollView style={st.fill} contentContainerStyle={[st.content, { paddingBottom: (back || !user ? insets.bottom : 0) + 28 }]}
          keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets keyboardDismissMode="interactive"
          refreshControl={state ? <RefreshControl refreshing={state.refreshing} onRefresh={state.pull} tintColor={c.accent} /> : undefined}>
          {children}
        </ScrollView>
      ) : children}
    </View>
  );
}

// The frame of the pages before signing in: the Campusly name, the form in the middle, small print at the bottom.
export function Welcome({ title, text, children, footer }) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  return (
    <View style={[st.fill, { backgroundColor: c.bg, paddingTop: insets.top }]}>
      <ScrollView style={st.fill} contentContainerStyle={[st.content, st.welcome, { paddingBottom: insets.bottom + 16 }]}
        keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets keyboardDismissMode="interactive">
        <View style={st.brand}>
          <View style={[st.mark, { backgroundColor: c.accent }]} aria-hidden><Text style={[st.markText, { color: c.onAccent }]}>C</Text></View>
          <Text style={[st.title, { color: c.ink }]}>{S.app}</Text>
        </View>
        <View style={st.welcomeForm}>
          <T kind="title" accessibilityRole="header">{title}</T>
          <T>{text}</T>
          {children}
        </View>
        <View style={st.welcomeFoot}>{footer}<ThemeChoice /></View>
      </ScrollView>
    </View>
  );
}

export function ThemeChoice() {
  const theme = useTheme();
  return (
    <>
      <T kind="label">{S.more.theme}</T>
      <Choice label={S.more.theme} value={theme} onChange={setTheme} options={S.more.themes} />
    </>
  );
}

export function Toast() {
  const { toastText } = useApp();
  const c = useColors();
  const insets = useSafeAreaInsets();
  if (!toastText) return null;
  return (
    <View pointerEvents="none" accessibilityLiveRegion="polite" accessibilityRole="alert" style={[st.toast, { top: insets.top + 8, backgroundColor: c.ink }]}>
      <Text style={[st.toastText, { color: c.bg }]}>{toastText}</Text>
    </View>
  );
}

export const st = StyleSheet.create({
  fill: { flex: 1 },
  grow: { flex: 1, minWidth: 0 },
  center: { textAlign: 'center' },
  bold: { fontWeight: '600' },
  title: { fontSize: 26, fontWeight: '700' },
  h2: { fontSize: 18, fontWeight: '700' },
  body: { fontSize: 16, lineHeight: 22 },
  small: { fontSize: 14, lineHeight: 19 },
  label: { fontSize: 15, fontWeight: '600' },
  header: { minHeight: 52, paddingHorizontal: 18, flexDirection: 'row', alignItems: 'center', gap: 4 },
  backBtn: { width: 44, height: 44, marginLeft: -12, alignItems: 'center', justifyContent: 'center' },
  content: { paddingHorizontal: 18, paddingTop: 8, gap: 16 },
  welcome: { flexGrow: 1, justifyContent: 'space-between', paddingTop: 20, gap: 28 },
  welcomeForm: { gap: 16 },
  welcomeFoot: { gap: 10 },
  quiet: { minHeight: 44, justifyContent: 'center' },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  mark: { width: 44, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  markText: { fontSize: 24, fontWeight: '800' },
  btn: { minHeight: 50, borderRadius: 12, borderWidth: 1, paddingHorizontal: 18, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  btnText: { fontSize: 16, fontWeight: '600', textAlign: 'center' },
  link: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start' },
  linkText: { fontSize: 16, fontWeight: '600' },
  field: { gap: 6 },
  input: { minHeight: 48, borderRadius: 12, borderWidth: 1, paddingHorizontal: 14, paddingVertical: 12, fontSize: 16 },
  area: { minHeight: 100, textAlignVertical: 'top' },
  withEye: { paddingRight: 52 },
  eye: { position: 'absolute', right: 2, top: 2, width: 46, height: 44, alignItems: 'center', justifyContent: 'center' },
  status: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  statusText: { fontSize: 14, fontWeight: '600' },
  avatar: { width: 42, height: 42, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontSize: 15, fontWeight: '700' },
  count: { minWidth: 22, height: 22, borderRadius: 11, paddingHorizontal: 6, alignItems: 'center', justifyContent: 'center' },
  countText: { fontSize: 12, fontWeight: '700' },
  list: { borderRadius: 14, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  row: { minHeight: 64, paddingHorizontal: 14, paddingVertical: 11, flexDirection: 'row', alignItems: 'center', gap: 12, borderBottomWidth: StyleSheet.hairlineWidth },
  noLine: { borderBottomWidth: 0 },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  choice: { minHeight: 44, borderRadius: 12, borderWidth: 1, paddingHorizontal: 14, alignItems: 'center', justifyContent: 'center' },
  choiceText: { fontSize: 15, fontWeight: '600' },
  alert: { borderRadius: 12, padding: 12, flexDirection: 'row', gap: 10 },
  empty: { paddingVertical: 28, paddingHorizontal: 12, alignItems: 'center', gap: 8 },
  offline: { marginHorizontal: 18, marginBottom: 8, borderRadius: 10, paddingVertical: 8, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', gap: 8 },
  toast: { position: 'absolute', left: 18, right: 18, borderRadius: 12, paddingVertical: 14, paddingHorizontal: 16 },
  toastText: { fontSize: 15, fontWeight: '600' },
});
