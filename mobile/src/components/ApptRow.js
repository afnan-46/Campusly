import { useState } from 'react';
import { Alert as Ask, Linking, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { useApp } from '../context/AppContext';
import { api } from '../lib/api';
import { apptLabel, fmtWhen } from '../lib/format';
import S from '../strings';
import { useColors } from '../theme';
import { Btn, Field, Status, T } from './ui';

// The same Google Calendar link as the website: a 20-minute event in campus time.
function calendarLink(a, t, them) {
  const p2 = (n) => String(n).padStart(2, '0');
  const start = `${a.date.replace(/-/g, '')}T${a.time.replace(':', '')}00`;
  const [h, m] = a.time.split(':').map(Number);
  const endMin = h * 60 + m + 20;
  const end = `${a.date.replace(/-/g, '')}T${p2(Math.floor(endMin / 60))}${p2(endMin % 60)}00`;
  const q = [['action', 'TEMPLATE'], ['text', `${apptLabel(a, t)} with ${them}`], ['dates', `${start}/${end}`], ['ctz', 'Asia/Dhaka'],
    ['details', a.agenda || ''], ['location', a.mode === 'Online' ? 'Online' : (a.facultyRoom || '')]].map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');
  return `https://calendar.google.com/calendar/render?${q}`;
}

// One appointment, with the same sentences and buttons as the website.
export default function ApptRow({ a, last, onChanged }) {
  const { user, terms: t, toast } = useApp();
  const c = useColors();
  const [form, setForm] = useState(null); // 'decline' | 'complete'
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const student = user.role === 'student';
  const them = student ? a.facultyName : a.studentName;
  const lines = S.appts.lines[student ? 'student' : 'faculty'];
  const line = (a.past && lines[`${a.status}Past`]) || lines[a.status];

  async function act(path, body, done) {
    setBusy(true);
    try {
      await api(`/appointments/${a.id}/${path}`, { method: 'PATCH', body: body || {} });
      setForm(null);
      setNote('');
      toast(done);
    } catch (e) { toast(e.message); }
    setBusy(false);
    onChanged();
  }
  const cancel = () => Ask.alert(S.appts.cancelAsk, S.appts.cancelAskText(them, fmtWhen(a)), [
    { text: S.appts.cancelNo, style: 'cancel' },
    { text: S.appts.cancelYes, style: 'destructive', onPress: () => act('cancel', null, S.appts.cancelled) },
  ]);
  function again() {
    const params = { agenda: a.agenda || '', mode: a.mode };
    if (a.type === 'Course' && a.course) router.push({ pathname: '/book-course', params: { ...params, course: a.course } });
    else router.push({ pathname: '/book-advisor', params });
  }

  const open = !a.past && (a.status === 'Pending' || a.status === 'Confirmed');
  return (
    <View style={[s.row, { borderBottomColor: c.line }, last && s.last]}>
      <View style={s.top}>
        <T bold color={c.ink} style={s.name}>{them}</T>
        <Status status={a.status} />
      </View>
      <T>{fmtWhen(a)}</T>
      <T kind="small">{[apptLabel(a, t), a.mode === 'Online' ? S.appts.online : a.facultyRoom, !student && a.sid].filter(Boolean).join(', ')}</T>
      <T kind="small">{line ? line(them) : ''}</T>
      {a.agenda ? <T kind="small" color={c.text}>{a.agenda}</T> : null}
      {a.note ? <T kind="small" color={c.text}><T kind="small" bold color={c.ink}>{S.appts.note(student ? a.facultyName : S.appts.yourNote)}</T>{a.note}</T> : null}

      {open && <Btn kind="ghost" icon="calendar" title={S.calendar} onPress={() => Linking.openURL(calendarLink(a, t, them)).catch(() => {})} style={s.gap} />}
      {student && open && <Btn kind="danger" title={S.appts.cancel} busy={busy} onPress={cancel} style={s.gap} />}
      {student && ['Cancelled', 'Declined', 'No-show'].includes(a.status) && <Btn kind="ghost" title={S.appts.reschedule} onPress={again} style={s.gap} />}

      {!student && a.status === 'Pending' && !a.past && !form && (
        <View style={s.acts}>
          <Btn title={S.appts.accept} busy={busy} onPress={() => act('accept', null, S.appts.accepted(them))} style={s.half} />
          <Btn kind="ghost" title={S.appts.decline} disabled={busy} onPress={() => setForm('decline')} style={s.half} />
        </View>
      )}
      {!student && a.status === 'Confirmed' && a.past && !form && (
        <View style={s.acts}>
          <Btn title={S.appts.complete} disabled={busy} onPress={() => setForm('complete')} style={s.half} />
          <Btn kind="ghost" title={S.appts.noShow} busy={busy} onPress={() => act('no-show', null, S.appts.noShowDone)} style={s.half} />
        </View>
      )}
      {form && (
        <View style={s.form}>
          <Field autoFocus value={note} onChangeText={setNote} placeholder={form === 'decline' ? S.appts.declineReason : S.appts.completeNote} />
          <View style={s.acts}>
            <Btn title={form === 'decline' ? S.appts.declineSend : S.appts.completeSend} busy={busy} style={s.half}
              onPress={() => act(form, { note }, form === 'decline' ? S.appts.declined(them) : S.appts.completed)} />
            <Btn kind="ghost" title={S.appts.keep} onPress={() => setForm(null)} style={s.half} />
          </View>
        </View>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  row: { padding: 14, gap: 4, borderBottomWidth: StyleSheet.hairlineWidth },
  last: { borderBottomWidth: 0 },
  top: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  name: { flex: 1 },
  gap: { marginTop: 8 },
  acts: { flexDirection: 'row', gap: 10, marginTop: 8 },
  half: { flex: 1, paddingHorizontal: 8 },
  form: { marginTop: 8 },
});
