import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, X } from 'lucide-react';
import { DashboardShell } from '../../components/ui/DashboardShell';
import { StatusText } from '../../components/ui/StatusText';
import { SkeletonRows } from '../../components/ui/Skeleton';
import { useToast } from '../../contexts/ToastContext';
import { apiFetch } from '../../services/api';

export function AdminDashboard() {
  const [analytics, setAnalytics] = useState<Record<string, number>>({});
  const [pendingHospitals, setPendingHospitals] = useState<Array<Record<string, string | number>>>([]);
  const [pendingDoctors, setPendingDoctors] = useState<Array<Record<string, string | number>>>([]);
  const [recentLogs, setRecentLogs] = useState<Array<Record<string, string | number>>>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      apiFetch<{ analytics: Record<string, number> }>('/admin/analytics'),
      apiFetch<{ hospitals: Array<Record<string, string | number>> }>('/admin/hospitals'),
      apiFetch<{ doctors: Array<Record<string, string | number>> }>('/admin/doctors'),
      apiFetch<{ logs: Array<Record<string, string | number>> }>('/admin/audit-logs'),
    ])
      .then(([aRes, hRes, dRes, lRes]) => {
        setAnalytics(aRes.analytics);
        setPendingHospitals(hRes.hospitals.filter((h) => h.verification_status === 'pending'));
        setPendingDoctors(dRes.doctors.filter((d) => d.verification_status === 'pending'));
        setRecentLogs(lRes.logs.slice(0, 6));
      })
      .finally(() => setLoading(false));
  }, []);

  return (
    <DashboardShell title="Super Admin Overview" breadcrumb="Platform Control / Analytics">
      {loading ? (
        <SkeletonRows count={3} />
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/85 dark:bg-[#0D1424]/85 p-5">
              <div className="text-xs text-slate-500">Registered Users</div>
              <div className="mt-2 font-mono text-2xl font-bold tabular-nums">{analytics.totalUsers ?? 0}</div>
            </div>
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/85 dark:bg-[#0D1424]/85 p-5">
              <div className="text-xs text-slate-500">Verified / Pending Hospitals</div>
              <div className="mt-2 font-mono text-2xl font-bold tabular-nums">
                {analytics.verifiedHospitals ?? 0} / {analytics.pendingHospitals ?? 0}
              </div>
            </div>
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/85 dark:bg-[#0D1424]/85 p-5">
              <div className="text-xs text-slate-500">Verified / Pending Doctors</div>
              <div className="mt-2 font-mono text-2xl font-bold tabular-nums">
                {analytics.verifiedDoctors ?? 0} / {analytics.pendingDoctors ?? 0}
              </div>
            </div>
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/85 dark:bg-[#0D1424]/85 p-5">
              <div className="text-xs text-slate-500">Appointments / Reports</div>
              <div className="mt-2 font-mono text-2xl font-bold tabular-nums">
                {analytics.totalAppointments ?? 0} / {analytics.totalReports ?? 0}
              </div>
            </div>
          </div>

          <div className="grid lg:grid-cols-2 gap-6">
            <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/85 dark:bg-[#0D1424]/85 p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-base font-semibold">Pending Credential Verifications</h2>
                <Link to="/app/admin/verifications" className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline">
                  Review queue →
                </Link>
              </div>
              {pendingHospitals.length === 0 && pendingDoctors.length === 0 ? (
                <p className="text-sm text-slate-500">All hospitals and doctors are currently reviewed.</p>
              ) : (
                <div className="divide-y divide-slate-200/70 dark:divide-slate-800/70 text-sm">
                  {pendingHospitals.map((h) => (
                    <div key={`h-${h.id}`} className="py-3 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="font-medium truncate">{String(h.name)}</div>
                        <div className="text-xs text-slate-500 truncate">Hospital · {String(h.city)}, {String(h.state)} · {String(h.email)}</div>
                      </div>
                      <StatusText status={String(h.verification_status)} />
                    </div>
                  ))}
                  {pendingDoctors.map((d) => (
                    <div key={`d-${d.user_id}`} className="py-3 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="font-medium truncate">{String(d.full_name)}</div>
                        <div className="text-xs text-slate-500 truncate">Doctor · {String(d.specialization)} · {String(d.registration_number)}</div>
                      </div>
                      <StatusText status={String(d.verification_status)} />
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/85 dark:bg-[#0D1424]/85 p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-base font-semibold">Recent Security Audit Events</h2>
                <Link to="/app/admin/audit-logs" className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline">
                  Full audit log →
                </Link>
              </div>
              <div className="divide-y divide-slate-200/70 dark:divide-slate-800/70 text-sm">
                {recentLogs.map((log) => (
                  <div key={String(log.id)} className="py-2.5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="font-mono text-xs font-medium truncate">{String(log.action)}</div>
                      <div className="text-xs text-slate-500 truncate">
                        {String(log.actor_name ?? 'System')} · {String(log.resource_type)} #{String(log.resource_id ?? '—')}
                      </div>
                    </div>
                    <span className="font-mono text-xs text-slate-500 shrink-0 tabular-nums">{String(log.timestamp ?? '')}</span>
                  </div>
                ))}
              </div>
            </section>
          </div>
        </div>
      )}
    </DashboardShell>
  );
}

export function AdminVerificationsPage() {
  const { pushToast } = useToast();
  const [hospitals, setHospitals] = useState<Array<Record<string, string | number>>>([]);
  const [doctors, setDoctors] = useState<Array<Record<string, string | number>>>([]);

  function load() {
    Promise.all([
      apiFetch<{ hospitals: typeof hospitals }>('/admin/hospitals'),
      apiFetch<{ doctors: typeof doctors }>('/admin/doctors'),
    ]).then(([hRes, dRes]) => {
      setHospitals(hRes.hospitals);
      setDoctors(dRes.doctors);
    });
  }

  useEffect(() => {
    load();
  }, []);

  async function verifyHospital(id: number, status: 'verified' | 'rejected') {
    await apiFetch(`/admin/hospitals/${id}/verify`, {
      method: 'PUT',
      body: JSON.stringify({ status }),
    });
    pushToast(`Hospital marked ${status}.`, 'success');
    load();
  }

  async function verifyDoctor(userId: number, status: 'verified' | 'rejected') {
    await apiFetch(`/admin/doctors/${userId}/verify`, {
      method: 'PUT',
      body: JSON.stringify({ status }),
    });
    pushToast(`Doctor marked ${status}.`, 'success');
    load();
  }

  return (
    <DashboardShell title="Hospital & Doctor Verifications" breadcrumb="Platform Control / Verifications">
      <div className="space-y-8">
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/85 dark:bg-[#0D1424]/85 p-6">
          <h2 className="font-display text-base font-semibold mb-4">Hospital Registrations</h2>
          <div className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
            {hospitals.map((h) => (
              <div key={h.id} className="py-3.5 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <div className="font-medium text-sm">{h.name}</div>
                  <div className="text-xs text-slate-500">{h.city}, {h.state} · {h.email}</div>
                </div>
                <div className="flex items-center gap-3">
                  <StatusText status={String(h.verification_status)} />
                  <button type="button" onClick={() => verifyHospital(Number(h.id), 'verified')} className="p-1.5 rounded-lg bg-emerald-600 text-white" aria-label={`Approve ${h.name}`}>
                    <Check className="w-3.5 h-3.5" />
                  </button>
                  <button type="button" onClick={() => verifyHospital(Number(h.id), 'rejected')} className="p-1.5 rounded-lg bg-rose-600 text-white" aria-label={`Reject ${h.name}`}>
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/85 dark:bg-[#0D1424]/85 p-6">
          <h2 className="font-display text-base font-semibold mb-4">Doctor Credentials</h2>
          <div className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
            {doctors.map((d) => (
              <div key={d.user_id} className="py-3.5 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <div className="font-medium text-sm">{d.full_name}</div>
                  <div className="text-xs text-slate-500">
                    {d.specialization} · Reg: <span className="font-mono">{d.registration_number}</span> · {d.qualifications}
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <StatusText status={String(d.verification_status)} />
                  <button type="button" onClick={() => verifyDoctor(Number(d.user_id), 'verified')} className="p-1.5 rounded-lg bg-emerald-600 text-white" aria-label={`Verify ${d.full_name}`}>
                    <Check className="w-3.5 h-3.5" />
                  </button>
                  <button type="button" onClick={() => verifyDoctor(Number(d.user_id), 'rejected')} className="p-1.5 rounded-lg bg-rose-600 text-white" aria-label={`Reject ${d.full_name}`}>
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </DashboardShell>
  );
}

export function AdminUsersPage() {
  const { pushToast } = useToast();
  const [users, setUsers] = useState<Array<Record<string, string | number>>>([]);

  function load() {
    apiFetch<{ users: typeof users }>('/admin/users').then((res) => setUsers(res.users));
  }
  useEffect(() => {
    load();
  }, []);

  async function toggleStatus(id: number, current: string) {
    const next = current === 'active' ? 'suspended' : 'active';
    try {
      await apiFetch(`/admin/users/${id}/status`, {
        method: 'PUT',
        body: JSON.stringify({ status: next }),
      });
      pushToast(`User status updated to ${next}.`, 'info');
      load();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to update user.', 'error');
    }
  }

  return (
    <DashboardShell title="User Management" breadcrumb="Platform Control / Users">
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/85 dark:bg-[#0D1424]/85 p-6 overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
              <th className="py-2.5 pr-4">Name</th>
              <th className="py-2.5 pr-4">Email</th>
              <th className="py-2.5 pr-4">Role</th>
              <th className="py-2.5 pr-4">Status</th>
              <th className="py-2.5">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
            {users.map((u) => (
              <tr key={u.id}>
                <td className="py-3 pr-4 font-medium">{u.full_name}</td>
                <td className="py-3 pr-4 font-mono text-xs">{u.email}</td>
                <td className="py-3 pr-4 text-xs capitalize">{String(u.role).replaceAll('_', ' ')}</td>
                <td className="py-3 pr-4"><StatusText status={String(u.account_status)} /></td>
                <td className="py-3">
                  {u.role !== 'super_admin' && (
                    <button
                      type="button"
                      onClick={() => toggleStatus(Number(u.id), String(u.account_status))}
                      className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
                    >
                      {u.account_status === 'active' ? 'Suspend' : 'Reactivate'}
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </DashboardShell>
  );
}

export function AdminAuditLogsPage() {
  const [logs, setLogs] = useState<Array<Record<string, string | number>>>([]);
  useEffect(() => {
    apiFetch<{ logs: typeof logs }>('/admin/audit-logs').then((res) => setLogs(res.logs));
  }, []);

  return (
    <DashboardShell title="Security Audit Logs" breadcrumb="Platform Control / Audit Logs">
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/85 dark:bg-[#0D1424]/85 p-6 overflow-x-auto">
        <table className="w-full text-xs text-left">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
              <th className="py-2.5 pr-4">Timestamp</th>
              <th className="py-2.5 pr-4">Actor</th>
              <th className="py-2.5 pr-4">Action</th>
              <th className="py-2.5 pr-4">Resource</th>
              <th className="py-2.5">IP</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
            {logs.map((l) => (
              <tr key={l.id}>
                <td className="py-2.5 pr-4 font-mono tabular-nums">{l.timestamp}</td>
                <td className="py-2.5 pr-4">{l.actor_email || 'System'}</td>
                <td className="py-2.5 pr-4 font-mono">{l.action}</td>
                <td className="py-2.5 pr-4 font-mono">{l.resource_type}:{l.resource_id}</td>
                <td className="py-2.5 font-mono">{l.ip_address}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </DashboardShell>
  );
}

export function AdminSettingsPage() {
  const { pushToast } = useToast();
  const [settings, setSettings] = useState<Array<{ key: string; value: string }>>([]);

  useEffect(() => {
    apiFetch<{ settings: typeof settings }>('/admin/settings').then((res) => setSettings(res.settings));
  }, []);

  async function saveSetting(key: string, value: string) {
    await apiFetch('/admin/settings', {
      method: 'PUT',
      body: JSON.stringify({ key, value }),
    });
    pushToast(`Updated ${key}.`, 'success');
  }

  return (
    <DashboardShell title="System Settings" breadcrumb="Platform Control / Settings">
      <div className="max-w-2xl rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/85 dark:bg-[#0D1424]/85 p-6 space-y-4">
        {settings.map((s, idx) => (
          <div key={s.key} className="flex flex-wrap items-center justify-between gap-3 py-2 border-b border-slate-200/70 dark:border-slate-800/70 last:border-0">
            <span className="font-mono text-xs">{s.key}</span>
            <div className="flex items-center gap-2">
              <input
                value={s.value}
                onChange={(e) => {
                  const val = e.target.value;
                  setSettings((prev) => prev.map((it, i) => (i === idx ? { ...it, value: val } : it)));
                }}
                aria-label={s.key}
                className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#070B14] text-xs font-mono"
              />
              <button type="button" onClick={() => saveSetting(s.key, s.value)} className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-blue-600 text-white">
                Save
              </button>
            </div>
          </div>
        ))}
      </div>
    </DashboardShell>
  );
}
