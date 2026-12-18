import { LogOut, Menu, Moon, Sun, Utensils, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { NAV } from '../config/navigation.js';
import { useAuth } from '../context/AuthContext.jsx';

export default function Layout() {
  const { user, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [dark, setDark] = useState(() => localStorage.getItem('rm_theme') === 'dark');

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
    localStorage.setItem('rm_theme', dark ? 'dark' : 'light');
  }, [dark]);

  useEffect(() => {
    setDrawerOpen(false);
  }, [location.pathname]);

  const allowedNav = NAV.filter((item) => user && item.roles.includes(user.role));
  const currentNav = NAV.find((item) => item.path === location.pathname);
  const pageTitle = currentNav?.label || 'Restaurant';

  function handleLogout() {
    logout();
    navigate('/login', { replace: true });
  }

  return (
    <div className="app-layout">
      {drawerOpen && (
        <button
          type="button"
          className="drawer-scrim"
          aria-label="Close navigation menu"
          onClick={() => setDrawerOpen(false)}
        />
      )}

      <aside className={`sidebar ${drawerOpen ? 'open' : ''}`} aria-label="Main navigation">
        <div className="sidebar-header">
          <div className="brand">
            <span className="brand-mark">
              <Utensils size={20} />
            </span>
            <div>
              <strong>Terracotta</strong>
              <small>Restaurant Ops</small>
            </div>
          </div>
          <button
            type="button"
            className="icon-btn mobile-only"
            aria-label="Close navigation"
            onClick={() => setDrawerOpen(false)}
          >
            <X size={20} />
          </button>
        </div>

        <nav className="sidebar-nav">
          {allowedNav.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.path}
                to={item.path}
                className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
              >
                <Icon size={18} />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>
      </aside>

      <div className="main-area">
        <header className="topbar">
          <div className="topbar-left">
            <button
              type="button"
              className="icon-btn mobile-only"
              aria-label="Open navigation menu"
              onClick={() => setDrawerOpen(true)}
            >
              <Menu size={20} />
            </button>
            <h1 className="page-title">{pageTitle}</h1>
          </div>

          <div className="topbar-right">
            <button
              type="button"
              className="icon-btn"
              aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}
              onClick={() => setDark((prev) => !prev)}
            >
              {dark ? <Sun size={18} /> : <Moon size={18} />}
            </button>

            <div className="user-pill">
              <span className="user-name">{user?.name}</span>
              <span className="role-badge">{user?.role}</span>
            </div>

            <button type="button" className="btn btn-ghost" onClick={handleLogout}>
              <LogOut size={18} />
              <span className="hide-xs">Logout</span>
            </button>
          </div>
        </header>

        <main className="page-content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
