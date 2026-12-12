import { Bell, Calendar, Home, PlusCircle, User } from 'lucide-react';
import { NavLink, Outlet } from 'react-router';
import { useAuth } from '../context/AuthContext.jsx';
import { strings } from '../strings/en.js';
import { cn } from '../utils/format.js';
import BrandLogo from './BrandLogo.jsx';

export default function Layout() {
  const { mode, setMode } = useAuth();
  const findOrPostPath = mode === 'driver' ? '/commutes/new' : '/requests/new';

  const navItems = [
    { to: '/', label: strings.nav.home, Icon: Home },
    { to: findOrPostPath, label: strings.nav.findOrPost, Icon: PlusCircle },
    { to: '/rides', label: strings.nav.myRides, Icon: Calendar },
    { to: '/notifications', label: strings.nav.notifications, Icon: Bell },
    { to: '/profile', label: strings.nav.profile, Icon: User },
  ];

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col md:flex-row">
      {/* Desktop left menu */}
      <aside className="hidden md:flex md:w-60 md:flex-col md:border-r md:border-slate-200 md:bg-white md:p-4 shrink-0">
        <div className="mb-6">
          <BrandLogo />
          <p className="text-xs text-slate-500 mt-1">{strings.tagline}</p>
        </div>

        <nav className="space-y-1 flex-1">
          {navItems.map(({ to, label, Icon }) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/'}
              className={({ isActive }) =>
                cn(
                  'flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors',
                  isActive
                    ? 'bg-emerald-50 text-emerald-800'
                    : 'text-slate-700 hover:bg-slate-100'
                )
              }
            >
              <Icon className="w-4 h-4 shrink-0" />
              {label}
            </NavLink>
          ))}
        </nav>
      </aside>

      {/* Main area */}
      <div className="flex-1 flex flex-col min-w-0 pb-16 md:pb-0">
        <header className="sticky top-0 z-20 bg-white/95 backdrop-blur border-b border-slate-200 px-4 py-3 flex items-center justify-between">
          <div className="md:hidden">
            <BrandLogo />
          </div>
          <div className="ml-auto inline-flex rounded-xl bg-slate-100 p-1" role="group" aria-label="Account mode">
            {(['rider', 'driver']).map((m) => (
              <button
                key={m}
                type="button"
                aria-pressed={mode === m}
                onClick={() => setMode(m)}
                className={cn(
                  'px-3 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap',
                  mode === m ? 'bg-white text-emerald-700 shadow-xs' : 'text-slate-600'
                )}
              >
                {strings.modes[m]}
              </button>
            ))}
          </div>
        </header>

        <main className="flex-1 p-4 md:p-6 max-w-5xl w-full mx-auto">
          <Outlet />
        </main>
      </div>

      {/* Mobile bottom tab bar */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-white border-t border-slate-200 grid grid-cols-5">
        {navItems.map(({ to, label, Icon }) => (
          <NavLink
            key={to}
            to={to}
            end={to === '/'}
            className={({ isActive }) =>
              cn(
                'flex flex-col items-center justify-center py-2 text-xs font-medium',
                isActive ? 'text-emerald-700' : 'text-slate-500'
              )
            }
          >
            <Icon className="w-4 h-4 mb-0.5" />
            <span className="truncate">{label}</span>
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
