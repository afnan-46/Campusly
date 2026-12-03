// Same rules as client/src/lib/format.js on the website.
import S from '../strings';

const pad = (n) => String(n).padStart(2, '0');
export const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const parseYmd = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };

export function fmtDate(s) {
  const d = parseYmd(s);
  return `${s === ymd(new Date()) ? S.time.today : ''}${S.days[d.getDay()]}, ${d.getDate()} ${S.months[d.getMonth()]}`;
}
export function fmtTime(t) {
  const [h, m] = t.split(':').map(Number);
  return `${h % 12 || 12}:${pad(m)} ${h >= 12 ? S.time.pm : S.time.am}`;
}
export const fmtWhen = (a) => S.time.dateTime(fmtDate(a.date), fmtTime(a.time));
export function fmtStamp(iso) {
  const d = new Date(iso);
  return S.time.dateTime(`${d.getDate()} ${S.months[d.getMonth()]}`, fmtTime(`${d.getHours()}:${d.getMinutes()}`));
}
export function age(iso) {
  const m = (Date.now() - new Date(iso).getTime()) / 6e4;
  if (m < 60) return S.time.minutes(Math.max(1, Math.round(m)));
  if (m < 24 * 60) return S.time.hours(Math.round(m / 60));
  return S.time.daysAgo(Math.round(m / 60 / 24));
}

export const initials = (n = '') => n.replace('Dr. ', '').split(' ').filter(Boolean).map((w) => w[0]).slice(0, 2).join('').toUpperCase();
// "Dr. Mahfuz" and "Prof. Selina" keep the title; "Md." and "Mst." are skipped.
export function firstName(u) {
  const p = u.name.split(' ');
  if (['Dr.', 'Prof.'].includes(p[0]) && p[1]) return `${p[0]} ${p[1]}`;
  if (['Md.', 'Mst.', 'Mohammad', 'Mohammed', 'Muhammad'].includes(p[0]) && p[1]) return p[1];
  return p[0];
}
export function greet() {
  const h = new Date().getHours();
  if (h < 12) return S.home.morning;
  return h < 17 ? S.home.afternoon : S.home.evening;
}

export const byDT = (a, b) => (a.date + a.time).localeCompare(b.date + b.time);
export const isUpcoming = (a) => (a.status === 'Pending' || a.status === 'Confirmed') && !a.past;
export const apptLabel = (a, t) => (a.type === 'Advising' ? S.appts.advisingShort(t) : S.appts.courseLabel(a.course, t));
export const hoursSorted = (hours = []) => [...hours].sort((a, b) => a.day - b.day || a.start.localeCompare(b.start));
// Numbers are stored as 8801712345678; people know them as 01712345678.
export const localPhone = (p) => String(p || '').replace(/^\+?88(?=01)/, '');

export const termsFor = (type) => S.terms[type] || S.terms.university;
export const roleLabel = (role, t) => (role === 'faculty' ? t.teacher : S.roles[role] || role);
export const subFor = (u) => ({ student: [u.sid, u.dept], faculty: [u.title], staff: [u.title, u.office] }[u.role] || []).filter(Boolean).join(', ');
