import { useState } from 'react';
import { View } from 'react-native';
import { useApp } from '../context/AppContext';
import { api } from '../lib/api';
import S from '../strings';
import { Alert, Btn, Field, st } from './ui';

// Same rules as the website: at least 6 characters, typed twice. The server checks the rest.
export default function PasswordForm({ forced, onDone }) {
  const { setUser, toast } = useApp();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  async function save() {
    if (next.length < 6) { setErr(S.password.short); return; }
    if (next !== again) { setErr(S.password.mismatch); return; }
    setBusy(true);
    setErr('');
    try {
      const d = await api('/auth/password', { method: 'POST', body: { current, password: next } });
      toast(S.password.saved);
      setUser(d.user);
      if (onDone) onDone();
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  }
  return (
    <View style={{ gap: st.content.gap }}>
      <Field password label={forced ? S.password.temporary : S.password.current} value={current} onChangeText={setCurrent} textContentType="password" />
      <Field password label={S.password.next} hint={S.password.hint} value={next} onChangeText={setNext} textContentType="newPassword" />
      <Field password label={S.password.confirm} value={again} onChangeText={setAgain} textContentType="newPassword" />
      <Alert text={err} />
      <Btn title={busy ? S.common.saving : forced ? S.password.forcedButton : S.password.button} busy={busy} disabled={!current || !next || !again} onPress={save} />
    </View>
  );
}
