import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Menu, X } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';

export function getDashboardPathForRole(role?: string): string {
  if (role === 'doctor') return '/app/doctor';
  if (role === 'hospital_admin') return '/app/hospital';
  if (role === 'super_admin') return '/app/admin';
  return '/app/patient';
}

export function PublicHeader() {
  const { user } = useAuth();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);

  const navItems = [
    { label: 'Hospitals', to: '/hospitals' },
    { label: 'Doctors', to: '/doctors' },
    { label: 'About', to: '/about' },
    { label: 'Privacy', to: '/privacy' },
  ];

  const primaryHref = user ? getDashboardPathForRole(user.role) : '/login';
  const primaryLabel = user ? 'Dashboard' : 'Sign In';

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200/80 dark:border-slate-800/70 bg-[#F6F8FC]/85 dark:bg-[#070B14]/80 backdrop-blur-xl">
      <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
        <Link
          to="/"
          className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0"
        >
          DocMoh
        </Link>

        <nav aria-label="Primary" className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600 dark:text-slate-300">
          {navItems.map((item) => {
            const active = location.pathname === item.to;
            return (
              <Link
                key={item.to}
                to={item.to}
                className={`whitespace-nowrap shrink-0 transition-colors hover:text-slate-900 dark:hover:text-white ${
                  active ? 'text-blue-600 dark:text-blue-400 underline underline-offset-8 decoration-2' : ''
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="flex items-center gap-3 shrink-0">
          <Link
            to={primaryHref}
            className="px-4 py-2 rounded-xl text-sm font-medium bg-blue-600 hover:bg-blue-500 text-white transition-colors whitespace-nowrap shrink-0"
          >
            {primaryLabel}
          </Link>
          <button
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            className="md:hidden p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800/60"
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div className="md:hidden border-t border-slate-200 dark:border-slate-800 px-6 py-4 space-y-3 bg-white dark:bg-[#0D1424]">
          {navItems.map((item) => (
            <Link
              key={item.to}
              to={item.to}
              onClick={() => setMobileOpen(false)}
              className="block py-2 text-sm font-medium text-slate-700 dark:text-slate-200"
            >
              {item.label}
            </Link>
          ))}
        </div>
      )}
    </header>
  );
}
