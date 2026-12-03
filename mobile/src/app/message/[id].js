import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, FlatList, KeyboardAvoidingView, Platform, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Async, Icon, Screen, T, st } from '../../components/ui';
import { MESSAGES_KEPT, MESSAGE_MAX } from '../../config';
import { useApp } from '../../context/AppContext';
import { api, cachePut } from '../../lib/api';
import { fmtStamp } from '../../lib/format';
import { usePoll } from '../../lib/usePoll';
import S from '../../strings';
import { useColors } from '../../theme';

const newClientId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}${Math.random().toString(36).slice(2)}`.slice(0, 60);

export default function Thread() {
  const { id } = useLocalSearchParams();
  const { user, queued, queue, refreshChat, liveTick } = useApp();
  const c = useColors();
  const insets = useSafeAreaInsets();
  const [info, setInfo] = useState(null);
  const [list, setList] = useState([]);
  const [error, setError] = useState(null);
  const [text, setText] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const all = useRef([]);
  const cursor = useRef(''); // time of the newest message that came from polling, not from sending
  const clientId = useRef('');
  const me = user ? user.id : null;

  const merge = useCallback((more) => {
    const known = new Set(all.current.map((m) => m.id));
    const fresh = more.filter((m) => !known.has(m.id));
    if (!fresh.length) return;
    all.current = [...all.current, ...fresh].sort((a, b) => a.createdAt.localeCompare(b.createdAt)).slice(-MESSAGES_KEPT);
    setList(all.current);
  }, []);

  const load = useCallback(async () => {
    const path = `/messages/${id}`;
    try {
      const d = await api(cursor.current ? `${path}?after=${encodeURIComponent(cursor.current)}` : path);
      if (d.messages.length) cursor.current = d.messages[d.messages.length - 1].createdAt;
      merge(d.messages);
      setInfo(d);
      setError(null);
      cachePut(path, { ...d, messages: all.current }); // the whole conversation stays readable offline
      if (d.messages.some((m) => m.fromId === id && !m.readAt) && AppState.currentState === 'active') {
        await api(`${path}/read`, { method: 'POST' }).catch(() => {}); // a paused institution can read but not mark as read
        refreshChat();
      }
    } catch (e) { setError(e); }
  }, [id, merge, refreshChat]);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  useEffect(() => { if (liveTick) load(); }, [liveTick, load]);
  usePoll(load);

  async function send() {
    const t = text.trim();
    if (!t || busy) return;
    if (!clientId.current) clientId.current = newClientId(); // kept for a retry, so it is never delivered twice
    const body = { to: id, text: t, clientId: clientId.current };
    setBusy(true);
    setErr('');
    try {
      merge([(await api('/messages', { method: 'POST', body })).message]);
    } catch (e) {
      if (e.status !== 0) { setErr(e.message); setBusy(false); return; }
      if (!(await queue('/messages', body))) { setBusy(false); return; }
    }
    setBusy(false);
    clientId.current = '';
    setText('');
  }

  const waiting = queued.filter((i) => i.path === '/messages' && i.body.to === id && !list.some((m) => m.clientId === i.body.clientId))
    .map((i) => ({ id: i.key, fromId: me, text: i.body.text, waiting: true }));
  const shown = [...list, ...waiting].reverse(); // the list is upside down, so the newest message is always in view

  const bubble = ({ item: m }) => {
    const mine = m.fromId === me;
    return (
      <View style={[s.msg, mine ? s.mine : s.theirs, { backgroundColor: mine ? c.accentSoft : c.surface, borderColor: mine ? c.accentSoft : c.line }]}>
        <T color={c.ink}>{m.text}</T>
        <T kind="small" color={mine ? c.text : c.muted} style={s.time}>{m.waiting ? S.messages.waiting : fmtStamp(m.createdAt)}</T>
      </View>
    );
  };

  if (!user) return null;
  return (
    <KeyboardAvoidingView style={[st.fill, { backgroundColor: c.bg }]} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Screen back scroll={false} title={info ? info.person.name : S.messages.title}>
        {info ? (
          <>
            <T kind="small" style={s.sub}>{info.person.sub}</T>
            {shown.length
              ? <FlatList inverted style={st.fill} contentContainerStyle={s.list} data={shown} keyExtractor={(m) => m.id} renderItem={bubble} keyboardDismissMode="interactive" keyboardShouldPersistTaps="handled" />
              : <View style={st.fill}><T kind="small" style={s.none}>{S.messages.empty}</T></View>}
            <View style={[s.bottom, { borderTopColor: c.line, backgroundColor: c.surface, paddingBottom: Math.max(insets.bottom, 10) }]}>
              {err ? <T kind="small" color={c.bad} accessibilityRole="alert">{err}</T> : null}
              {info.canSend ? (
                <View style={s.form}>
                  <TextInput multiline maxLength={MESSAGE_MAX} value={text} onChangeText={(x) => { setText(x); clientId.current = ''; }} accessibilityLabel={S.messages.write}
                    placeholder={S.messages.write} placeholderTextColor={c.muted} style={[s.input, { color: c.ink, backgroundColor: c.surface, borderColor: c.line2 }]} />
                  <Pressable accessibilityRole="button" accessibilityLabel={S.messages.send} disabled={busy || !text.trim()} onPress={send}
                    style={[s.send, { backgroundColor: c.accent, opacity: busy || !text.trim() ? 0.5 : 1 }]}><Icon name="send" color={c.onAccent} /></Pressable>
                </View>
              ) : <T kind="small">{info.reason}</T>}
            </View>
          </>
        ) : <Async state={{ data: null, error, reload: load }} />}
      </Screen>
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  sub: { paddingHorizontal: 18, paddingBottom: 6 },
  list: { paddingHorizontal: 18, paddingVertical: 12, gap: 8 },
  none: { textAlign: 'center', marginTop: 40 },
  msg: { maxWidth: '82%', borderRadius: 14, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: 13, paddingVertical: 9 },
  mine: { alignSelf: 'flex-end' },
  theirs: { alignSelf: 'flex-start' },
  time: { fontSize: 12, lineHeight: 16 },
  bottom: { borderTopWidth: StyleSheet.hairlineWidth, paddingHorizontal: 14, paddingTop: 10, gap: 6 },
  form: { flexDirection: 'row', alignItems: 'flex-end', gap: 10 },
  input: { flex: 1, minHeight: 46, maxHeight: 130, borderRadius: 12, borderWidth: 1, paddingHorizontal: 14, paddingTop: 12, paddingBottom: 12, fontSize: 16 },
  send: { width: 46, height: 46, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
});
