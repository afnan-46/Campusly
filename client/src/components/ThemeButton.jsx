import { useState } from 'react';
import Icon from './Icon';

// Campusly is light unless the person switches to dark (the choice is remembered on this device).
export const isDark = () => document.documentElement.dataset.theme === 'dark';
export function setTheme(next) {
  document.documentElement.dataset.theme = next;
  try { localStorage.setItem('campusly-theme', next); } catch { /* ignore */ }
}
const toggleTheme = () => setTheme(isDark() ? 'light' : 'dark');

export default function ThemeButton() {
  return <button type="button" className="icon-btn theme-btn" onClick={toggleTheme} aria-label="Switch between light and dark mode" title="Light or dark"><Icon name="moon" /></button>;
}

// A labelled on/off switch for menus and settings, easy to find on a phone.
export function ThemeSwitch({ className = '' }) {
  const [dark, setDark] = useState(isDark());
  const flip = () => { const next = dark ? 'light' : 'dark'; setTheme(next); setDark(!dark); };
  return (
    <button type="button" role="switch" aria-checked={dark} className={`theme-switch ${className}`} onClick={flip}>
      <Icon name="moon" /><span>Dark mode</span><span className={`sw ${dark ? 'on' : ''}`} aria-hidden="true"><i /></span>
    </button>
  );
}
