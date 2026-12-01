import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  Activity,
  Bell,
  Building2,
  Calendar,
  FileText,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Pill,
  Settings,
  ShieldCheck,
  Sparkles,
  Stethoscope,
  Sun,
  UserCheck,
  Users,
  Video,
  X,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useTheme } from '../../contexts/ThemeContext';
import { apiFetch } from '../../services/api';
import type { NotificationItem } from '../../types';

interface NavEntry {
  label: string;
  to: string;
  icon: React.ReactNode;
}

export function DashboardShell({
  title,
  breadcrumb,
  children,
}: {
  title: string;
  breadcrumb: string;
  children: React.ReactNode;
}) {
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const location = useLocation();
  const navigate = useNavigate();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);

  useEffect(() => {
    let active = true;
    apiFetch<{ notifications: NotificationItem[] }>('/notifications')
      .then((res) => {
        if (!active) return;
        setUnreadCount(res.notifications.filter((n) => n.is_read === 0).length);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [location.pathname]);

  const role = user?.role ?? 'patient';

  const navByRole: Record<string, NavEntry[]> = {
    patient: [
      { label: 'Overview', to: '/app/patient', icon: <LayoutDashboard className="w-4 h-4" /> },
      { label: 'Medical Reports', to: '/app/patient/reports', icon: <FileText className="w-4 h-4" /> },
      { label: 'DocMoh AI', to: '/app/patient/ai', icon: <Sparkles className="w-4 h-4" /> },
      { label: 'Book Appointment', to: '/app/patient/book', icon: <Stethoscope className="w-4 h-4" /> },
      { label: 'Appointments', to: '/app/patient/appointments', icon: <Calendar className="w-4 h-4" /> },
      { label: 'Prescriptions', to: '/app/patient/prescriptions', icon: <Pill className="w-4 h-4" /> },
      { label: 'Medical History', to: '/app/patient/history', icon: <History className="w-4 h-4" /> },
      { label: 'Health Profile', to: '/app/patient/profile', icon: <Activity className="w-4 h-4" /> },
      { label: 'Privacy & Consent', to: '/app/patient/privacy', icon: <ShieldCheck className="w-4 h-4" /> },
      { label: 'Notifications', to: '/app/notifications', icon: <Bell className="w-4 h-4" /> },
      { label: 'Settings', to: '/app/settings', icon: <Settings className="w-4 h-4" /> },
    ],
    doctor: [
      { label: 'Overview', to: '/app/doctor', icon: <LayoutDashboard className="w-4 h-4" /> },
      { label: 'Appointments', to: '/app/doctor/appointments', icon: <Calendar className="w-4 h-4" /> },
      { label: 'Authorized Patients', to: '/app/doctor/patients', icon: <Users className="w-4 h-4" /> },
      { label: 'Prescriptions', to: '/app/doctor/prescriptions', icon: <Pill className="w-4 h-4" /> },
      { label: 'Availability', to: '/app/doctor/availability', icon: <Video className="w-4 h-4" /> },
      { label: 'Doctor Profile', to: '/app/doctor/profile', icon: <Stethoscope className="w-4 h-4" /> },
      { label: 'Notifications', to: '/app/notifications', icon: <Bell className="w-4 h-4" /> },
      { label: 'Settings', to: '/app/settings', icon: <Settings className="w-4 h-4" /> },
    ],
    hospital_admin: [
      { label: 'Overview', to: '/app/hospital', icon: <LayoutDashboard className="w-4 h-4" /> },
      { label: 'Upload Report', to: '/app/hospital/upload-report', icon: <FileText className="w-4 h-4" /> },
      { label: 'Doctors & Staff', to: '/app/hospital/doctors', icon: <Stethoscope className="w-4 h-4" /> },
      { label: 'Departments', to: '/app/hospital/departments', icon: <Building2 className="w-4 h-4" /> },
      { label: 'Appointments', to: '/app/hospital/appointments', icon: <Calendar className="w-4 h-4" /> },
      { label: 'Notifications', to: '/app/notifications', icon: <Bell className="w-4 h-4" /> },
      { label: 'Settings', to: '/app/settings', icon: <Settings className="w-4 h-4" /> },
    ],
    super_admin: [
      { label: 'Platform Overview', to: '/app/admin', icon: <LayoutDashboard className="w-4 h-4" /> },
      { label: 'Verifications', to: '/app/admin/verifications', icon: <UserCheck className="w-4 h-4" /> },
      { label: 'Users', to: '/app/admin/users', icon: <Users className="w-4 h-4" /> },
      { label: 'Audit Logs', to: '/app/admin/audit-logs', icon: <ShieldCheck className="w-4 h-4" /> },
      { label: 'System Settings', to: '/app/admin/settings', icon: <Settings className="w-4 h-4" /> },
    ],
  };

  const navItems = navByRole[role] ?? navByRole.patient;

  async function handleLogout() {
    await logout();
    navigate('/login');
  }

  return (
    <div className="min-h-screen flex bg-[#F6F8FC] dark:bg-[#070B14] text-slate-900 dark:text-slate-100 relative overflow-x-hidden">
      {/* Subtle dynamic ambient glow */}
      <div className="pointer-events-none fixed inset-0 ambient-glow-primary opacity-80" aria-hidden="true" />

      {/* Desktop Sidebar */}
      <aside
        className={`hidden lg:flex flex-col shrink-0 border-r border-slate-200/80 dark:border-slate-800/80 bg-white/80 dark:bg-[#0B1120]/85 backdrop-blur-xl transition-all duration-200 z-20 ${
          collapsed ? 'w-[74px]' : 'w-[252px]'
        }`}
      >
        <div className="h-16 px-4 flex items-center justify-between border-b border-slate-200/80 dark:border-slate-800/70">
          {!collapsed && (
            <Link to="/" className="font-display text-lg font-bold tracking-tight whitespace-nowrap">
              DocMoh
            </Link>
          )}
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="p-2 rounded-xl text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/70 transition-colors"
          >
            {collapsed ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
          </button>
        </div>

        <nav aria-label="Workspace navigation" className="flex-1 p-3 space-y-1 overflow-y-auto">
          {navItems.map((item) => {
            const active =
              location.pathname === item.to ||
              (item.to !== `/app/${role === 'hospital_admin' ? 'hospital' : role === 'super_admin' ? 'admin' : role}` &&
                location.pathname.startsWith(item.to + '/'));
            return (
              <Link
                key={item.to}
                to={item.to}
                title={collapsed ? item.label : undefined}
                className={`flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-blue-600/12 text-blue-600 dark:bg-blue-500/15 dark:text-blue-400'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                <span className="shrink-0">{item.icon}</span>
                {!collapsed && <span className="truncate">{item.label}</span>}
                {!collapsed && item.to === '/app/notifications' && unreadCount > 0 && (
                  <span className="ml-auto text-xs font-mono text-blue-600 dark:text-blue-400 tabular-nums">
                    {unreadCount}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>

        <div className="p-3 border-t border-slate-200/80 dark:border-slate-800/70 space-y-2">
          {!collapsed && user && (
            <div className="px-3 py-2">
              <div className="text-sm font-medium truncate text-slate-900 dark:text-slate-100">
                {user.full_name}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 capitalize truncate">
                {user.role.replaceAll('_', ' ')}
              </div>
            </div>
          )}
          <button
            type="button"
            onClick={handleLogout}
            className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 transition-colors"
          >
            <LogOut className="w-4 h-4 shrink-0" />
            {!collapsed && <span>Sign Out</span>}
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-slate-950/60" onClick={() => setMobileMenuOpen(false)} />
          <aside className="relative w-72 max-w-[85vw] bg-white dark:bg-[#0B1120] border-r border-slate-200 dark:border-slate-800 flex flex-col z-10">
            <div className="h-16 px-5 flex items-center justify-between border-b border-slate-200 dark:border-slate-800">
              <span className="font-display text-lg font-bold">DocMoh</span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close sidebar"
                className="p-2 rounded-lg text-slate-500"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 p-4 space-y-1 overflow-y-auto">
              {navItems.map((item) => (
                <Link
                  key={item.to}
                  to={item.to}
                  onClick={() => setMobileMenuOpen(false)}
                  className={`flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium ${
                    location.pathname === item.to
                      ? 'bg-blue-500/15 text-blue-600 dark:text-blue-400'
                      : 'text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {item.icon}
                  <span>{item.label}</span>
                </Link>
              ))}
            </nav>
            <div className="p-4 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={handleLogout}
                className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium text-rose-600 dark:text-rose-400"
              >
                <LogOut className="w-4 h-4" />
                <span>Sign Out</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0 relative z-10">
        <header className="h-16 px-4 sm:px-8 border-b border-slate-200/80 dark:border-slate-800/70 bg-white/75 dark:bg-[#070B14]/75 backdrop-blur-xl flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open menu"
              className="lg:hidden p-2 rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <div className="text-xs text-slate-500 dark:text-slate-400 truncate">{breadcrumb}</div>
              <h1 className="font-display text-base sm:text-lg font-semibold truncate">{title}</h1>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <Link
              to="/app/notifications"
              aria-label="Notifications"
              className="relative p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800/70 text-slate-600 dark:text-slate-300 transition-colors"
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 px-1.5 py-0.5 text-[10px] font-mono font-semibold rounded-md bg-blue-600 text-white">
                  {unreadCount}
                </span>
              )}
            </Link>
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800/70 text-slate-600 dark:text-slate-300 transition-colors"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-8 max-w-7xl w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
