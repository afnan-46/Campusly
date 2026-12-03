import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useApp } from '../context/AppContext';
import { api } from '../lib/api';
import { fmtDate, fmtTime, parseYmd } from '../lib/format';
import S from '../strings';
import { useColors } from '../theme';
import { Alert, Btn, Choice, Field, T } from './ui';

// Day, time, way of meeting, agenda. `f` is a teacher with `days` from the API.
export default function Booking({ f, type, course, onRefresh }) {
  const { toast } = useApp();
  const c = useColors();
  const keep = useLocalSearchParams(); // agenda and mode are kept when picking a new time
  const [chosenDay, setChosenDay] = useState(null);
  const [chosenTime, setChosenTime] = useState(null);
  const [mode, setMode] = useState(keep.mode || 'In person');
  const [agenda, setAgenda] = useState(keep.agenda || '');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  // The first day with a free slot, until the person picks one.
  const day = f.days.find((x) => x.date === chosenDay) || f.days.find((x) => x.free > 0) || f.days[0];
  const slots = day ? day.slots : [];
  const time = slots.some((x) => x.time === chosenTime && !x.taken) ? chosenTime : null;

  async function book() {
    if (agenda.trim().length < 5) { setErr(S.booking.agendaShort); return; }
    setBusy(true);
    setErr('');
    try {
      await api('/appointments', { method: 'POST', body: { facultyId: f.id, type, course, date: day.date, time, mode, agenda } });
      toast(S.booking.sent(f.name));
      router.dismissTo('/appointments');
    } catch (e) {
      setErr(e.message);
      if (e.status === 409) { setChosenTime(null); onRefresh(); }
    } finally { setBusy(false); }
  }

  const box = (on, off) => ({ backgroundColor: on ? c.accentSoft : c.surface, borderColor: on ? c.accent : c.line2, opacity: off ? 0.45 : 1 });
  return (
    <View style={s.all}>
      <T kind="h2">{S.booking.day}</T>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.bleed} contentContainerStyle={s.days} keyboardShouldPersistTaps="handled">
        {f.days.map((x) => {
          const d = parseYmd(x.date);
          const on = day && day.date === x.date;
          const left = x.total ? (x.free ? S.booking.free(x.free) : S.booking.full) : S.booking.noHours;
          return (
            <Pressable key={x.date} accessibilityRole="button" accessibilityLabel={`${fmtDate(x.date)}, ${left}`} accessibilityState={{ selected: on, disabled: !x.total }}
              disabled={!x.total} onPress={() => { setChosenDay(x.date); setChosenTime(null); setErr(''); }} style={[s.day, box(on, !x.total)]}>
              <Text style={[s.tiny, { color: c.muted }]}>{S.days[d.getDay()]}</Text>
              <Text style={[s.num, { color: on ? c.accentInk : c.ink }]}>{d.getDate()}</Text>
              <Text style={[s.tiny, { color: c.muted }]}>{left}</Text>
            </Pressable>
          );
        })}
      </ScrollView>

      <T kind="h2">{S.booking.time}</T>
      {slots.length ? (
        <View style={s.slots}>
          {slots.map((x) => (
            <Pressable key={x.time} accessibilityRole="button" accessibilityLabel={x.taken ? S.booking.taken(fmtTime(x.time)) : fmtTime(x.time)}
              accessibilityState={{ selected: time === x.time, disabled: x.taken }} disabled={x.taken} onPress={() => { setChosenTime(x.time); setErr(''); }}
              style={[s.slot, box(time === x.time, x.taken)]}>
              <Text style={[s.slotText, { color: time === x.time ? c.accentInk : c.ink }, x.taken && s.taken]}>{fmtTime(x.time)}</Text>
            </Pressable>
          ))}
        </View>
      ) : <T kind="small">{S.booking.noSlots}</T>}

      <T kind="h2">{S.booking.mode}</T>
      <Choice label={S.booking.mode} value={mode} onChange={setMode} options={Object.entries(S.booking.modes)} />

      <T kind="h2">{S.booking.agenda}</T>
      <Field accessibilityLabel={S.booking.agenda} multiline maxLength={600} value={agenda} onChangeText={setAgenda}
        placeholder={type === 'Advising' ? S.booking.agendaAdvisor : S.booking.agendaCourse} />

      <Alert text={err} />
      <T kind={time ? 'body' : 'small'}>{time ? S.booking.summary(S.time.dateTime(fmtDate(day.date), fmtTime(time)), f.name, S.booking.modes[mode]) : S.booking.choose}</T>
      <Btn title={busy ? S.booking.sending : S.booking.send} icon="send" busy={busy} disabled={!time} onPress={book} />
    </View>
  );
}

const s = StyleSheet.create({
  all: { gap: 12 },
  bleed: { marginHorizontal: -18 },
  days: { paddingHorizontal: 18, gap: 8 },
  day: { width: 76, minHeight: 78, borderRadius: 12, borderWidth: 1, alignItems: 'center', justifyContent: 'center', gap: 2, paddingVertical: 6 },
  num: { fontSize: 20, fontWeight: '700' },
  tiny: { fontSize: 12, textAlign: 'center' },
  slots: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  slot: { minWidth: 98, minHeight: 46, borderRadius: 12, borderWidth: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10 },
  slotText: { fontSize: 15, fontWeight: '600' },
  taken: { textDecorationLine: 'line-through' },
});
