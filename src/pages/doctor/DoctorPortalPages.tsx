import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Calendar, Check, Clock, FileText, Pill, Plus, ShieldCheck, Trash2, Users, Video, X } from 'lucide-react';
import { DashboardShell } from '../../components/ui/DashboardShell';
import { StatusText } from '../../components/ui/StatusText';
import { SkeletonRows } from '../../components/ui/Skeleton';
import { EmptyState } from '../../components/ui/EmptyState';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { apiFetch } from '../../services/api';
import { REPORT_CATEGORIES } from '../patient/PatientReportsPages';
import type { AppointmentItem, MedicalReport, PrescriptionRecord } from '../../types';

export function DoctorDashboard() {
  const { user } = useAuth();
  const [appointments, setAppointments] = useState<AppointmentItem[]>([]);
  const [patientsCount, setPatientsCount] = useState(0);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    Promise.all([
      apiFetch<{ appointments: AppointmentItem[] }>('/doctors/me/appointments'),
      apiFetch<{ patients: unknown[] }>('/doctors/me/patients'),
    ])
      .then(([aRes, pRes]) => {
        setAppointments(aRes.appointments);
        setPatientsCount(pRes.patients.length);
      })
      .finally(() => setLoading(false));
  }, []);

  const todayStr = new Date().toISOString().slice(0, 10);
  const todayAppts = appointments.filter((a) => a.appointment_date === todayStr);
  const upcomingAppts = appointments.filter((a) => ['confirmed', 'rescheduled'].includes(a.appointment_status));
  const pendingAppts = appointments.filter((a) => a.appointment_status === 'pending');
  const completedAppts = appointments.filter((a) => a.appointment_status === 'completed');
  const profile = (user?.profile ?? {}) as Record<string, unknown>;

  return (
    <DashboardShell title={`Doctor Workspace · ${user?.full_name ?? ''}`} breadcrumb="Doctor Portal / Overview">
      {loading ? (
        <SkeletonRows count={4} />
      ) : (
        <div className="space-y-8">
          {profile.verification_status !== 'verified' && (
            <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm text-amber-800 dark:text-amber-200">
              Your medical credentials ({String(profile.registration_number ?? '')}) are currently{' '}
              <strong>{String(profile.verification_status ?? 'pending')}</strong>. Once approved by a Super Admin, patients can discover your profile and book slots.
            </div>
          )}

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/85 dark:bg-[#0D1424]/85 p-5">
              <div className="text-xs text-slate-500">Today&apos;s Appointments</div>
              <div className="mt-2 font-mono text-2xl font-bold tabular-nums">{todayAppts.length}</div>
            </div>
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/85 dark:bg-[#0D1424]/85 p-5">
              <div className="text-xs text-slate-500">Pending Requests</div>
              <div className="mt-2 font-mono text-2xl font-bold tabular-nums text-amber-500">{pendingAppts.length}</div>
            </div>
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/85 dark:bg-[#0D1424]/85 p-5">
              <div className="text-xs text-slate-500">Upcoming Confirmed</div>
              <div className="mt-2 font-mono text-2xl font-bold tabular-nums">{upcomingAppts.length}</div>
            </div>
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/85 dark:bg-[#0D1424]/85 p-5">
              <div className="text-xs text-slate-500">Completed / Authorized Patients</div>
              <div className="mt-2 font-mono text-2xl font-bold tabular-nums">
                {completedAppts.length} / {patientsCount}
              </div>
            </div>
          </div>

          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/85 dark:bg-[#0D1424]/85 p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-display text-base font-semibold">Appointment Queue</h2>
              <Link to="/app/doctor/appointments" className="text-xs text-blue-600 dark:text-blue-400 hover:underline">
                Manage all →
              </Link>
            </div>
            {appointments.length === 0 ? (
              <EmptyState title="No appointments scheduled" description="Incoming patient requests will appear here." />
            ) : (
              <div className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
                {appointments.slice(0, 6).map((a) => (
                  <div key={a.id} className="py-3 flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <div className="font-medium text-sm">{a.patient_name}</div>
                      <div className="text-xs text-slate-500 font-mono">
                        {a.appointment_date} · {a.start_time}–{a.end_time} · {a.consultation_type}
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <StatusText status={a.appointment_status} />
                      <Link
                        to={`/app/doctor/patients/${a.patient_id}`}
                        className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
                      >
                        Records →
                      </Link>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </DashboardShell>
  );
}

export function DoctorAppointmentsPage() {
  const { pushToast } = useToast();
  const [appointments, setAppointments] = useState<AppointmentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [completingAppt, setCompletingAppt] = useState<AppointmentItem | null>(null);
  const [doctorNotes, setDoctorNotes] = useState('');

  function load() {
    setLoading(true);
    apiFetch<{ appointments: AppointmentItem[] }>('/doctors/me/appointments')
      .then((res) => setAppointments(res.appointments))
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    load();
  }, []);

  async function action(id: number, endpoint: 'confirm' | 'reject') {
    try {
      await apiFetch(`/appointments/${id}/${endpoint}`, { method: 'POST' });
      pushToast(`Appointment ${endpoint === 'confirm' ? 'confirmed' : 'rejected'}.`, 'success');
      load();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Action failed.', 'error');
    }
  }

  async function submitComplete(e: React.FormEvent) {
    e.preventDefault();
    if (!completingAppt) return;
    try {
      await apiFetch(`/appointments/${completingAppt.id}/complete`, {
        method: 'POST',
        body: JSON.stringify({ doctorNotes }),
      });
      pushToast('Consultation marked completed.', 'success');
      setCompletingAppt(null);
      setDoctorNotes('');
      load();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to complete.', 'error');
    }
  }

  return (
    <DashboardShell title="Appointment Management" breadcrumb="Doctor Portal / Appointments">
      {loading ? (
        <SkeletonRows count={4} />
      ) : appointments.length === 0 ? (
        <EmptyState icon={<Calendar className="w-8 h-8" />} title="No appointments" description="Patient booking requests will appear here." />
      ) : (
        <div className="space-y-4">
          {appointments.map((a) => (
            <div key={a.id} className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/85 dark:bg-[#0D1424]/85 p-5 flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-3">
                  <span className="font-display font-semibold">{a.patient_name}</span>
                  <StatusText status={a.appointment_status} />
                </div>
                <div className="text-xs text-slate-500 font-mono">
                  {a.appointment_date} · {a.start_time}–{a.end_time} · {a.consultation_type === 'online' ? 'Online Video' : 'In-Person'} · {a.hospital_name}
                </div>
                <div className="text-xs text-slate-600 dark:text-slate-300">Reason: {a.consultation_reason}</div>
                {a.symptoms_notes && <div className="text-xs text-slate-500">Symptoms: {a.symptoms_notes}</div>}
              </div>

              <div className="flex flex-wrap gap-2">
                {a.appointment_status === 'pending' && (
                  <>
                    <button
                      type="button"
                      onClick={() => action(a.id, 'confirm')}
                      className="inline-flex items-center gap-1 px-3 py-2 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white"
                    >
                      <Check className="w-3.5 h-3.5" /> Confirm
                    </button>
                    <button
                      type="button"
                      onClick={() => action(a.id, 'reject')}
                      className="inline-flex items-center gap-1 px-3 py-2 rounded-xl text-xs font-medium border border-rose-500/40 text-rose-600 dark:text-rose-400"
                    >
                      <X className="w-3.5 h-3.5" /> Reject
                    </button>
                  </>
                )}
                {['confirmed', 'rescheduled'].includes(a.appointment_status) && (
                  <>
                    {a.consultation_type === 'online' && (
                      <Link
                        to={`/app/video/${a.id}`}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-cyan-600 hover:bg-cyan-500 text-white"
                      >
                        <Video className="w-3.5 h-3.5" /> Start Call
                      </Link>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setCompletingAppt(a);
                        setDoctorNotes(a.doctor_notes ?? '');
                      }}
                      className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-blue-600 hover:bg-blue-500 text-white"
                    >
                      Complete & Notes
                    </button>
                  </>
                )}
                {['confirmed', 'completed'].includes(a.appointment_status) && (
                  <Link
                    to={`/app/doctor/patients/${a.patient_id}`}
                    className="px-3.5 py-2 rounded-xl text-xs font-medium border border-slate-200 dark:border-slate-700"
                  >
                    Patient Records
                  </Link>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {completingAppt && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm">
          <form onSubmit={submitComplete} className="w-full max-w-lg rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1424] p-6 space-y-4">
            <h3 className="font-display text-lg font-semibold">Complete Consultation — {completingAppt.patient_name}</h3>
            <div>
              <label className="block text-xs font-medium mb-1">Consultation Notes</label>
              <textarea
                rows={4}
                required
                value={doctorNotes}
                onChange={(e) => setDoctorNotes(e.target.value)}
                placeholder="Clinical observations, assessment, and follow-up plan..."
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#070B14] text-sm"
              />
            </div>
            <div className="flex justify-end gap-3">
              <button type="button" onClick={() => setCompletingAppt(null)} className="px-4 py-2 rounded-xl text-sm border border-slate-200 dark:border-slate-700">Cancel</button>
              <button type="submit" className="px-4 py-2 rounded-xl text-sm font-semibold bg-blue-600 text-white">Mark Completed</button>
            </div>
          </form>
        </div>
      )}
    </DashboardShell>
  );
}

export function DoctorPatientsPage() {
  const [patients, setPatients] = useState<Array<Record<string, string | number>>>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiFetch<{ patients: Array<Record<string, string | number>> }>('/doctors/me/patients')
      .then((res) => setPatients(res.patients))
      .finally(() => setLoading(false));
  }, []);

  return (
    <DashboardShell title="Authorized Patients" breadcrumb="Doctor Portal / Authorized Patients">
      <div className="space-y-4">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white/70 dark:bg-[#0D1424]/70 px-4 py-3 text-xs text-slate-600 dark:text-slate-400 flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0" />
          <span>Only patients who granted explicit consent or have a confirmed/completed consultation with you are visible.</span>
        </div>

        {loading ? (
          <SkeletonRows count={3} />
        ) : patients.length === 0 ? (
          <EmptyState icon={<Users className="w-8 h-8" />} title="No authorized patients yet" description="Confirm an appointment or ask your patient to grant access in Privacy & Consent." />
        ) : (
          <div className="grid md:grid-cols-2 gap-4">
            {patients.map((p) => (
              <Link
                key={p.id}
                to={`/app/doctor/patients/${p.id}`}
                className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/85 dark:bg-[#0D1424]/85 p-5 hover:border-blue-500/40 transition-colors"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="font-display font-semibold">{p.full_name}</div>
                  <span className="text-xs text-emerald-600 dark:text-emerald-400 capitalize">
                    {String(p.access_basis).replaceAll('_', ' ')}
                  </span>
                </div>
                <div className="mt-1 text-xs text-slate-500">
                  {p.gender} · Blood Group: {p.blood_group || 'Unknown'} · DOB: {p.date_of_birth}
                </div>
                {p.allergies && <div className="mt-2 text-xs text-amber-600 dark:text-amber-400">Allergies: {p.allergies}</div>}
              </Link>
            ))}
          </div>
        )}
      </div>
    </DashboardShell>
  );
}

export function DoctorPatientDetailPage() {
  const { patientId } = useParams();
  const { pushToast } = useToast();
  const [data, setData] = useState<{
    patient: Record<string, string>;
    reports: MedicalReport[];
    prescriptions: PrescriptionRecord[];
  } | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  // Upload report for patient
  const [reportTitle, setReportTitle] = useState('');
  const [reportCategory, setReportCategory] = useState(REPORT_CATEGORIES[0]);
  const [clinicalText, setClinicalText] = useState('');

  // Quick Prescription
  const [clinicalAssessment, setClinicalAssessment] = useState('');
  const [medicineName, setMedicineName] = useState('');
  const [dosage, setDosage] = useState('');
  const [frequency, setFrequency] = useState('');
  const [duration, setDuration] = useState('');
  const [approved, setApproved] = useState(false);

  function load() {
    setLoading(true);
    setError('');
    apiFetch<typeof data>(`/doctors/me/patients/${patientId}/history`)
      .then((res) => setData(res))
      .catch((err) => setError(err instanceof Error ? err.message : 'Access denied.'))
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    load();
  }, [patientId]);

  async function handleDoctorReportUpload(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/reports/upload', {
        method: 'POST',
        body: JSON.stringify({
          patientId: Number(patientId),
          reportTitle,
          reportCategory,
          laboratoryName: 'Doctor Clinical Upload',
          identityConfirmed: true,
          clinicalText,
        }),
      });
      pushToast('Report uploaded and patient notified.', 'success');
      setReportTitle('');
      setClinicalText('');
      load();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Upload failed.', 'error');
    }
  }

  async function handlePrescribe(e: React.FormEvent) {
    e.preventDefault();
    if (!approved) {
      pushToast('Explicit doctor review and approval checkbox is required.', 'error');
      return;
    }
    try {
      await apiFetch('/prescriptions', {
        method: 'POST',
        body: JSON.stringify({
          patientId: Number(patientId),
          clinicalAssessment,
          doctorApproved: true,
          items: [{ medicineName, dosage, frequency, duration }],
        }),
      });
      pushToast('Signed prescription issued to patient.', 'success');
      setClinicalAssessment('');
      setMedicineName('');
      setDosage('');
      setFrequency('');
      setDuration('');
      setApproved(false);
      load();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to issue prescription.', 'error');
    }
  }

  async function openSignedReport(reportId: number) {
    try {
      const res = await apiFetch<{ signedDownloadUrl: string }>(`/reports/${reportId}`);
      const a = document.createElement('a');
      a.href = res.signedDownloadUrl;
      a.download = `report-${reportId}`;
      a.click();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to download report.', 'error');
    }
  }

  return (
    <DashboardShell title={data?.patient?.full_name ?? 'Patient Clinical Record'} breadcrumb="Doctor Portal / Patient Record">
      {loading ? (
        <SkeletonRows count={4} />
      ) : error || !data ? (
        <EmptyState title="Access Restricted" description={error || 'Unable to view patient records.'} />
      ) : (
        <div className="space-y-6">
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/85 dark:bg-[#0D1424]/85 p-6">
            <h2 className="font-display text-lg font-semibold">{data.patient.full_name}</h2>
            <div className="mt-1 text-xs text-slate-500">
              DOB: {data.patient.date_of_birth} · Gender: {data.patient.gender} · Blood Group: {data.patient.blood_group || 'Unknown'}
            </div>
            <div className="mt-3 grid sm:grid-cols-3 gap-3 text-xs">
              <div><strong>Allergies:</strong> {data.patient.allergies || 'None'}</div>
              <div><strong>Conditions:</strong> {data.patient.existing_conditions || 'None'}</div>
              <div><strong>Medications:</strong> {data.patient.current_medications || 'None'}</div>
            </div>
          </div>

          <div className="grid lg:grid-cols-2 gap-6">
            <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/85 dark:bg-[#0D1424]/85 p-6 space-y-4">
              <h3 className="font-display text-base font-semibold">Authorized Medical Reports</h3>
              {data.reports.length === 0 ? (
                <p className="text-xs text-slate-500">No reports available for this patient.</p>
              ) : (
                <div className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
                  {data.reports.map((r) => (
                    <div key={r.id} className="py-3 flex items-center justify-between gap-3">
                      <div>
                        <div className="text-sm font-medium">{r.report_title}</div>
                        <div className="text-xs text-slate-500">{r.report_category} · {r.report_date}</div>
                      </div>
                      <button
                        type="button"
                        onClick={() => openSignedReport(r.id)}
                        className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
                      >
                        Download
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <form onSubmit={handleDoctorReportUpload} className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
                <div className="text-xs font-semibold">Upload Diagnostic Note / Report</div>
                <input required value={reportTitle} onChange={(e) => setReportTitle(e.target.value)} placeholder="Report Title" className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#070B14] text-xs" />
                <select value={reportCategory} onChange={(e) => setReportCategory(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#070B14] text-xs">
                  {REPORT_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
                <textarea rows={2} required value={clinicalText} onChange={(e) => setClinicalText(e.target.value)} placeholder="Report findings text..." className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#070B14] text-xs" />
                <button type="submit" className="px-4 py-2 rounded-xl text-xs font-semibold bg-blue-600 text-white">Upload Report</button>
              </form>
            </section>

            <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/85 dark:bg-[#0D1424]/85 p-6 space-y-4">
              <h3 className="font-display text-base font-semibold">Issue Signed Digital Prescription</h3>
              <form onSubmit={handlePrescribe} className="space-y-3">
                <input required value={clinicalAssessment} onChange={(e) => setClinicalAssessment(e.target.value)} placeholder="Diagnosis / Clinical Assessment" className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#070B14] text-xs" />
                <div className="grid grid-cols-2 gap-2.5">
                  <input required value={medicineName} onChange={(e) => setMedicineName(e.target.value)} placeholder="Medicine Name" className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#070B14] text-xs" />
                  <input required value={dosage} onChange={(e) => setDosage(e.target.value)} placeholder="Dosage (e.g. 500 mg)" className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#070B14] text-xs" />
                  <input required value={frequency} onChange={(e) => setFrequency(e.target.value)} placeholder="Frequency (e.g. Twice daily)" className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#070B14] text-xs" />
                  <input required value={duration} onChange={(e) => setDuration(e.target.value)} placeholder="Duration (e.g. 7 days)" className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#070B14] text-xs" />
                </div>
                <label className="flex items-start gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                  <input type="checkbox" checked={approved} onChange={(e) => setApproved(e.target.checked)} className="mt-0.5" />
                  <span>I have personally reviewed this patient&apos;s clinical context and digitally approve this prescription.</span>
                </label>
                <button type="submit" className="px-4 py-2 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white">
                  Sign & Issue Prescription
                </button>
              </form>
            </section>
          </div>
        </div>
      )}
    </DashboardShell>
  );
}

export function DoctorPrescriptionsPage() {
  const [prescriptions, setPrescriptions] = useState<PrescriptionRecord[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiFetch<{ prescriptions: PrescriptionRecord[] }>('/prescriptions')
      .then((res) => setPrescriptions(res.prescriptions))
      .finally(() => setLoading(false));
  }, []);

  return (
    <DashboardShell title="Issued Prescriptions" breadcrumb="Doctor Portal / Prescriptions">
      {loading ? (
        <SkeletonRows count={3} />
      ) : prescriptions.length === 0 ? (
        <EmptyState icon={<Pill className="w-8 h-8" />} title="No prescriptions issued yet" description="Issue signed prescriptions directly from any authorized patient record." />
      ) : (
        <div className="space-y-4">
          {prescriptions.map((rx) => (
            <div key={rx.id} className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/85 dark:bg-[#0D1424]/85 p-5">
              <div className="flex justify-between text-xs text-slate-500 font-mono">
                <span>#RX-{rx.id} · Patient: {rx.patient_name}</span>
                <span>{rx.created_at.slice(0, 10)}</span>
              </div>
              <div className="mt-1 font-display font-semibold">{rx.clinical_assessment}</div>
              <div className="mt-2 text-xs text-slate-500">
                {rx.items.map((i) => `${i.medicine_name} (${i.dosage}, ${i.frequency}, ${i.duration})`).join(' · ')}
              </div>
            </div>
          ))}
        </div>
      )}
    </DashboardShell>
  );
}

export function DoctorAvailabilityPage() {
  const { pushToast } = useToast();
  const [windows, setWindows] = useState<Array<{ weekday: number; start_time: string; end_time: string; slot_duration: number; hospital_id: number }>>([]);
  const [blocked, setBlocked] = useState<Array<{ id: number; start_datetime: string; end_datetime: string; reason: string }>>([]);
  const [blockDate, setBlockDate] = useState('2026-12-10');
  const [blockReason, setBlockReason] = useState('Medical Conference');

  function load() {
    apiFetch<{ windows: typeof windows; blocked: typeof blocked }>('/doctors/me/availability')
      .then((res) => {
        setWindows(res.windows);
        setBlocked(res.blocked);
      });
  }

  useEffect(() => {
    load();
  }, []);

  async function addBlock(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/doctors/me/blocked-slots', {
        method: 'POST',
        body: JSON.stringify({
          startDatetime: `${blockDate}T00:00:00Z`,
          endDatetime: `${blockDate}T23:59:59Z`,
          reason: blockReason,
        }),
      });
      pushToast('Date blocked on your calendar.', 'success');
      load();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to block date.', 'error');
    }
  }

  async function removeBlock(id: number) {
    await apiFetch(`/doctors/me/blocked-slots/${id}`, { method: 'DELETE' });
    load();
  }

  const dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

  return (
    <DashboardShell title="Availability & Blocked Dates" breadcrumb="Doctor Portal / Availability">
      <div className="grid lg:grid-cols-2 gap-6">
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/85 dark:bg-[#0D1424]/85 p-6">
          <h2 className="font-display text-base font-semibold mb-4">Weekly Clinic Schedule</h2>
          <div className="divide-y divide-slate-200/70 dark:divide-slate-800/70 text-sm">
            {windows.map((w, idx) => (
              <div key={idx} className="py-2.5 flex justify-between">
                <span>{dayNames[w.weekday]}</span>
                <span className="font-mono text-xs">{w.start_time}–{w.end_time} ({w.slot_duration}m)</span>
              </div>
            ))}
          </div>
        </section>

        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/85 dark:bg-[#0D1424]/85 p-6 space-y-4">
          <h2 className="font-display text-base font-semibold">Block Holiday / Leave Date</h2>
          <form onSubmit={addBlock} className="flex flex-wrap gap-2.5">
            <input type="date" required value={blockDate} onChange={(e) => setBlockDate(e.target.value)} className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#070B14] text-sm font-mono" />
            <input required value={blockReason} onChange={(e) => setBlockReason(e.target.value)} placeholder="Reason" className="flex-1 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#070B14] text-sm" />
            <button type="submit" className="inline-flex items-center gap-1 px-4 py-2 rounded-xl text-sm font-semibold bg-blue-600 text-white">
              <Plus className="w-4 h-4" /> Block
            </button>
          </form>

          <div className="divide-y divide-slate-200/70 dark:divide-slate-800/70 text-sm">
            {blocked.map((b) => (
              <div key={b.id} className="py-2.5 flex items-center justify-between gap-3">
                <div>
                  <div className="font-mono text-xs">{b.start_datetime.slice(0, 10)}</div>
                  <div className="text-xs text-slate-500">{b.reason}</div>
                </div>
                <button type="button" onClick={() => removeBlock(b.id)} aria-label="Remove blocked date" className="text-rose-500 p-1">
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        </section>
      </div>
    </DashboardShell>
  );
}

export function DoctorProfileSettingsPage() {
  const { user, refreshUser } = useAuth();
  const { pushToast } = useToast();
  const profile = (user?.profile ?? {}) as Record<string, unknown>;
  const [qualifications, setQualifications] = useState(String(profile.qualifications ?? ''));
  const [specialization, setSpecialization] = useState(String(profile.specialization ?? ''));
  const [experience, setExperience] = useState(String(profile.experience ?? '0'));
  const [fee, setFee] = useState(String(profile.consultation_fee ?? '1000'));
  const [bio, setBio] = useState(String(profile.bio ?? ''));
  const [languages, setLanguages] = useState(String(profile.languages_spoken ?? 'English'));
  const [onlineEnabled, setOnlineEnabled] = useState(Boolean(profile.online_consultation_enabled));

  async function save(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/doctors/me/profile', {
        method: 'PUT',
        body: JSON.stringify({
          qualifications,
          specialization,
          experience: Number(experience),
          consultationFee: Number(fee),
          bio,
          languagesSpoken: languages,
          onlineConsultationEnabled: onlineEnabled,
        }),
      });
      await refreshUser();
      pushToast('Doctor profile updated.', 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to save.', 'error');
    }
  }

  return (
    <DashboardShell title="Doctor Profile" breadcrumb="Doctor Portal / Profile">
      <form onSubmit={save} className="max-w-2xl rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/85 dark:bg-[#0D1424]/85 p-6 space-y-4">
        <div className="text-xs text-slate-500 font-mono">
          Registration: {String(profile.registration_number ?? '')}
        </div>
        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="doc-prof-qual" className="block text-xs font-medium mb-1">Qualifications</label>
            <input id="doc-prof-qual" required value={qualifications} onChange={(e) => setQualifications(e.target.value)} className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#070B14] text-sm" />
          </div>
          <div>
            <label htmlFor="doc-prof-spec" className="block text-xs font-medium mb-1">Specialization</label>
            <input id="doc-prof-spec" required value={specialization} onChange={(e) => setSpecialization(e.target.value)} className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#070B14] text-sm" />
          </div>
          <div>
            <label htmlFor="doc-prof-exp" className="block text-xs font-medium mb-1">Years of Experience</label>
            <input id="doc-prof-exp" type="number" min={0} value={experience} onChange={(e) => setExperience(e.target.value)} className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#070B14] text-sm font-mono" />
          </div>
          <div>
            <label htmlFor="doc-prof-fee" className="block text-xs font-medium mb-1">Consultation Fee (₹)</label>
            <input id="doc-prof-fee" type="number" min={0} value={fee} onChange={(e) => setFee(e.target.value)} className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#070B14] text-sm font-mono" />
          </div>
        </div>
        <div>
          <label htmlFor="doc-prof-lang" className="block text-xs font-medium mb-1">Languages Spoken</label>
          <input id="doc-prof-lang" value={languages} onChange={(e) => setLanguages(e.target.value)} className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#070B14] text-sm" />
        </div>
        <div>
          <label htmlFor="doc-prof-bio" className="block text-xs font-medium mb-1">Professional Bio</label>
          <textarea id="doc-prof-bio" rows={3} value={bio} onChange={(e) => setBio(e.target.value)} className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#070B14] text-sm" />
        </div>
        <label className="flex items-center gap-2 text-sm cursor-pointer">
          <input type="checkbox" checked={onlineEnabled} onChange={(e) => setOnlineEnabled(e.target.checked)} />
          <span>Enable online video consultations</span>
        </label>
        <button type="submit" className="px-5 py-2.5 rounded-xl text-sm font-semibold bg-blue-600 text-white">Save Changes</button>
      </form>
    </DashboardShell>
  );
}
