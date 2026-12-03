import { useState } from 'react';
import { Image, StyleSheet, Switch, View } from 'react-native';
import { router } from 'expo-router';
import { Alert, Btn, Choice, Field, LinkBtn, Loading, Screen, T, st } from '../components/ui';
import { useApp } from '../context/AppContext';
import { api } from '../lib/api';
import { photoFile, pickPhoto } from '../lib/photo';
import { useApi } from '../lib/useApi';
import S from '../strings';
import { useColors } from '../theme';

const F = S.reportForm;
const BLANK = { category: null, title: '', location: '', description: '', priority: 'Normal', anonymous: false };
const SENSITIVE = ['Safety incident', 'Misconduct or bullying'];

export default function ReportNew() {
  const { user, toast, queue } = useApp();
  const c = useColors();
  const meta = useApi(`/meta?institution=${user && user.institution ? user.institution.id : ''}`);
  const [d, setD] = useState(BLANK);
  const [photo, setPhoto] = useState(null);
  const [errs, setErrs] = useState({});
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k, v) => { setD((x) => ({ ...x, [k]: v })); setErrs((x) => ({ ...x, [k]: undefined })); };

  function pickCategory(name) {
    set('category', name);
    if (name === 'Safety incident' && d.priority === 'Normal') set('priority', 'Urgent');
  }
  async function addPhoto(fromCamera) {
    setErrs((x) => ({ ...x, photo: undefined }));
    try {
      const p = await pickPhoto(fromCamera);
      if (p === 'denied') setErrs((x) => ({ ...x, photo: F.noCamera }));
      else if (p) setPhoto(p);
    } catch { setErrs((x) => ({ ...x, photo: F.photoFailed })); }
  }

  async function submit() {
    // Quick checks here; the server checks again.
    const v = {};
    if (!d.category) v.category = F.errCategory;
    if (d.title.trim().length < 6) v.title = F.errTitle;
    if (!d.location.trim()) v.location = F.errPlace;
    if (d.description.trim().length < 15) v.description = F.errText;
    setErrs(v);
    setErr(Object.keys(v).length ? F.checkAbove : '');
    if (Object.keys(v).length) return;
    setBusy(true);
    try {
      let send = { body: d };
      if (photo) {
        const form = new FormData();
        Object.entries(d).forEach(([k, val]) => form.append(k, String(val)));
        form.append('photo', photoFile(photo));
        send = { form };
      }
      const { report } = await api('/reports', { method: 'POST', ...send });
      toast(F.sent(report.id, report.dept));
      router.dismissTo('/reports');
    } catch (e) {
      if (e.status === 0) {
        if (await queue('/reports', d)) {
          toast(photo ? F.savedNoPhoto : F.saved);
          router.dismissTo('/reports');
        }
      } else {
        setErrs(e.fields || {});
        setErr(e.message);
      }
    } finally { setBusy(false); }
  }

  if (!user) return null;
  if (!meta.data) return <Screen back title={F.title}>{meta.error ? <Alert text={F.noMeta} /> : <Loading />}</Screen>;
  const cat = meta.data.categories.find((x) => x.name === d.category);
  return (
    <Screen back title={F.title}>
      <T kind="h2">{F.category}</T>
      <Choice label={F.category} value={d.category} onChange={pickCategory} options={meta.data.categories.map((x) => [x.name, x.name])} />
      {errs.category && <T kind="small" color={c.bad}>{errs.category}</T>}
      {cat && <T kind="small">{F.routed(cat.dept)}</T>}
      <Alert tone="warn" text={SENSITIVE.includes(d.category) ? F.danger : ''} />

      <Field label={F.short} placeholder={F.shortHint} maxLength={90} value={d.title} onChangeText={(x) => set('title', x)} error={errs.title} />
      <Field label={F.place} placeholder={F.placeHint} maxLength={80} value={d.location} onChangeText={(x) => set('location', x)} error={errs.location} />
      <Field label={F.text} placeholder={F.textHint} maxLength={2000} multiline value={d.description} onChangeText={(x) => set('description', x)} error={errs.description} />

      <T kind="label">{F.priority}</T>
      <Choice label={F.priority} value={d.priority} onChange={(x) => set('priority', x)} options={Object.entries(F.priorities)} />

      <T kind="label">{F.photo}</T>
      {photo ? (
        <View>
          <Image source={{ uri: photo.uri }} accessibilityLabel={F.photoLabel} style={[s.photo, { backgroundColor: c.sunken }]} />
          <LinkBtn title={F.remove} onPress={() => setPhoto(null)} />
        </View>
      ) : (
        <View style={s.two}>
          <Btn kind="ghost" icon="camera" title={F.camera} onPress={() => addPhoto(true)} style={s.half} />
          <Btn kind="ghost" icon="image" title={F.library} onPress={() => addPhoto(false)} style={s.half} />
        </View>
      )}
      {errs.photo && <T kind="small" color={c.bad}>{errs.photo}</T>}

      <View style={s.switch}>
        <View style={st.grow}><T kind="label">{F.anonymous}</T><T kind="small">{F.anonymousHint}</T></View>
        <Switch accessibilityLabel={F.anonymous} value={d.anonymous} onValueChange={(x) => set('anonymous', x)} trackColor={{ true: c.accent }} />
      </View>
      <Alert text={err} />
      <Btn icon="send" title={busy ? F.sending : F.send} busy={busy} onPress={submit} />
    </Screen>
  );
}

const s = StyleSheet.create({
  photo: { width: '100%', height: 200, borderRadius: 12, resizeMode: 'cover' },
  two: { flexDirection: 'row', gap: 10 },
  half: { flex: 1, paddingHorizontal: 8 },
  switch: { flexDirection: 'row', alignItems: 'center', gap: 12 },
});
