// UNTESTED ON REAL PHONES. The only door to the Bluetooth code.
// munim-bluetooth needs its phone part, which Expo Go and a browser do not have. There the library is never loaded,
// because loading it without the phone part would show an error screen. Nothing here may throw.
import { Platform, TurboModuleRegistry } from 'react-native';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import S from '../strings';
import BluetoothTransport from './BluetoothTransport';

let available;
export function bluetoothAvailable() {
  if (available === undefined) {
    try {
      available = Platform.OS !== 'web' && Constants.executionEnvironment !== ExecutionEnvironment.StoreClient
        && !!TurboModuleRegistry.get('NitroModules');
    } catch { available = false; }
  }
  return available;
}

export function createBluetoothTransport(user) {
  if (!user || !bluetoothAvailable()) return null;
  try {
    const ble = require('munim-bluetooth'); // only here, so it is loaded when Bluetooth is turned on
    return new BluetoothTransport({ ble, user, texts: { denied: S.nearby.denied, bluetoothOff: S.nearby.bluetoothOff } });
  } catch {
    available = false;
    return null;
  }
}
