import { useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { Alert, Async, Btn, Empty, Field, List, Screen, Status, T, st } from '../../components/ui';
import { useApp } from '../../context/AppContext';
import { api, fileUrl } from '../../lib/api';
import { age, fmtStamp } from '../../lib/format';
import { useApi } from '../../lib/useApi';
import S from '../../strings';
import { useColors } from '../../theme';

const R = S.report;
const STEPS = S.reports.steps;

// The four steps, with a filled line up to where the report is now.
function Track({ status }) {
  const c = useColors();
  const now = STEPS.indexOf(status);
  return (
    <View style={s.track} accessible accessibilityLabel={status}>
      {STEPS.map((x, i) => (
        <View key={x} style={s.step}>
          <View style={[s.bar, { backgroundColor: i <= now ? c.accent : c.line2 }]} />
          <T kind="small" numberOfLines={1} adjustsFontSizeToFit bold={i === now} color={i === now ? c.ink : c.muted} style={s.stepText}>{x}</T>
        </View>
      ))}
    </View>
  );
}

function History({ items }) {
  const c = useColors();
  return (
    <List>
      {items.map((h, i) => (
        <View key={`${h.at}-${i}`} style={[s.event, { borderBottomColor: c.line }, i === items.length - 1 && st.noLine]}>
          <T bold color={c.ink}>{R.kinds[h.kind] || h.status}</T>
          <T kind="small">{fmtStamp(h.at)}{h.by ? ` ${R.byLine(h.by)}` : ''}</T>
          {h.note ? <T>{h.note}</T> : null}
        </View>
      ))}
    </List>
  );
}

function Details({ r, staff, onChanged }) {
  const { toast } = useApp();
  const c = useColors();
  const [text, setText] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  async function post(path, body, done) {
    setBusy(true);
    setErr('');
    try {
      const d = await api(`/reports/${r.id}/${path}`, { method: 'POST', body });
      setText('');
      toast(done(d.report || r));
      await onChanged();
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  }
  const withText = (path, empty, done, body) => () => { if (text.trim()) post(path, body || { note: text }, done); else setErr(empty); };

  const next = STEPS[STEPS.indexOf(r.status) + 1];
  const facts = [[R.type, r.category], [R.where, r.location], [R.office, r.dept], [R.priority, S.reportForm.priorities[r.priority] || r.priority],
    staff && [R.by, r.reporterName], [R.filed, S.time.dateTime(fmtStamp(r.createdAt), age(r.createdAt))]].filter(Boolean);
  return (
    <>
      <View style={s.head}><T kind="h2">{r.title}</T><Status status={r.status} /></View>
      <Track status={r.status} />
      <T>{r.description}</T>
      {r.photo && <Image source={{ uri: fileUrl(r.photo.url) }} accessibilityLabel={R.photo(r.photo.name)} style={[s.photo, { backgroundColor: c.sunken }]} />}
      <View style={s.facts}>{facts.map(([k, v]) => <View key={k} style={s.fact}><T kind="small" style={s.key}>{k}</T><T kind="small" color={c.ink} style={st.grow}>{v}</T></View>)}</View>
      {!staff && r.anonymous && <T kind="small">{R.anonymous}</T>}

      {staff && (
        <>
          <Field label={R.message} placeholder={R.messageHint} multiline value={text} onChangeText={setText} />
          <Alert text={err} />
          {next && <Btn icon="check" title={R.next[next]} busy={busy} onPress={() => post('advance', { note: text }, (x) => R.advanced(x.id, x.status))} />}
          <Btn kind="ghost" icon="send" title={R.sendOnly} busy={busy} onPress={withText('message', R.messageEmpty, () => R.messageSent)} />
        </>
      )}
      {!staff && r.status !== 'Resolved' && (
        <>
          <Field label={R.add} placeholder={R.addHint} multiline value={text} onChangeText={setText} />
          <Alert text={err} />
          <Btn kind="ghost" title={R.addButton} busy={busy} onPress={withText('comment', R.addEmpty, (x) => R.added(x.id))} />
        </>
      )}
      {!staff && r.canRate && (
        <>
          <T kind="h2">{S.rate.title}</T>
          <Field label={S.rate.wrong} placeholder={S.rate.wrongHint} multiline value={text} onChangeText={setText} />
          <Alert text={err} />
          <Btn icon="thumbs-up" title={S.rate.yes} busy={busy} onPress={() => post('rate', { good: true }, () => S.rate.thanks)} />
          <Btn kind="ghost" icon="thumbs-down" title={S.rate.no} busy={busy} onPress={withText('rate', S.rate.wrongEmpty, (x) => R.reopened(x.id), { good: false, comment: text })} />
        </>
      )}
      {!staff && r.status === 'Resolved' && !r.canRate && r.closed && <T kind="small">{S.rate.closed(r.closed.reason)}</T>}
      {!staff && r.status === 'Resolved' && !r.canRate && !r.closed && !r.rating && (
        <>
          <Alert text={err} />
          <Btn kind="ghost" title={R.reopen} busy={busy} onPress={() => post('reopen', {}, (x) => R.reopened(x.id))} />
        </>
      )}
      <T kind="h2">{R.history}</T>
      <History items={r.history} />
    </>
  );
}

export default function Report() {
  const { id } = useLocalSearchParams();
  const { user } = useApp();
  const staff = !!user && user.role === 'staff';
  // Own reports come from the list, which is already saved for reading offline.
  const state = useApi(staff ? `/reports/${id}` : '/reports/mine');
  if (!user) return null;
  return (
    <Screen back title={id} state={state}>
      <Async state={state}>
        {(d) => {
          const r = staff ? d.report : d.reports.find((x) => x.id === id);
          return r ? <Details r={r} staff={staff} onChanged={state.reload} /> : <Empty text={R.missing} />;
        }}
      </Async>
    </Screen>
  );
}

const s = StyleSheet.create({
  head: { gap: 6 },
  track: { flexDirection: 'row', gap: 6 },
  step: { flex: 1, gap: 6 },
  bar: { height: 5, borderRadius: 3 },
  stepText: { fontSize: 11, lineHeight: 16 },
  photo: { width: '100%', height: 220, borderRadius: 12, resizeMode: 'cover' },
  facts: { gap: 6 },
  fact: { flexDirection: 'row', gap: 10 },
  key: { width: 92 },
  event: { padding: 14, gap: 2, borderBottomWidth: StyleSheet.hairlineWidth },
});
