import { useState } from 'react';
import { Pressable, View } from 'react-native';
import AddressForm from '../components/AddressForm';
import { Alert, Btn, Field, List, Row, Screen, T, Welcome, st } from '../components/ui';
import { useApp } from '../context/AppContext';
import { api, deviceKey } from '../lib/api';
import S from '../strings';

// Two steps like the website: who are you, then your password. The server finds the institution.
export default function SignIn() {
  const { login, server, changeServer, toast } = useApp();
  const [step, setStep] = useState('id'); // id | pick | pw | code | email | reset | admin | server
  const [ch, setCh] = useState(null); // email-code step from the server
  const [code, setCode] = useState('');
  const [email, setEmail] = useState('');
  const [pw2, setPw2] = useState('');
  const [sent, setSent] = useState(null);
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
    setStep(m.role === 'admin' ? 'admin' : m.setup ? 'reset' : 'pw');
  }
  // The server signs in, or asks for an email code (or an email first).
  async function handle(d) {
    if (d.token) { await login(d.token, d.user); return; }
    setCh(d); setCode(''); setStep(d.step === 'email' ? 'email' : 'code'); setBusy(false);
  }
  async function run(fn) {
    setBusy(true); setErr('');
    try { await fn(); } catch (e) { setErr((e.fields && Object.values(e.fields)[0]) || e.message); } finally { setBusy(false); }
  }
  const verify = () => (code.length !== 6 ? setErr(S.signIn.codeShort) : run(async () => handle(await api('/auth/otp/verify', { method: 'POST', body: { challenge: ch.challenge, code, deviceKey: await deviceKey() } }))));
  const resend = () => run(async () => setCh({ ...ch, ...(await api('/auth/otp/resend', { method: 'POST', body: { challenge: ch.challenge } })) }));
  const addEmail = () => run(async () => handle(await api('/auth/otp/email', { method: 'POST', body: { challenge: ch.challenge, email: email.trim() } })));
  const sendReset = () => run(async () => setSent(await api('/auth/code/send', { method: 'POST', body: { institutionId: who.institution.id, identifier: id.trim() } })));
  function saveReset() {
    if (code.length !== 6) { setErr(S.signIn.codeShort); return; }
    if (pw.length < 8) { setErr(S.password.short); return; }
    if (pw !== pw2) { setErr(S.password.mismatch); return; }
    run(async () => handle(await api('/auth/code/reset', { method: 'POST', body: { institutionId: who.institution.id, identifier: id.trim(), code, password: pw, deviceKey: await deviceKey() } })));
  }
  async function signIn() {
    if (!pw) { setErr(S.signIn.passwordMissing); return; }
    setBusy(true);
    setErr('');
    try {
      await handle(await api('/auth/login', { method: 'POST', body: { institutionId: who.institution.id, identifier: id.trim(), password: pw, deviceKey: await deviceKey() } }));
    } catch (e) { setErr(e.message); setBusy(false); }
  }
  const restart = () => { setStep('id'); setWho(null); setErr(''); setPw(''); setPw2(''); setCode(''); setCh(null); setSent(null); };

  if (step === 'code' && ch) {
    return (
      <Screen title={S.signIn.codeTitle} back onBack={() => setStep('pw')}>
        <T>{ch.reason === 'device' ? S.signIn.codeDevice : S.signIn.codeVerify}</T>
        <Field autoFocus label={S.signIn.codeLabel} value={code} onChangeText={(v) => setCode(v.replace(/\D/g, '').slice(0, 6))} keyboardType="number-pad"
          textContentType="oneTimeCode" maxLength={6} hint={S.signIn.codeSentTo(ch.sentTo)} returnKeyType="go" onSubmitEditing={verify} />
        {ch.devCode ? <Alert tone="warn" text={S.signIn.codeDemo(ch.devCode)} /> : null}
        <Alert text={err} />
        <Btn title={S.signIn.codeButton} busy={busy} onPress={verify} />
        <Btn kind="ghost" title={S.signIn.codeResend} onPress={resend} />
      </Screen>
    );
  }
  if (step === 'email' && ch) {
    return (
      <Screen title={S.signIn.emailTitle} back onBack={() => setStep('pw')}>
        <T>{S.signIn.emailText}</T>
        <Field autoFocus label={S.signIn.emailLabel} value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} textContentType="emailAddress" />
        <Alert text={err} />
        <Btn title={S.signIn.emailButton} busy={busy} onPress={addEmail} />
      </Screen>
    );
  }
  if (step === 'reset' && who) {
    const first = !!who.setup;
    return (
      <Screen title={S.signIn.resetTitle(first)} back onBack={() => (first ? restart() : setStep('pw'))}>
        {!sent ? (
          <>
            <T>{S.signIn.resetText(first)}</T>
            <Alert text={err} />
            <Btn title={S.signIn.resetSend} busy={busy} onPress={sendReset} />
            <T kind="small">{S.signIn.resetHelp}</T>
          </>
        ) : (
          <>
            <Alert tone="ok" text={sent.message} />
            <Field autoFocus label={S.signIn.codeLabel} value={code} onChangeText={(v) => setCode(v.replace(/\D/g, '').slice(0, 6))} keyboardType="number-pad" textContentType="oneTimeCode" maxLength={6} />
            {sent.devCode ? <Alert tone="warn" text={S.signIn.codeDemo(sent.devCode)} /> : null}
            <Field password label={S.signIn.resetNew} hint={S.password.hint} value={pw} onChangeText={setPw} textContentType="newPassword" />
            <Field password label={S.signIn.resetAgain} value={pw2} onChangeText={setPw2} textContentType="newPassword" />
            <Alert text={err} />
            <Btn title={S.signIn.resetButton} busy={busy} onPress={saveReset} />
          </>
        )}
      </Screen>
    );
  }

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
        <Pressable accessibilityRole="button" style={st.quiet} onPress={() => { setErr(''); setSent(null); setCode(''); setPw(''); setStep('reset'); }}><T kind="small" bold>{S.signIn.forgot}</T></Pressable>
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
