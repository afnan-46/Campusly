import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';

const TOKEN = 'campusly-token';

// The sign-in token is kept in the iPhone Keychain, everything else in normal app storage.
export const readToken = () => SecureStore.getItemAsync(TOKEN).catch(() => null);
export const saveToken = (t) => (t ? SecureStore.setItemAsync(TOKEN, t) : SecureStore.deleteItemAsync(TOKEN)).catch(() => {});

export async function readJson(key) {
  try { return JSON.parse(await AsyncStorage.getItem(key)); } catch { return null; }
}
// Returns false when the phone could not save (for example, storage is full).
export async function saveJson(key, value) {
  try { await AsyncStorage.setItem(key, JSON.stringify(value)); return true; } catch { return false; }
}
export const removeKey = (key) => AsyncStorage.removeItem(key).catch(() => {});
export async function removePrefix(prefix) {
  try {
    const keys = (await AsyncStorage.getAllKeys()).filter((k) => k.startsWith(prefix));
    await Promise.all(keys.map((k) => AsyncStorage.removeItem(k)));
  } catch { /* nothing to remove */ }
}
