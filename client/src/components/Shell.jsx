import { useEffect, useRef, useState } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import Icon from './Icon';
import Logo from './Logo';
import ThemeButton, { ThemeSwitch } from './ThemeButton';
import { useApp } from '../context/AppContext';
import { api } from '../lib/api';
import { fmtStamp, initials, shortDate, subFor } from '../lib/format';
import { roleLabel } from '../lib/terms';

// [path, long label, short label (phone), icon, main?]  "main" items stay on the phone's bottom bar; the rest go under "More".
// Extra pages appear only for people who do that job (account support, message holds, results)
// and only for sections the institution has switched on.
function navFor(user, t) {
  const role = user.role;
  const f = (user.institution && user.institution.features) || {};
  const duties = user.duties || [];
  let base = baseNav(role, t);
  // University students register for courses: it takes a bottom-bar spot from Reports on phones.
  if (t.inst === 'university' && role === 'student') {
    base = base.map((i) => (i[0] === '/reports' ? [...i.slice(0, 4), 0] : i));
    base.splice(1, 0, ['/registration', 'Registration', 'Register', 'grid', 1], ['/audit', 'Degree audit', 'Audit', 'check'], ['/fees', 'Financial Account', 'Fees', 'wallet']);
    base[0] = ['/', 'Account Center', 'Home', 'home', 1];
  }
  const extra = [];
  // Universities: course registration for students; the registrar desk for registrars (central or a department's).
  if (t.inst === 'university' && (user.registrarDepts || []).length) extra.push(['/registrar', 'Registrar desk', 'Registrar', 'grid']);
  // CourseHub (universities) / ClassHub (schools and colleges) for students and teachers.
  if (role === 'student' || role === 'faculty') extra.unshift(['/hub', t.inst === 'university' ? 'CourseHub' : 'ClassHub', t.inst === 'university' ? 'CourseHub' : 'ClassHub', 'course']);
  // Schools and colleges: attendance and leave for teachers, the day's overview for the principal, the class page for students.
  if (t.inst !== 'university') {
    if (role === 'faculty') extra.unshift(['/attendance', 'Attendance', 'Attendance', 'check', 1], ['/leaves', 'Leave applications', 'Leave', 'cal']);
    if (role === 'admin') extra.unshift(['/today', 'Today at school', 'Today', 'chart'], ['/leaves', 'Leave applications', 'Leave', 'cal']);
    if (role === 'student') extra.unshift(['/class', 'My class', 'My class', 'school'], ['/leaves', 'Leave', 'Leave', 'cal']);
  }
  const resultsLabel = t.inst === 'university' ? 'Grades' : 'Results';
  if (f.results && role === 'student') extra.push(['/results', `My ${resultsLabel.toLowerCase()}`, resultsLabel, 'award']);
  if (f.results && role === 'faculty') extra.push(['/results', `Enter ${resultsLabel.toLowerCase()}`, resultsLabel, 'award']);
  if (f.results && (role === 'admin' || duties.includes('results'))) extra.push(['/results', resultsLabel, resultsLabel, 'award']);
  if (f.notices && role !== 'student' && role !== 'parent') extra.push(['/notices', 'Notice board', 'Notices', 'notice']);
  if (duties.includes('fees')) extra.push(['/fees-office', 'Fees and payments', 'Fees', 'wallet']);
  if (role === 'student' && t.inst !== 'university') extra.push(['/fees', 'Fees', 'Fees', 'wallet']);
  if (duties.includes('accounts')) extra.push(['/accounts', 'Account support', 'Accounts', 'lock']);
  if (duties.includes('holds')) extra.push(['/holds', 'Message holds', 'Holds', 'pause']);
  // Settings stays last.
  const settings = base.filter((i) => i[0] === '/settings' || i[0] === '/account');
  return [...base.filter((i) => !settings.includes(i)), ...extra, ...settings];
}

