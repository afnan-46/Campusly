import { useState } from 'react';
import { Switch, View } from 'react-native';
import { Alert, Btn, Field, List, Row, Screen, T, st } from '../components/ui';
import { useApp } from '../context/AppContext';
import { api } from '../lib/api';
import { localPhone, roleLabel, subFor } from '../lib/format';
import S from '../strings';
import { useColors } from '../theme';

const A = S.account;

export default function Account() {
  const { user, setUser, toast, terms: t } = useApp();
  const c = useColors();
  const [phone, setPhone] = useState(localPhone(user && user.phone));
  const [on, setOn] = useState(user && user.phone ? !!user.smsAlerts : true);
  const [errs, setErrs] = useState({});
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  if (!user) return null;

  async function save() {
    setBusy(true);
    setErr('');
    setErrs({});
    try {
      const d = await api('/auth/me', { method: 'PATCH', body: phone.trim() ? { phone, smsAlerts: on } : { phone: '' } });
      setUser(d.user);
      setPhone(localPhone(d.user.phone));
      toast(A.saved);
    } catch (e) { setErrs(e.fields); if (!e.fields.phone) setErr(e.message); } finally { setBusy(false); }
  }
  const facts = [[A.name, user.name], [A.email, user.email], [A.role, roleLabel(user.role, t)], [A.details, subFor(user)], [A.institution, user.institution && user.institution.name]].filter((x) => x[1]);
  return (
    <Screen back title={A.title}>
      <List>{facts.map(([k, v], i) => <Row key={k} title={v} sub={k} last={i === facts.length - 1} />)}</List>
      <T kind="h2">{A.sms}</T>
      <T kind="small">{A.smsText}</T>
      <Field label={A.phone} placeholder={A.phoneHint} keyboardType="phone-pad" textContentType="telephoneNumber" value={phone} onChangeText={setPhone} error={errs.phone} />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <T style={st.grow}>{A.smsOn}</T>
        <Switch accessibilityLabel={A.smsOn} disabled={!phone.trim()} value={on} onValueChange={setOn} trackColor={{ true: c.accent }} />
      </View>
      <Alert text={err} />
      <Btn title={busy ? S.common.saving : A.save} busy={busy} onPress={save} />
    </Screen>
  );
}
