import { useSyncExternalStore } from 'react';
import { Appearance, useColorScheme } from 'react-native';
import { readJson, saveJson } from './lib/storage';

// The same colours as client/src/theme.css on the website.
const light = {
  dark: false,
  bg: '#F5F5F6', surface: '#FFFFFF', soft: '#F7F7F8', sunken: '#EEEEF0',
  ink: '#16161A', text: '#3A3A42', muted: '#767680', line: '#E8E8EB', line2: '#D9D9DE',
  accent: '#E2231A', accentInk: '#C41B13', accentSoft: '#FDECEB', onAccent: '#FFFFFF',
  ok: '#1E7A45', warn: '#9A6200', bad: '#C41B13', info: '#4A4A54',
  butter: '#FFF5E0', butterInk: '#8A5A00',
};
const dark = {
  dark: true,
  bg: '#121214', surface: '#1B1B1F', soft: '#222227', sunken: '#2A2A30',
  ink: '#F6F6F8', text: '#DADADF', muted: '#A0A0AA', line: '#2D2D33', line2: '#3C3C44',
  accent: '#F2433A', accentInk: '#FF8A83', accentSoft: '#3A1C1B', onAccent: '#FFFFFF',
  ok: '#8FD9A8', warn: '#F3CE82', bad: '#FF9A93', info: '#C8C8D0',
  butter: '#38290B', butterInk: '#F3CE82',
};

const STATUS = {
  Pending: 'warn', Acknowledged: 'warn',
  Confirmed: 'ok', Completed: 'ok', Resolved: 'ok',
  'In progress': 'info',
  Declined: 'bad', 'No-show': 'bad',
  Cancelled: 'muted', Submitted: 'muted',
};
export const statusColor = (c, status) => c[STATUS[status] || 'muted'];

// The person's choice in More: 'auto' follows the phone, 'light' and 'dark' stay. It is kept after signing out.
const KEY = 'campusly-theme';
const listeners = new Set();
let choice = 'auto';
function apply(next) {
  choice = next;
  // Also changes the keyboard and the pop-up questions. Missing in a browser.
  try { Appearance.setColorScheme(next); } catch { /* the screens still change */ }
  listeners.forEach((f) => f());
}
readJson(KEY).then((saved) => { if (choice === 'auto' && ['light', 'dark'].includes(saved)) apply(saved); });

export const setTheme = (next) => { apply(next); saveJson(KEY, next); };
const subscribe = (f) => { listeners.add(f); return () => listeners.delete(f); };
export const useTheme = () => useSyncExternalStore(subscribe, () => choice, () => choice);

export function useColors() {
  const phone = useColorScheme();
  const picked = useTheme();
  return (picked === 'auto' ? phone : picked) === 'dark' ? dark : light;
}