function baseNav(role, t) {
  return {
    student: [['/', 'Home', 'Home', 'home', 1], ['/advisor', `My ${t.advisor.toLowerCase()}`, t.advisor.split(' ')[0], 'advisor'], ['/instructors', `${t.instructor}s`, t.courses, 'course'], ['/appointments', 'Appointments', 'Bookings', 'cal', 1], ['/messages', 'Messages', 'Messages', 'chat', 1], ['/reports', 'Reports', 'Reports', 'ticket', 1], ['/settings', 'Settings', 'Settings', 'settings']],
    faculty: [['/', 'Home', 'Home', 'home', 1], ['/schedule', 'Schedule', 'Schedule', 'cal', 1], ['/hours', 'Office hours', 'Hours', 'clock'], ['/messages', 'Messages', 'Messages', 'chat', 1], ['/reports', 'Reports', 'Reports', 'ticket', 1], ['/settings', 'Settings', 'Settings', 'settings']],
    staff: [['/queue', 'Reports', 'Reports', 'inbox', 1], ['/messages', 'Messages', 'Messages', 'chat', 1], ['/insights', 'Insights', 'Insights', 'chart', 1], ['/settings', 'Settings', 'Settings', 'settings']],
    admin: [['/', 'Overview', 'Home', 'home', 1], ['/people', 'People', 'People', 'users', 1], ['/courses', t.courses, t.courses, 'course'], ['/join-codes', 'Class codes', 'Codes', 'key'], ['/offices', 'Offices', 'Offices', 'building'],
      ['/queue', 'Reports', 'Reports', 'inbox', 1], ['/messages', 'Messages', 'Messages', 'chat', 1], ['/insights', 'Insights', 'Insights', 'chart'], ['/billing', 'Billing', 'Billing', 'wallet'], ['/sms-log', 'SMS log', 'SMS', 'send'], ['/settings', 'Settings', 'Settings', 'settings']],
    parent: [['/', 'Home', 'Home', 'home', 1], ['/leaves', 'Leave', 'Leave', 'cal', 1], ['/fees', 'Fees', 'Fees', 'wallet'], ['/notices', 'Notices', 'Notices', 'notice', 1], ['/settings', 'Settings', 'Settings', 'settings', 1]],
    company: [['/', 'Overview', 'Home', 'home', 1], ['/applications', 'Applications', 'Inbox', 'inbox', 1], ['/institutions', 'Institutions', 'Schools', 'university', 1], ['/payments', 'Payments', 'Payments', 'wallet', 1], ['/team', 'Team', 'Team', 'users'], ['/account', 'My account', 'Account', 'key']],
  }[role === 'superadmin' ? 'company' : role];
}

function titleFor(path, role, t) {
  return {
    '/': role === 'student' && t.inst === 'university' ? 'Account Center' : role === 'admin' ? 'Overview' : role === 'superadmin' || role === 'company' ? 'Overview' : 'Home',
    '/advisor': `Book my ${t.advisor.toLowerCase()}`, '/instructors': `Meet a ${t.instructor.toLowerCase()}`, '/appointments': 'Appointments',
    '/reports': 'Reports', '/reports/new': 'Report a problem', '/schedule': 'Schedule', '/hours': 'Office hours',
    '/queue': role === 'admin' ? 'Reports from every office' : 'Reports', '/insights': 'Insights',
    '/people': 'People', '/courses': t.courses, '/offices': 'Offices and report routing', '/settings': 'Settings', '/account': 'My account',
    '/join-codes': 'Class codes', '/billing': 'Plan and billing', '/applications': 'Applications', '/institutions': 'Institutions',
    '/payments': 'Payments', '/team': 'Team', '/sms-log': 'SMS log', '/messages': 'Messages',
    '/fees': role === 'student' && t.inst === 'university' ? 'Financial Account' : 'Fees', '/fees-office': 'Fees and payments',
    '/attendance': 'Attendance', '/leaves': 'Leave applications', '/today': 'Today at school', '/class': 'My class',
    '/hub': t.inst === 'university' ? 'CourseHub' : 'ClassHub', '/registration': 'Course registration', '/audit': 'Degree audit', '/registrar': 'Registrar desk',
    '/accounts': 'Account support', '/holds': 'Message holds', '/notices': 'Notice board',
    '/results': t.inst === 'university' ? (role === 'student' ? 'My grades' : 'Grades') : (role === 'student' ? 'My results' : 'Results'),
  }[path] || '';
}

