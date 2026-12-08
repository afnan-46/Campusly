import Icon from './Icon';

function toggleTheme() {
  const root = document.documentElement;
  const cur = root.dataset.theme || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  const next = cur === 'dark' ? 'light' : 'dark';
  root.dataset.theme = next;
  try { localStorage.setItem('campusly-theme', next); } catch { /* ignore */ }
}

export default function ThemeButton() {
  return <button type="button" className="icon-btn theme-btn" onClick={toggleTheme} aria-label="Switch between light and dark theme" title="Light or dark"><Icon name="moon" /></button>;
}
