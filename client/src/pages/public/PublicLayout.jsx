import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import Logo from '../../components/Logo';
import Icon from '../../components/Icon';
import ThemeButton from '../../components/ThemeButton';

// On phones the page links move into a "more" menu (three dots) at the top right.
function MoreMenu() {
  const [open, setOpen] = useState(false);
  const box = useRef();
  const loc = useLocation();
  useEffect(() => { setOpen(false); }, [loc.pathname]);
  useEffect(() => {
    if (!open) return undefined;
    const away = (e) => { if (box.current && !box.current.contains(e.target)) setOpen(false); };
    const esc = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', esc); };
  }, [open]);
  return (
    <div className="pub-more" ref={box}>
      <button type="button" className="icon-btn" aria-label="Menu" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <Icon name={open ? 'x' : 'dots'} size={20} />
      </button>
      {open && (
        <nav className="pub-menu" role="menu" aria-label="Main">
          <NavLink role="menuitem" to="/pricing">Plans and pricing</NavLink>
          <NavLink role="menuitem" to="/apply" end>Apply</NavLink>
          <NavLink role="menuitem" to="/apply/status">Check application</NavLink>
          <NavLink role="menuitem" to="/join">Join with class code</NavLink>
          <hr />
          <NavLink role="menuitem" to="/login">Sign in</NavLink>
          <NavLink role="menuitem" to="/company/login">Campusly staff</NavLink>
        </nav>
      )}
    </div>
  );
}

// Header and footer shared by the public pages (before signing in).
export default function PublicLayout() {
  return (
    <div className="pub">
      <header className="pub-head">
        <div className="wrap">
          <Link to="/" className="pub-logo" aria-label="Campusly home"><Logo /></Link>
          <nav className="pub-nav" aria-label="Main">
            <NavLink to="/pricing">Plans and pricing</NavLink>
            <NavLink to="/apply" end>Apply</NavLink>
            <NavLink to="/apply/status">Check application</NavLink>
          </nav>
          <div className="pub-cta">
            <ThemeButton />
            <Link className="btn ghost sm" to="/login">Sign in</Link>
            <Link className="btn sm pub-apply" to="/apply">Apply for Campusly</Link>
            <MoreMenu />
          </div>
        </div>
      </header>
      <main className="pub-main"><Outlet /></main>
      <footer className="pub-foot">
        <div className="wrap">
          <span>© Campusly. Appointments and campus reports for schools, colleges and universities in Bangladesh.</span>
          <span><Link to="/apply/status">Check application</Link><Link to="/join">Join with class code</Link><Link to="/privacy">Privacy</Link><Link to="/terms">Terms</Link><Link to="/company/login">Campusly staff</Link></span>
        </div>
      </footer>
    </div>
  );
}