// Waiting-work counts shown on the nav.
function useBadges(user, liveTick, path, notifs) {
  const [badges, setBadges] = useState({});
  const [unread, setUnread] = useState(0);
  // Follows the notification poll, which also runs right after a thread is read.
  useEffect(() => {
    let live = true;
    if (user.institution) api('/messages').then((d) => live && setUnread(d.unread)).catch(() => {});
    return () => { live = false; };
  }, [user, path, notifs]);
  useEffect(() => {
    let live = true;
    if (user.role === 'faculty') {
      api('/appointments').then((d) => live && setBadges({ '/': d.appointments.filter((a) => a.status === 'Pending' && !a.past).length })).catch(() => {});
    } else if (user.role === 'staff') {
      api('/reports/summary').then((d) => live && setBadges({ '/queue': d.counts.Submitted })).catch(() => {});
    } else if (user.role === 'admin') {
      Promise.all([api('/reports/summary'), api('/admin/people')]).then(([r, p]) => live && setBadges({ '/queue': r.counts.Submitted, '/people': p.pending.length })).catch(() => {});
    } else if (user.role === 'superadmin' || user.role === 'company') {
      api('/company/dashboard').then((d) => live && setBadges({ '/applications': d.pending.applications, '/payments': d.pending.payments })).catch(() => {});
    }
    return () => { live = false; };
  }, [user, liveTick, path]);
  return { ...badges, '/messages': unread };
}

