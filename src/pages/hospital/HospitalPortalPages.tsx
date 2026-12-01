import React, { useEffect, useState } from 'react';
import { Building2, Check, Plus, Search, Upload, X } from 'lucide-react';
import { DashboardShell } from '../../components/ui/DashboardShell';
import { StatusText } from '../../components/ui/StatusText';
import { SkeletonRows } from '../../components/ui/Skeleton';
import { useToast } from '../../contexts/ToastContext';
import { apiFetch } from '../../services/api';
import { REPORT_CATEGORIES } from '../patient/PatientReportsPages';
import type { AppointmentItem, HospitalItem } from '../../types';

export function HospitalDashboard() {
  const { pushToast } = useToast();
  const [hospital, setHospital] = useState<HospitalItem | null>(null);
  const [metrics, setMetrics] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [hours, setHours] = useState('');

  useEffect(() => {
    apiFetch<{ hospital: HospitalItem; metrics: Record<string, number> }>('/hospitals/me/analytics')
      .then((res) => {
        setHospital(res.hospital);
        setMetrics(res.metrics);
        setHours(res.hospital.operating_hours);
      })
      .finally(() => setLoading(false));
  }, []);

  async function saveHours(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/hospitals/me', {
        method: 'PUT',
        body: JSON.stringify({ operatingHours: hours }),
      });
      pushToast('Hospital operating hours updated.', 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to save.', 'error');
    }
  }

  return (
    <DashboardShell title={hospital?.name ?? 'Hospital Operations'} breadcrumb="Hospital Console / Overview">
      {loading ? (
        <SkeletonRows count={4} />
      ) : (
        <div className="space-y-8">
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/85 dark:bg-[#0D1424]/85 p-5">
              <div className="text-xs text-slate-500">Verified Doctors</div>
              <div className="mt-2 font-mono text-2xl font-bold tabular-nums">{metrics.totalDoctors ?? 0}</div>
            </div>
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/85 dark:bg-[#0D1424]/85 p-5">
              <div className="text-xs text-slate-500">Departments</div>
              <div className="mt-2 font-mono text-2xl font-bold tabular-nums">{metrics.totalDepartments ?? 0}</div>
            </div>
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/85 dark:bg-[#0D1424]/85 p-5">
              <div className="text-xs text-slate-500">Appointments</div>
              <div className="mt-2 font-mono text-2xl font-bold tabular-nums">{metrics.totalAppointments ?? 0}</div>
            </div>
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/85 dark:bg-[#0D1424]/85 p-5">
              <div className="text-xs text-slate-500">Completion Rate</div>
              <div className="mt-2 font-mono text-2xl font-bold tabular-nums">{metrics.completionRate ?? 0}%</div>
            </div>
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/85 dark:bg-[#0D1424]/85 p-5">
              <div className="text-xs text-slate-500">Reports Uploaded</div>
              <div className="mt-2 font-mono text-2xl font-bold tabular-nums">{metrics.totalReports ?? 0}</div>
            </div>
          </div>

          {hospital && (
            <form onSubmit={saveHours} className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/85 dark:bg-[#0D1424]/85 p-6 space-y-4 max-w-2xl">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-base font-semibold">Facility Profile & Hours</h2>
                <StatusText status={hospital.verification_status} />
              </div>
              <div className="text-xs text-slate-500">{hospital.address}, {hospital.city}, {hospital.state}</div>
              <div>
                <label className="block text-xs font-medium mb-1">Operating Hours</label>
                <input value={hours} onChange={(e) => setHours(e.target.value)} className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#070B14] text-sm" />
              </div>
              <button type="submit" className="px-4 py-2 rounded-xl text-sm font-semibold bg-blue-600 text-white">Update Facility</button>
            </form>
          )}
        </div>
      )}
    </DashboardShell>
  );
}

export function HospitalReportUploadPage() {
  const { pushToast } = useToast();
  const [searchQ, setSearchQ] = useState('');
  const [matches, setMatches] = useState<Array<{ id: number; full_name: string; email: string; phone: string; date_of_birth: string }>>([]);
  const [selectedPatient, setSelectedPatient] = useState<{ id: number; full_name: string; email: string; phone: string; date_of_birth: string } | null>(null);
  const [identityConfirmed, setIdentityConfirmed] = useState(false);

  const [reportTitle, setReportTitle] = useState('');
  const [reportCategory, setReportCategory] = useState(REPORT_CATEGORIES[0]);
  const [laboratoryName, setLaboratoryName] = useState('Aurora Clinical Diagnostics');
  const [reportDate, setReportDate] = useState(new Date().toISOString().slice(0, 10));
  const [file, setFile] = useState<File | null>(null);
  const [clinicalText, setClinicalText] = useState('');
  const [paramName, setParamName] = useState('');
  const [paramValue, setParamValue] = useState('');
  const [paramUnit, setParamUnit] = useState('');
  const [paramRef, setParamRef] = useState('');
  const [paramFlag, setParamFlag] = useState<'normal' | 'high' | 'low'>('normal');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (searchQ.trim().length < 2) {
      setMatches([]);
      return;
    }
    apiFetch<{ patients: typeof matches }>(`/hospitals/me/patients/search?q=${encodeURIComponent(searchQ)}`)
      .then((res) => setMatches(res.patients))
      .catch(() => setMatches([]));
  }, [searchQ]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedPatient || !identityConfirmed) {
      pushToast('Select a patient and confirm identity verification.', 'error');
      return;
    }
    setSubmitting(true);
    try {
      const fd = new FormData();
      fd.append('patientId', String(selectedPatient.id));
      fd.append('identityConfirmed', 'true');
      fd.append('reportTitle', reportTitle);
      fd.append('reportCategory', reportCategory);
      fd.append('laboratoryName', laboratoryName);
      fd.append('reportDate', reportDate);
      if (file) {
        fd.append('file', file);
      } else {
        fd.append('clinicalText', clinicalText);
      }
      if (paramName && paramValue) {
        fd.append(
          'parametersJson',
          JSON.stringify([{ name: paramName, value: paramValue, unit: paramUnit, referenceRange: paramRef, abnormalFlag: paramFlag }]),
        );
      }
      await apiFetch('/reports/upload', { method: 'POST', body: fd });
      pushToast(`Report published to ${selectedPatient.full_name}'s vault and notification sent.`, 'success');
      setReportTitle('');
      setFile(null);
      setClinicalText('');
      setParamName('');
      setParamValue('');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Upload failed.', 'error');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <DashboardShell title="Upload Patient Diagnostic Report" breadcrumb="Hospital Console / Upload Report">
      <form onSubmit={handleSubmit} className="max-w-3xl rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/85 dark:bg-[#0D1424]/85 p-6 space-y-6">
        {/* Step 1: Patient search & verification */}
        <div className="space-y-3">
          <h2 className="font-display text-base font-semibold">1. Search & Verify Patient Identity</h2>
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
            <input
              type="search"
              value={searchQ}
              onChange={(e) => setSearchQ(e.target.value)}
              placeholder="Search patient by name, email, or phone (e.g. Aarav)..."
              aria-label="Search patient"
              className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#070B14] text-sm"
            />
          </div>
          {matches.length > 0 && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-200 dark:divide-slate-800">
              {matches.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    setSelectedPatient(p);
                    setMatches([]);
                    setSearchQ(p.full_name);
                  }}
                  className="w-full text-left px-4 py-2.5 text-sm hover:bg-blue-500/10 flex justify-between"
                >
                  <span className="font-medium">{p.full_name}</span>
                  <span className="text-xs text-slate-500 font-mono">DOB {p.date_of_birth} · {p.phone}</span>
                </button>
              ))}
            </div>
          )}

          {selectedPatient && (
            <div className="rounded-xl border border-blue-500/30 bg-blue-500/10 p-4 space-y-2">
              <div className="text-sm font-semibold">
                Selected: {selectedPatient.full_name} (DOB: {selectedPatient.date_of_birth} · {selectedPatient.email})
              </div>
              <label className="flex items-center gap-2 text-xs cursor-pointer">
                <input type="checkbox" checked={identityConfirmed} onChange={(e) => setIdentityConfirmed(e.target.checked)} />
                <span>I confirm the patient&apos;s full name and date of birth match the laboratory order.</span>
              </label>
            </div>
          )}
        </div>

        {/* Step 2: Report details */}
        <div className="grid sm:grid-cols-2 gap-4 pt-4 border-t border-slate-200 dark:border-slate-800">
          <div>
            <label className="block text-xs font-medium mb-1">Report Title</label>
            <input required value={reportTitle} onChange={(e) => setReportTitle(e.target.value)} placeholder="e.g. Lipid Profile Panel" className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#070B14] text-sm" />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Category</label>
            <select value={reportCategory} onChange={(e) => setReportCategory(e.target.value)} className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#070B14] text-sm">
              {REPORT_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Laboratory Name</label>
            <input required value={laboratoryName} onChange={(e) => setLaboratoryName(e.target.value)} className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#070B14] text-sm" />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Report Date</label>
            <input type="date" required value={reportDate} onChange={(e) => setReportDate(e.target.value)} className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#070B14] text-sm font-mono" />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium mb-1">Upload PDF / Image File</label>
            <input type="file" accept=".pdf,.png,.jpg,.jpeg,.webp,.txt" onChange={(e) => setFile(e.target.files?.[0] ?? null)} className="text-sm" />
          </div>
          {!file && (
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium mb-1">Or Enter Structured Report Text (if no file attached)</label>
              <textarea rows={3} value={clinicalText} onChange={(e) => setClinicalText(e.target.value)} placeholder="Paste laboratory findings and reference ranges..." className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#070B14] text-sm" />
            </div>
          )}
        </div>

        {/* Optional key parameter */}
        <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
          <div className="text-xs font-semibold text-slate-500">Optional Primary Lab Parameter</div>
          <div className="grid sm:grid-cols-5 gap-2">
            <input value={paramName} onChange={(e) => setParamName(e.target.value)} placeholder="Parameter" className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#070B14] text-xs" />
            <input value={paramValue} onChange={(e) => setParamValue(e.target.value)} placeholder="Value" className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#070B14] text-xs" />
            <input value={paramUnit} onChange={(e) => setParamUnit(e.target.value)} placeholder="Unit" className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#070B14] text-xs" />
            <input value={paramRef} onChange={(e) => setParamRef(e.target.value)} placeholder="Ref Range" className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#070B14] text-xs" />
            <select value={paramFlag} onChange={(e) => setParamFlag(e.target.value as 'normal' | 'high' | 'low')} className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#070B14] text-xs">
              <option value="normal">Normal</option>
              <option value="high">High</option>
              <option value="low">Low</option>
            </select>
          </div>
        </div>

        <button type="submit" disabled={submitting} className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold bg-blue-600 hover:bg-blue-500 text-white">
          <Upload className="w-4 h-4" />
          <span>{submitting ? 'Publishing...' : 'Publish Medical Report'}</span>
        </button>
      </form>
    </DashboardShell>
  );
}

