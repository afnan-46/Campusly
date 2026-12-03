import { useRef, useState } from 'react';
import { Modal, StyleSheet, View } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { checkServer, cleanAddress } from '../lib/api';
import S from '../strings';
import { useColors } from '../theme';
import { Alert, Btn, Field, T } from './ui';

// Type or scan the server address. It is tested with GET /api/health before `onSave(address)` is called.
export default function AddressForm({ initial = '', onSave }) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const [permission, askPermission] = useCameraPermissions();
  const [text, setText] = useState(initial);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [scanning, setScanning] = useState(false);
  const read = useRef(false); // the camera reports the same code many times

  async function connect(value) {
    const address = cleanAddress(value);
    if (!address) { setErr(S.connect.invalid); return; }
    setText(address);
    setErr('');
    setBusy(true);
    const ok = await checkServer(address);
    setBusy(false);
    if (ok) onSave(address); else setErr(S.connect.failed);
  }
  async function scan() {
    setErr('');
    const p = permission && permission.granted ? permission : await askPermission();
    if (!p.granted) { setErr(S.connect.noCamera); return; }
    read.current = false;
    setScanning(true);
  }
  function onCode({ data }) {
    if (read.current) return;
    read.current = true;
    setScanning(false);
    if (cleanAddress(data)) connect(data); else setErr(S.connect.scanNotAddress);
  }

  return (
    <View style={s.all}>
      <Field label={S.connect.label} value={text} onChangeText={setText} placeholder={S.connect.placeholder} keyboardType="url" autoCapitalize="none" autoCorrect={false}
        returnKeyType="go" onSubmitEditing={() => connect(text)} />
      <Alert text={err} />
      <Btn title={busy ? S.connect.checking : S.connect.button} busy={busy} disabled={!text.trim()} onPress={() => connect(text)} />
      <Btn kind="ghost" icon="camera" title={S.connect.scan} disabled={busy} onPress={scan} />
      <Modal visible={scanning} animationType="slide" onRequestClose={() => setScanning(false)}>
        <View style={[s.scan, { backgroundColor: c.bg, paddingTop: insets.top + 16, paddingBottom: insets.bottom + 16 }]}>
          <T>{S.connect.scanText}</T>
          {scanning && <CameraView style={s.camera} facing="back" barcodeScannerSettings={{ barcodeTypes: ['qr'] }} onBarcodeScanned={onCode} />}
          <Btn kind="ghost" title={S.common.cancel} onPress={() => setScanning(false)} />
        </View>
      </Modal>
    </View>
  );
}

const s = StyleSheet.create({
  all: { gap: 14 },
  scan: { flex: 1, paddingHorizontal: 18, gap: 16 },
  camera: { flex: 1, borderRadius: 14, overflow: 'hidden' },
});