export default function Shell() {
  const { user, setUser, logout, notifs, markAllRead, liveTick, terms: t, online, queued } = useApp();
  const inst = user.institution;
  const isCompany = user.role === 'superadmin' || user.role === 'company';
  const role = roleLabel(user.role, t);
  const loc = useLocation();
  const nav = useNavigate();
  const [open, setOpen] = useState(false);
  const [more, setMore] = useState(false);
  const [snap, setSnap] = useState([]);
  const panel = useRef();
  const lastMe = useRef(0);
  const badges = useBadges(user, liveTick, loc.pathname, notifs);
  const items = navFor(user, t);
  const mainItems = items.filter((i) => i[4]);
  // On phones the bottom bar holds at most four main pages; everything else, dark mode and sign out are under "More".
  const moreItems = items.filter((i) => !i[4]);

  useEffect(() => { document.body.classList.toggle('company', isCompany); return () => document.body.classList.remove('company'); }, [isCompany]);
  useEffect(() => { setOpen(false); setMore(false); window.scrollTo(0, 0); }, [loc.pathname]);
  // Keep the plan status fresh (after a renewal is confirmed, for example).
  useEffect(() => {
    if (isCompany || Date.now() - lastMe.current < 45000 || !online) return;
    lastMe.current = Date.now();
    api('/auth/me').then((d) => setUser(d.user)).catch(() => {});
  }, [loc.pathname, liveTick]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!open) return undefined;
    const onDoc = (e) => { if (!e.target.closest('.notif') && !e.target.closest('[data-bell]')) setOpen(false); };
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('click', onDoc);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('click', onDoc); document.removeEventListener('keydown', onKey); };
  }, [open]);

  function bell() {
    if (open) { setOpen(false); return; }
    setSnap(notifs.notifications.filter((n) => !n.read).map((n) => n.id));
    setOpen(true);
    if (notifs.unread) markAllRead();
  }
  const isOn = (to) => (to === '/' ? loc.pathname === '/' : loc.pathname.startsWith(to));
  const unread = notifs.unread;
  const acc = user.access;
  const paused = acc && acc.state !== 'active';
  const lowDays = acc && acc.state === 'active' && acc.daysLeft !== null && acc.daysLeft <= 7;

  const btn = (to, l, s, ic, extra = '') => (
    <button key={to} className={extra} onClick={() => nav(to)} aria-current={isOn(to) ? 'page' : undefined}>
      <Icon name={ic} /><span className="long">{l}</span><span className="short">{s}</span>
      {badges[to] ? <span className="count" aria-label={`${badges[to]} waiting`}>{badges[to]}</span> : null}
    </button>
  );

  return (
    <div className="app">
      <aside className="rail">
        <div className="rail-logo"><Logo sub={isCompany ? 'Company portal' : `${inst ? inst.shortName : ''}, ${role.toLowerCase()}`} /></div>
        <nav className="nav" aria-label="Main">
          {items.map(([to, l, s, ic, main]) => btn(to, l, s, ic, main ? '' : 'nav-sec'))}
          <button className="more-btn" onClick={() => setMore(!more)} aria-expanded={more} aria-current={moreItems.some((i) => isOn(i[0])) ? 'page' : undefined}>
            <Icon name="dots" /><span className="short">More</span>
            {moreItems.some((i) => badges[i[0]]) ? <span className="count dot-only" aria-hidden="true" /> : null}
          </button>
        </nav>
        {more && (
          <>
            <button type="button" className="more-backdrop" aria-label="Close menu" onClick={() => setMore(false)} />
            <div className="more-sheet" role="menu">
              <div className="more-who"><span className="avatar">{initials(user.name)}</span><span><b>{user.name}</b><small>{subFor(user)}</small></span></div>
              {moreItems.map(([to, l, , ic]) => (
                <button key={to} role="menuitem" onClick={() => nav(to)} aria-current={isOn(to) ? 'page' : undefined}><Icon name={ic} />{l}{badges[to] ? <span className="count">{badges[to]}</span> : null}</button>
              ))}
              <ThemeSwitch />
              <button role="menuitem" className="more-out" onClick={logout}><Icon name="out" />Sign out</button>
            </div>
          </>
        )}
        <div className="rail-user">
          <span className="avatar">{initials(user.name)}</span>
          <span className="ru-info"><b>{user.name}</b><small>{subFor(user)}</small></span>
          <button className="ru-out" onClick={logout} aria-label="Sign out"><Icon name="out" size={18} /></button>
        </div>
      </aside>
      <div className="main">
        {!online && <div className="offline-bar" role="status"><Icon name="offline" size={15} />You are offline. You can read pages you opened before.{queued ? ` ${queued} saved ${queued === 1 ? 'item' : 'items'} will be sent when you are back.` : ''}</div>}
        <header className="topbar">
          <div><div className="crumb">{isCompany ? 'Campusly company portal' : inst ? `${inst.name}, ${role.toLowerCase()}` : ''}</div><h1>{titleFor(loc.pathname.startsWith('/hub/') ? '/hub' : loc.pathname, user.role, t)}</h1></div>
          <div className="top-actions">
            <span className="datechip">{shortDate()}</span>
            <button className="icon-btn" data-bell onClick={bell} aria-label={`Notifications${unread ? `, ${unread} unread` : ''}`} aria-expanded={open}>
              <Icon name="bell" />{unread ? <span className="dot">{unread}</span> : null}
            </button>
            <span className="d-only"><ThemeButton /></span>
            {open && (
              <div className="notif" role="region" aria-label="Notifications" ref={panel}>
                <h2><Icon name="bell" size={16} />Notifications</h2>
                {notifs.notifications.length ? notifs.notifications.map((n) => (
                  <button key={n.id} className={snap.includes(n.id) ? 'unread' : ''} onClick={() => { setOpen(false); nav(n.link || '/'); }}>
                    <span className="n-dot" /><span>{n.text}<time>{fmtStamp(n.at)}</time></span>
                  </button>
                )) : <p className="none">You have no notifications yet.</p>}
              </div>
            )}
          </div>
        </header>
        <div className="content">
          {paused && user.role === 'admin' && loc.pathname !== '/billing' && (
            <div className="banner bad" role="alert"><span><b>{acc.state === 'suspended' ? 'Your institution\'s access is paused.' : 'Your plan has ended.'}</b> Students and teachers can read but not book or report.</span><button className="btn sm" onClick={() => nav('/billing')}>{acc.state === 'suspended' ? 'See details' : 'Renew now'}</button></div>
          )}
          {paused && user.role !== 'admin' && !isCompany && (
            <div className="banner grey" role="status"><span><b>Access is paused.</b> You can look at your saved information, but booking and reporting are switched off. Please contact your admin.</span></div>
          )}
          {lowDays && user.role === 'admin' && loc.pathname !== '/billing' && (
            <div className="banner warn"><span><b>{acc.daysLeft} {acc.daysLeft === 1 ? 'day' : 'days'} left</b> on your {acc.trial ? 'free trial' : 'plan'}.</span><button className="btn sm" onClick={() => nav('/billing')}>{acc.trial ? 'Choose a plan' : 'Renew'}</button></div>
          )}
          <Outlet />
        </div>
      </div>
    </div>
  );
}
