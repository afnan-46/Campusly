import { useState } from 'react';
import { Pressable, View } from 'react-native';
import AddressForm from '../components/AddressForm';
import { Alert, Btn, Field, List, Row, Screen, T, Welcome, st } from '../components/ui';
import { useApp } from '../context/AppContext';
import { api } from '../lib/api';
import S from '../strings';

// Two steps like the website: who are you, then your password. The server finds the institution.
export default function SignIn() {
  const { login, server, changeServer, toast } = useApp();
  const [step, setStep] = useState('id'); // id | pick | pw | admin | server
  const [id, setId] = useState('');
  const [pw, setPw] = useState('');
  const [matches, setMatches] = useState([]);
  const [who, setWho] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  async function lookup() {
    if (id.trim().length < 3) { setErr(S.signIn.idShort); return; }
    setBusy(true);
    setErr('');
    try {
      const d = await api('/auth/lookup', { method: 'POST', body: { identifier: id.trim() } });
      if (!d.matches.length) { setStep('admin'); return; }
      setMatches(d.matches);
      if (d.matches.length === 1) choose(d.matches[0]); else setStep('pick');
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  }
  function choose(m) {
    setWho(m);
    setPw('');
    setErr('');
    setStep(m.role === 'admin' ? 'admin' : 'pw');
  }
  async function signIn() {
    if (!pw) { setErr(S.signIn.passwordMissing); return; }
    setBusy(true);
    setErr('');
    try {
      const d = await api('/auth/login', { method: 'POST', body: { institutionId: who.institution.id, identifier: id.trim(), password: pw } });
      await login(d.token, d.user);
    } catch (e) { setErr(e.message); setBusy(false); }
  }
  const restart = () => { setStep('id'); setWho(null); setErr(''); setPw(''); };

  if (step === 'server') {
    return (
      <Screen title={S.server.title} back onBack={restart}>
        <AddressForm initial={server} onSave={async (a) => { await changeServer(a); toast(S.server.changed); restart(); }} />
      </Screen>
    );
  }
  if (step === 'admin') {
    return (
      <Screen title={S.app} back onBack={restart}>
        <T kind="h2">{S.adminNotice.title}</T>
        <T>{S.adminNotice.text}</T>
      </Screen>
    );
  }
  if (step === 'pick') {
    return (
      <Screen title={S.signIn.pickTitle} back onBack={restart}>
        <T>{S.signIn.pickText(id.trim())}</T>
        <List>{matches.map((m, i) => (
          <Row key={`${m.institution.id}-${m.role}`} avatar={m.institution.name} title={m.institution.name} sub={m.roleLabel} last={i === matches.length - 1} onPress={() => choose(m)} />
        ))}</List>
      </Screen>
    );
  }
  if (step === 'pw') {
    return (
      <Screen title={S.signIn.welcome} back onBack={restart}>
        <List><Row avatar={who.institution.name} title={who.institution.name} sub={`${who.roleLabel}, ${id.trim()}`} last /></List>
        {who.status === 'pending' && <Alert tone="warn" text={S.signIn.pending} />}
        <Field password autoFocus label={S.signIn.password} value={pw} onChangeText={setPw} textContentType="password" returnKeyType="go" onSubmitEditing={signIn} />
        <Alert text={err} />
        <Btn title={busy ? S.signIn.busy : S.signIn.button} busy={busy} onPress={signIn} />
        <T kind="small">{S.signIn.forgot}</T>
      </Screen>
    );
  }
  return (
    <Welcome title={S.signIn.title} text={S.signIn.text} footer={(
      <View>
        <T kind="small">{S.signIn.connectedTo(server)}</T>
        <Pressable accessibilityRole="button" style={st.quiet} onPress={() => { setErr(''); setStep('server'); }}><T kind="small" bold>{S.signIn.changeServer}</T></Pressable>
      </View>
    )}>
      <Field label={S.signIn.idLabel} placeholder={S.signIn.idPlaceholder} value={id} onChangeText={setId} autoCapitalize="none" autoCorrect={false} spellCheck={false}
        textContentType="username" returnKeyType="next" onSubmitEditing={lookup} />
      <Alert text={err} />
      <Btn title={busy ? S.signIn.looking : S.signIn.continue} busy={busy} onPress={lookup} />
    </Welcome>
  );
}
