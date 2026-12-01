import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Calendar, FileText, Pill, Sparkles, Stethoscope, Video } from 'lucide-react';
import { DashboardShell } from '../../components/ui/DashboardShell';
import { StatusText } from '../../components/ui/StatusText';
import { SkeletonRows } from '../../components/ui/Skeleton';
import { EmptyState } from '../../components/ui/EmptyState';
import { useAuth } from '../../contexts/AuthContext';
import { apiFetch } from '../../services/api';
import type { AppointmentItem, MedicalReport, PrescriptionRecord } from '../../types';

export function PatientDashboard() {
  const { user } = useAuth();
  const [reports, setReports] = useState<MedicalReport[]>([]);
  const [appointments, setAppointments] = useState<AppointmentItem[]>([]);
  const [prescriptions, setPrescriptions] = useState<PrescriptionRecord[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    Promise.all([
      apiFetch<{ reports: MedicalReport[] }>('/patients/me/reports'),
      apiFetch<{ appointments: AppointmentItem[] }>('/patients/me/appointments'),
      apiFetch<{ prescriptions: PrescriptionRecord[] }>('/prescriptions'),
    ])
      .then(([rRes, aRes, pRes]) => {
        setReports(rRes.reports);
        setAppointments(aRes.appointments);
        setPrescriptions(pRes.prescriptions);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const profile = (user?.profile ?? {}) as Record<string, string | null | undefined>;
  const fieldsToCheck = [
    user?.full_name,
    user?.phone,
    profile.date_of_birth,
    profile.gender,
    profile.blood_group,
    profile.emergency_contact,
    profile.address,
    profile.allergies,
  ];
  const filledCount = fieldsToCheck.filter((v) => v && String(v).trim().length > 0).length;
  const completionPct = Math.round((filledCount / fieldsToCheck.length) * 100);

  const upcomingAppointments = appointments.filter((a) =>
    ['pending', 'confirmed', 'rescheduled'].includes(a.appointment_status),
  );
  const completedCount = appointments.filter((a) => a.appointment_status === 'completed').length;
  const nextAppt = upcomingAppointments[0];

  const timelineItems = [
    ...reports.map((r) => ({
      id: `rep-${r.id}`,
      date: r.report_date,
      kind: 'Medical Report',
      title: r.report_title,
      detail: `${r.report_category} · ${r.laboratory_name}`,
      to: `/app/patient/reports/${r.id}`,
    })),
    ...appointments.map((a) => ({
      id: `appt-${a.id}`,
      date: a.appointment_date,
      kind: 'Consultation',
      title: `${a.doctor_name} (${a.specialization})`,
      detail: `${a.consultation_type === 'online' ? 'Online Video' : 'In-person'} · ${a.appointment_status}`,
      to: '/app/patient/appointments',
    })),
    ...prescriptions.map((p) => ({
      id: `rx-${p.id}`,
      date: p.created_at.slice(0, 10),
      kind: 'Prescription',
      title: p.clinical_assessment,
      detail: `${p.doctor_name} · ${p.items.length} medicines`,
      to: '/app/patient/prescriptions',
    })),
  ].sort((a, b) => b.date.localeCompare(a.date));

  return (
    <DashboardShell title={`Welcome back, ${user?.full_name ?? 'Patient'}`} breadcrumb="Patient Portal / Overview">
      {loading ? (
        <SkeletonRows count={4} />
      ) : (
        <div className="space-y-8">
          {/* Top Metrics Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/85 dark:bg-[#0D1424]/85 p-5">
              <div className="text-xs text-slate-500 dark:text-slate-400">Medical Reports</div>
              <div className="mt-2 font-mono text-2xl font-bold tabular-nums">{reports.length}</div>
            </div>
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/85 dark:bg-[#0D1424]/85 p-5">
              <div className="text-xs text-slate-500 dark:text-slate-400">Upcoming Visits</div>
              <div className="mt-2 font-mono text-2xl font-bold tabular-nums">{upcomingAppointments.length}</div>
            </div>
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/85 dark:bg-[#0D1424]/85 p-5">
              <div className="text-xs text-slate-500 dark:text-slate-400">Completed Consultations</div>
              <div className="mt-2 font-mono text-2xl font-bold tabular-nums">{completedCount}</div>
            </div>
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/85 dark:bg-[#0D1424]/85 p-5">
              <div className="text-xs text-slate-500 dark:text-slate-400">Prescriptions</div>
              <div className="mt-2 font-mono text-2xl font-bold tabular-nums">{prescriptions.length}</div>
            </div>
          </div>

          {/* Primary Action & Profile Completion */}
          <div className="grid lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/85 dark:bg-[#0D1424]/85 p-6 active-card-glow">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="font-display text-lg font-semibold">Next Scheduled Appointment</h2>
                  {nextAppt ? (
                    <div className="mt-2 space-y-1">
                      <div className="text-sm font-medium">
                        {nextAppt.doctor_name} · {nextAppt.specialization}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                        {nextAppt.appointment_date} · {nextAppt.start_time}–{nextAppt.end_time} · {nextAppt.hospital_name}
                      </div>
                      <div className="pt-1">
                        <StatusText status={nextAppt.appointment_status} />
                      </div>
                    </div>
                  ) : (
                    <p className="mt-2 text-sm text-slate-500">No upcoming appointments booked.</p>
                  )}
                </div>

                <div className="flex flex-wrap gap-2.5">
                  {nextAppt && nextAppt.consultation_type === 'online' && nextAppt.appointment_status === 'confirmed' && (
                    <Link
                      to={`/app/video/${nextAppt.id}`}
                      className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold bg-cyan-600 hover:bg-cyan-500 text-white whitespace-nowrap"
                    >
                      <Video className="w-4 h-4" />
                      <span>Join Video</span>
                    </Link>
                  )}
                  <Link
                    to="/app/patient/book"
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold bg-blue-600 hover:bg-blue-500 text-white whitespace-nowrap"
                  >
                    <Calendar className="w-4 h-4" />
                    <span>Book Appointment</span>
                  </Link>
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/85 dark:bg-[#0D1424]/85 p-6 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-base font-semibold">Profile Completion</h2>
                  <span className="font-mono text-sm font-semibold text-blue-600 dark:text-cyan-400 tabular-nums">
                    {completionPct}%
                  </span>
                </div>
                <div className="mt-3 h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-blue-600 to-cyan-400 transition-all"
                    style={{ width: `${completionPct}%` }}
                  />
                </div>
                <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
                  Blood Group: {profile.blood_group || 'Not set'} · Allergies: {profile.allergies || 'None listed'}
                </p>
              </div>
              <Link to="/app/patient/profile" className="mt-4 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline">
                Update medical profile →
              </Link>
            </div>
          </div>

          {/* Quick Tools Row */}
          <div className="grid sm:grid-cols-3 gap-4">
            <Link
              to="/app/patient/ai"
              className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/80 dark:bg-[#0D1424]/80 p-5 hover:border-cyan-500/40 transition-colors"
            >
              <Sparkles className="w-5 h-5 text-cyan-500 mb-2.5" />
              <div className="font-display text-sm font-semibold">DocMoh AI — Understand Your Health</div>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Explain lab findings and prepare doctor questions.
              </p>
            </Link>
            <Link
              to="/app/patient/reports"
              className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/80 dark:bg-[#0D1424]/80 p-5 hover:border-blue-500/40 transition-colors"
            >
              <FileText className="w-5 h-5 text-blue-500 mb-2.5" />
              <div className="font-display text-sm font-semibold">Medical Reports Vault</div>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                View, upload, and download clinical documents.
              </p>
            </Link>
            <Link
              to="/doctors"
              className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/80 dark:bg-[#0D1424]/80 p-5 hover:border-violet-500/40 transition-colors"
            >
              <Stethoscope className="w-5 h-5 text-violet-500 mb-2.5" />
              <div className="font-display text-sm font-semibold">Discover Doctors & Hospitals</div>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Search verified specialists by city or department.
              </p>
            </Link>
          </div>

          {/* Recent Reports + Prescriptions */}
          <div className="grid lg:grid-cols-2 gap-6">
            <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/85 dark:bg-[#0D1424]/85 p-6">
              <div className="flex items-center justify-between mb-4">
                <h2 className="font-display text-base font-semibold">Recent Medical Reports</h2>
                <Link to="/app/patient/reports" className="text-xs text-blue-600 dark:text-blue-400 hover:underline">
                  View all
                </Link>
              </div>
              {reports.length === 0 ? (
                <EmptyState title="No reports yet" description="Reports uploaded by you or your hospital will appear here." />
              ) : (
                <div className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
                  {reports.slice(0, 4).map((r) => (
                    <Link
                      key={r.id}
                      to={`/app/patient/reports/${r.id}`}
                      className="py-3 flex items-center justify-between gap-4 hover:text-blue-500 transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-medium truncate">{r.report_title}</div>
                        <div className="text-xs text-slate-500 truncate">
                          {r.report_category} · {r.laboratory_name}
                        </div>
                      </div>
                      <span className="font-mono text-xs text-slate-500 tabular-nums shrink-0">{r.report_date}</span>
                    </Link>
                  ))}
                </div>
              )}
            </section>

            <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/85 dark:bg-[#0D1424]/85 p-6">
              <div className="flex items-center justify-between mb-4">
                <h2 className="font-display text-base font-semibold">Recent Prescriptions</h2>
                <Link to="/app/patient/prescriptions" className="text-xs text-blue-600 dark:text-blue-400 hover:underline">
                  View all
                </Link>
              </div>
              {prescriptions.length === 0 ? (
                <EmptyState
                  icon={<Pill className="w-6 h-6" />}
                  title="No prescriptions yet"
                  description="Signed prescriptions issued by your doctor will appear here."
                />
              ) : (
                <div className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
                  {prescriptions.slice(0, 4).map((rx) => (
                    <Link
                      key={rx.id}
                      to="/app/patient/prescriptions"
                      className="py-3 flex items-center justify-between gap-4 hover:text-blue-500 transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-medium truncate">{rx.clinical_assessment}</div>
                        <div className="text-xs text-slate-500 truncate">
                          {rx.doctor_name} · {rx.items.length} medicines
                        </div>
                      </div>
                      <span className="font-mono text-xs text-slate-500 tabular-nums shrink-0">
                        {rx.created_at.slice(0, 10)}
                      </span>
                    </Link>
                  ))}
                </div>
              )}
            </section>
          </div>

          {/* Chronological Health Timeline */}
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/85 dark:bg-[#0D1424]/85 p-6">
            <h2 className="font-display text-base font-semibold mb-4">Chronological Health Timeline</h2>
            {timelineItems.length === 0 ? (
              <p className="text-sm text-slate-500">No medical events recorded yet.</p>
            ) : (
              <div className="space-y-4">
                {timelineItems.slice(0, 8).map((ev) => (
                  <Link
                    key={ev.id}
                    to={ev.to}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-200/60 dark:border-slate-800/60 last:border-0 hover:text-blue-500 transition-colors"
                  >
                    <div>
                      <div className="text-xs text-blue-600 dark:text-cyan-400 font-medium">{ev.kind}</div>
                      <div className="text-sm font-medium">{ev.title}</div>
                      <div className="text-xs text-slate-500">{ev.detail}</div>
                    </div>
                    <div className="font-mono text-xs text-slate-500 tabular-nums shrink-0">{ev.date}</div>
                  </Link>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </DashboardShell>
  );
}