export function HospitalDepartmentsPage() {
  const { pushToast } = useToast();
  const [departments, setDepartments] = useState<Array<{ id: number; department_name: string; description: string }>>([]);
  const [name, setName] = useState('');
  const [desc, setDesc] = useState('');

  function load() {
    apiFetch<{ departments: typeof departments }>('/hospitals/me/analytics').then((res) =>
      setDepartments(res.departments),
    );
  }
  useEffect(() => {
    load();
  }, []);

  async function addDept(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/hospitals/me/departments', {
        method: 'POST',
        body: JSON.stringify({ departmentName: name, description: desc }),
      });
      pushToast('Department added.', 'success');
      setName('');
      setDesc('');
      load();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to add department.', 'error');
    }
  }

  return (
    <DashboardShell title="Hospital Departments" breadcrumb="Hospital Console / Departments">
      <div className="space-y-6 max-w-4xl">
        <form onSubmit={addDept} className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/85 dark:bg-[#0D1424]/85 p-6 flex flex-wrap gap-3">
          <input required value={name} onChange={(e) => setName(e.target.value)} placeholder="Department Name (e.g. Radiology)" className="flex-1 min-w-[180px] px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#070B14] text-sm" />
          <input value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="Short description" className="flex-1 min-w-[220px] px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#070B14] text-sm" />
          <button type="submit" className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-sm font-semibold bg-blue-600 text-white">
            <Plus className="w-4 h-4" /> Add Department
          </button>
        </form>

        <div className="grid sm:grid-cols-2 gap-4">
          {departments.map((d) => (
            <div key={d.id} className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/85 dark:bg-[#0D1424]/85 p-5">
              <div className="flex items-center gap-2 font-display font-semibold">
                <Building2 className="w-4 h-4 text-blue-500" />
                <span>{d.department_name}</span>
              </div>
              <p className="mt-1.5 text-xs text-slate-500">{d.description || 'Clinical department'}</p>
            </div>
          ))}
        </div>
      </div>
    </DashboardShell>
  );
}

export function HospitalDoctorsPage() {
  const { pushToast } = useToast();
  const [doctors, setDoctors] = useState<Array<Record<string, string | number>>>([]);
  const [staff, setStaff] = useState<Array<Record<string, string | number>>>([]);

  function load() {
    Promise.all([
      apiFetch<{ doctors: typeof doctors }>('/hospitals/me/doctors'),
      apiFetch<{ staff: typeof staff }>('/hospitals/me/staff'),
    ]).then(([dRes, sRes]) => {
      setDoctors(dRes.doctors);
      setStaff(sRes.staff);
    });
  }

  useEffect(() => {
    load();
  }, []);

  async function setAffiliation(affiliationId: number, status: 'approved' | 'rejected') {
    await apiFetch(`/hospitals/me/doctors/${affiliationId}`, {
      method: 'PUT',
      body: JSON.stringify({ status }),
    });
    pushToast(`Doctor affiliation ${status}.`, 'success');
    load();
  }

  return (
    <DashboardShell title="Doctors & Staff Management" breadcrumb="Hospital Console / Doctors & Staff">
      <div className="space-y-8">
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/85 dark:bg-[#0D1424]/85 p-6">
          <h2 className="font-display text-base font-semibold mb-4">Doctor Affiliations</h2>
          <div className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
            {doctors.map((d) => (
              <div key={d.affiliation_id} className="py-3.5 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <div className="font-medium text-sm">{d.full_name}</div>
                  <div className="text-xs text-slate-500">
                    {d.department_name} · {d.specialization} · Reg: {d.registration_number}
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <StatusText status={String(d.affiliation_status)} />
                  {d.affiliation_status === 'pending' && (
                    <>
                      <button type="button" onClick={() => setAffiliation(Number(d.affiliation_id), 'approved')} className="p-1.5 rounded-lg bg-emerald-600 text-white" aria-label="Approve doctor">
                        <Check className="w-3.5 h-3.5" />
                      </button>
                      <button type="button" onClick={() => setAffiliation(Number(d.affiliation_id), 'rejected')} className="p-1.5 rounded-lg bg-rose-600 text-white" aria-label="Reject doctor">
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/85 dark:bg-[#0D1424]/85 p-6">
          <h2 className="font-display text-base font-semibold mb-4">Authorized Staff Accounts</h2>
          <div className="divide-y divide-slate-200/70 dark:divide-slate-800/70 text-sm">
            {staff.map((s) => (
              <div key={s.id} className="py-3 flex flex-wrap justify-between gap-2">
                <div>
                  <div className="font-medium">{s.full_name}</div>
                  <div className="text-xs text-slate-500">{s.staff_role} · {s.email}</div>
                </div>
                <div className="text-xs font-mono text-slate-500">{s.permissions}</div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </DashboardShell>
  );
}

export function HospitalAppointmentsPage() {
  const [appointments, setAppointments] = useState<AppointmentItem[]>([]);
  useEffect(() => {
    apiFetch<{ appointments: AppointmentItem[] }>('/hospitals/me/appointments').then((res) =>
      setAppointments(res.appointments),
    );
  }, []);

  return (
    <DashboardShell title="Hospital Appointments" breadcrumb="Hospital Console / Appointments">
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/85 dark:bg-[#0D1424]/85 p-6 overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
              <th className="py-2.5 pr-4">Date & Time</th>
              <th className="py-2.5 pr-4">Patient</th>
              <th className="py-2.5 pr-4">Doctor</th>
              <th className="py-2.5 pr-4">Type</th>
              <th className="py-2.5">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
            {appointments.map((a) => (
              <tr key={a.id}>
                <td className="py-3 pr-4 font-mono text-xs tabular-nums">{a.appointment_date} {a.start_time}</td>
                <td className="py-3 pr-4 font-medium">{a.patient_name}</td>
                <td className="py-3 pr-4 text-xs">{a.doctor_name} ({a.specialization})</td>
                <td className="py-3 pr-4 text-xs capitalize">{a.consultation_type.replaceAll('_', ' ')}</td>
                <td className="py-3"><StatusText status={a.appointment_status} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </DashboardShell>
  );
}
