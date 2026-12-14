import { useQuery } from '@tanstack/react-query';
import { Bell, Car, Home, LogOut, PlusCircle, Search, User } from 'lucide-react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import { apiFetch } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { strings } from '../strings/en.js';
import { cn } from '../utils/format.js';
import BrandLogo from './BrandLogo.jsx';

export default function Layout() {
  const { mode, setMode, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const findOrPostPath = mode === 'driver' ? '/commutes/new' : '/requests/new';

  const handleModeSwitch = (nextMode) => {
    setMode(nextMode);
    if (nextMode === 'driver' && location.pathname.startsWith('/requests')) {
      navigate('/commutes/new');
    } else if (nextMode === 'rider' && location.pathname.startsWith('/commutes')) {
      navigate('/requests/new');
    } else if (nextMode === 'rider' && location.pathname === '/inbox') {
      navigate('/rides?tab=requests');
    }
  };

  const { data: notifData } = useQuery({
    queryKey: ['notifications-badge'],
    queryFn: () => apiFetch('/notifications').catch(() => []),
    staleTime: 30_000,
  });
  const unreadCount = (Array.isArray(notifData) ? notifData : []).filter((n) => !n.read_at).length;

  const navItems = [
    { to: '/', label: strings.nav.home, desktopLabel: strings.nav.home, Icon: Home },
    {
      to: findOrPostPath,
      label: mode === 'driver' ? 'Post' : strings.nav.findOrPost,
      desktopLabel: mode === 'driver' ? 'Post commute' : 'Find a ride',
      Icon: mode === 'driver' ? PlusCircle : Search,
    },
    { to: '/rides', label: strings.nav.myRides, desktopLabel: strings.nav.myRides, Icon: Car },
    {
      to: '/notifications',
      label: strings.nav.notifications,
      desktopLabel: strings.nav.notifications,
      Icon: Bell,
      badge: unreadCount,
    },
    { to: '/profile', label: strings.nav.profile, desktopLabel: strings.nav.profile, Icon: User },
  ];

  const modeSwitcher = (fullWidth = false) => (
    <div
      className={cn(
        'inline-flex rounded-xl border border-[#0f172a]/20 bg-white p-0.5',
        fullWidth && 'w-full'
      )}
      role="group"
      aria-label="Account mode"
    >
      {['rider', 'driver'].map((m) => (
        <button
          key={m}
          type="button"
          aria-pressed={mode === m}
          onClick={() => handleModeSwitch(m)}
          className={cn(
            'px-3.5 py-1.5 rounded-[10px] text-xs font-bold transition-colors cursor-pointer whitespace-nowrap',
            fullWidth && 'flex-1 text-center',
            mode === m
              ? 'bg-[#0f172a] text-white'
              : 'text-[#0f172a]/70 hover:text-[#0f172a]'
          )}
        >
          {strings.modes[m]}
        </button>
      ))}
    </div>
  );

  return (
    <div className="min-h-screen bg-[#faf6ef] text-[#0f172a] flex flex-col md:flex-row">
      {/* Desktop left rail */}
      <aside className="hidden md:flex md:w-60 md:flex-col md:border-r md:border-[#0f172a]/12 md:bg-[#ffffff] md:p-5 shrink-0 sticky top-0 h-screen">
        <div className="mb-5">
          <BrandLogo />
        </div>

        <div className="mb-6">{modeSwitcher(true)}</div>

        <nav className="space-y-1 flex-1" aria-label="Primary navigation">
          {navItems.map(({ to, desktopLabel, Icon, badge }) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/'}
              className={({ isActive }) =>
                cn(
                  'flex items-center justify-between rounded-xl px-3.5 py-2.5 text-sm font-semibold transition-colors',
                  isActive
                    ? 'bg-[#0f172a] text-white'
                    : 'text-[#0f172a]/75 hover:bg-[#faf6ef] hover:text-[#0f172a]'
                )
              }
            >
              <span className="flex items-center gap-2.5">
                <Icon className="w-4 h-4 shrink-0" />
                {desktopLabel}
              </span>
              {badge > 0 && (
                <span className="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full bg-rose-600 text-[11px] font-bold text-white tabular-nums">
                  {badge}
                </span>
              )}
            </NavLink>
          ))}
        </nav>

        <button
          type="button"
          onClick={logout}
          className="mt-4 flex items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-sm font-semibold text-[#475569] hover:bg-[#faf6ef] hover:text-[#0f172a] cursor-pointer"
        >
          <LogOut className="w-4 h-4 shrink-0" />
          {strings.auth.logout}
        </button>
      </aside>

      {/* Main area */}
      <div className="flex-1 flex flex-col min-w-0 pb-20 md:pb-0">
        <header className="md:hidden sticky top-0 z-20 bg-[#faf6ef]/95 backdrop-blur border-b border-[#0f172a]/10 px-4 py-3 flex items-center justify-between">
          <BrandLogo />
          {modeSwitcher(false)}
        </header>

        <main className="flex-1 p-4 md:p-8 max-w-6xl w-full mx-auto">
          <Outlet />
        </main>
      </div>

      {/* Mobile bottom tab bar */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-white border-t border-[#0f172a]/15 grid grid-cols-5"
      >
        {navItems.map(({ to, label, Icon, badge }) => (
          <NavLink
            key={to}
            to={to}
            end={to === '/'}
            className={({ isActive }) =>
              cn(
                'relative flex flex-col items-center justify-center min-h-[56px] py-1.5 text-[11px] font-semibold transition-colors',
                isActive ? 'text-[#047857]' : 'text-[#475569]'
              )
            }
          >
            {({ isActive }) => (
              <>
                {isActive && (
                  <span className="absolute top-0 inset-x-4 h-0.5 rounded-b bg-[#047857]" />
                )}
                <span className="relative">
                  <Icon className="w-5 h-5 mb-0.5" />
                  {badge > 0 && (
                    <span className="absolute -top-1 -right-2 min-w-[16px] h-4 px-1 rounded-full bg-rose-600 text-[10px] font-bold text-white flex items-center justify-center tabular-nums">
                      {badge}
                    </span>
                  )}
                </span>
                <span className="truncate">{label}</span>
              </>
            )}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
