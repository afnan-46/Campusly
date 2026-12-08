import { Link, NavLink, Outlet } from 'react-router-dom';
import Logo from '../../components/Logo';
import ThemeButton from '../../components/ThemeButton';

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
            <Link className="btn sm" to="/apply">Apply for Campusly</Link>
          </div>
        </div>
        {/* On phones the links above are hidden, so they sit in a scrollable row here. */}
        <nav className="pub-mnav" aria-label="Main (mobile)">
          <NavLink to="/pricing">Plans and pricing</NavLink>
          <NavLink to="/apply" end>Apply</NavLink>
          <NavLink to="/apply/status">Check application</NavLink>
          <NavLink to="/login">Sign in</NavLink>
        </nav>
      </header>
      <main className="pub-main"><Outlet /></main>
      <footer className="pub-foot">
        <div className="wrap">
          <span>© Campusly. Appointments and campus reports for schools, colleges and universities in Bangladesh.</span>
          <span><Link to="/apply/status">Check application</Link><Link to="/join">Join with class code</Link><Link to="/company/login">Campusly staff</Link></span>
        </div>
      </footer>
    </div>
  );
}
