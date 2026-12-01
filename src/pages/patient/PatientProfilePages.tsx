import React, { useEffect, useState } from 'react';
import { ShieldCheck, Trash2, UserPlus } from 'lucide-react';
import { DashboardShell } from '../../components/ui/DashboardShell';
import { StatusText } from '../../components/ui/StatusText';
import { SkeletonRows } from '../../components/ui/Skeleton';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { apiFetch } from '../../services/api';
import type { DoctorItem, PatientConsentItem } from '../../types';

export function PatientProfilePage() {
  const { user, refreshUser } = useAuth();
  const { pushToast } = useToast();
  const profile = (user?.profile ?? {}) as Record<string, string | null | undefined>;

  const [fullName, setFullName] = useState(user?.full_name ?? '');
  const [phone, setPhone] = useState(user?.phone ?? '');
  const [bloodGroup, setBloodGroup] = useState(profile.blood_group ?? '');
  const [emergencyContact, setEmergencyContact] = useState(profile.emergency_contact ?? '');
  const [address, setAddress] = useState(profile.address ?? '');
  const [allergies, setAllergies] = useState(profile.allergies ?? '');
  const [existingConditions, setExistingConditions] = useState(profile.existing_conditions ?? '');
  const [currentMedications, setCurrentMedications] = useState(profile.current_medications ?? '');
  const [previousSurgeries, setPreviousSurgeries] = useState(profile.previous_surgeries ?? '');
  const [saving, setSaving] = useState(false);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await apiFetch('/patients/me', {
        method: 'PUT',
        body: JSON.stringify({
          fullName,
          phone,
          bloodGroup,
          emergencyContact,
          address,
          allergies,
          existingConditions,
          currentMedications,
          previousSurgeries,
        }),
      });
      await refreshUser();
      pushToast('Health profile updated and change history recorded.', 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to save profile.', 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <DashboardShell title="Personal Health Profile" breadcrumb="Patient Portal / Health Profile">
      <form onSubmit={handleSave} className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/85 dark:bg-[#0D1424]/85 p-6 space-y-5 max-w-4xl">
        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium mb-1">Full Name</label>
            <input value={fullName} onChange={(e) => setFullName(e.target.value)} className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#070B14] text-sm" />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Mobile Phone</label>
            <input value={phone} onChange={(e) => setPhone(e.target.value)} className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#070B14] text-sm" />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Blood Group</label>
            <input value={bloodGroup} onChange={(e) => setBloodGroup(e.target.value)} className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#070B14] text-sm" />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Emergency Contact</label>
            <input value={emergencyContact} onChange={(e) => setEmergencyContact(e.target.value)} className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#070B14] text-sm" />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium mb-1">Residential Address</label>
            <input value={address} onChange={(e) => setAddress(e.target.value)} className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#070B14] text-sm" />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Allergies</label>
            <textarea rows={2} value={allergies} onChange={(e) => setAllergies(e.target.value)} className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#070B14] text-sm" />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Existing Medical Conditions</label>
            <textarea rows={2} value={existingConditions} onChange={(e) => setExistingConditions(e.target.value)} className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#070B14] text-sm" />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Current Medications</label>
            <textarea rows={2} value={currentMedications} onChange={(e) => setCurrentMedications(e.target.value)} className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#070B14] text-sm" />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Previous Surgeries</label>
            <textarea rows={2} value={previousSurgeries} onChange={(e) => setPreviousSurgeries(e.target.value)} className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#070B14] text-sm" />
          </div>
        </div>
        <button
          type="submit"
          disabled={saving}
          className="px-5 py-2.5 rounded-xl text-sm font-semibold bg-blue-600 hover:bg-blue-500 text-white"
        >
          {saving ? 'Saving...' : 'Save Health Profile'}
        </button>
      </form>
    </DashboardShell>
  );
}

export function MedicalHistoryPage() {
  const [history, setHistory] = useState<{
    reports: Array<Record<string, string>>;
    appointments: Array<Record<string, string>>;
    prescriptions: Array<Record<string, string>>;
    profileChanges: Array<Record<string, string>>;
  } | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiFetch<typeof history>('/patients/me/history')
      .then((res) => setHistory(res))
      .finally(() => setLoading(false));
  }, []);

  return (
    <DashboardShell title="Medical History & Change Log" breadcrumb="Patient Portal / Medical History">
      {loading || !history ? (
        <SkeletonRows count={4} />
      ) : (
        <div className="space-y-6">
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/85 dark:bg-[#0D1424]/85 p-6">
            <h2 className="font-display text-base font-semibold mb-3">Profile & Medical Record Change History</h2>
            {history.profileChanges.length === 0 ? (
              <p className="text-xs text-slate-500">No profile updates recorded yet.</p>
            ) : (
              <div className="divide-y divide-slate-200/70 dark:divide-slate-800/70 text-sm">
                {history.profileChanges.map((c) => (
                  <div key={c.id} className="py-2.5 flex flex-wrap justify-between gap-2">
                    <div>
                      <span className="font-medium">{c.changed_field}:</span>{' '}
                      <span className="text-slate-500 line-through">{c.previous_value || 'Empty'}</span> →{' '}
                      <span className="text-emerald-600 dark:text-emerald-400">{c.new_value}</span>
                    </div>
                    <span className="font-mono text-xs text-slate-500">{c.changed_at}</span>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/85 dark:bg-[#0D1424]/85 p-6">
            <h2 className="font-display text-base font-semibold mb-3">Past & Scheduled Consultations</h2>
            <div className="divide-y divide-slate-200/70 dark:divide-slate-800/70 text-sm">
              {history.appointments.map((a) => (
                <div key={a.id} className="py-3">
                  <div className="flex justify-between">
                    <span className="font-medium">{a.doctor_name} ({a.specialization})</span>
                    <span className="font-mono text-xs text-slate-500">{a.appointment_date}</span>
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5">{a.consultation_reason}</div>
                  {a.doctor_notes && <div className="text-xs text-blue-600 dark:text-cyan-400 mt-1">Notes: {a.doctor_notes}</div>}
                </div>
              ))}
            </div>
          </section>
        </div>
      )}
    </DashboardShell>
  );
}

export function PrivacyConsentPage() {
  const { pushToast } = useToast();
  const [consents, setConsents] = useState<PatientConsentItem[]>([]);
  const [doctors, setDoctors] = useState<DoctorItem[]>([]);
  const [selectedDoctorId, setSelectedDoctorId] = useState<number>(0);
  const [permissionType, setPermissionType] = useState<'full_records' | 'reports_only' | 'consultation_only'>('full_records');
  const [revokeId, setRevokeId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);

  function load() {
    setLoading(true);
    Promise.all([
      apiFetch<{ consents: PatientConsentItem[] }>('/patients/me/consents'),
      apiFetch<{ doctors: DoctorItem[] }>('/doctors'),
    ])
      .then(([cRes, dRes]) => {
        setConsents(cRes.consents);
        setDoctors(dRes.doctors);
        if (dRes.doctors.length > 0 && !selectedDoctorId) {
          setSelectedDoctorId(dRes.doctors[0].id);
        }
      })
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    load();
  }, []);

  async function handleGrant(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedDoctorId) return;
    try {
      await apiFetch('/patients/me/consents', {
        method: 'POST',
        body: JSON.stringify({ doctorId: selectedDoctorId, permissionType }),
      });
      pushToast('Doctor record access granted.', 'success');
      load();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to grant consent.', 'error');
    }
  }

  async function confirmRevoke() {
    if (!revokeId) return;
    try {
      await apiFetch(`/patients/me/consents/${revokeId}`, { method: 'DELETE' });
      pushToast('Doctor access revoked.', 'info');
      setRevokeId(null);
      load();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to revoke consent.', 'error');
    }
  }

  return (
    <DashboardShell title="Privacy & Access Permissions" breadcrumb="Patient Portal / Privacy & Consent">
      <div className="space-y-6 max-w-4xl">
        <form onSubmit={handleGrant} className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/85 dark:bg-[#0D1424]/85 p-6 space-y-4">
          <div className="flex items-center gap-2 font-display text-base font-semibold">
            <ShieldCheck className="w-4 h-4 text-emerald-500" />
            <span>Grant Medical Record Access to a Verified Doctor</span>
          </div>
          <div className="grid sm:grid-cols-3 gap-3">
            <select
              value={selectedDoctorId}
              onChange={(e) => setSelectedDoctorId(Number(e.target.value))}
              aria-label="Select doctor to grant consent"
              className="sm:col-span-2 px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#070B14] text-sm"
            >
              {doctors.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.full_name} ({d.specialization})
                </option>
              ))}
            </select>
            <select
              value={permissionType}
              onChange={(e) => setPermissionType(e.target.value as typeof permissionType)}
              aria-label="Select permission scope"
              className="px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#070B14] text-sm"
            >
              <option value="full_records">Full Records</option>
              <option value="reports_only">Reports Only</option>
              <option value="consultation_only">Consultation Only</option>
            </select>
          </div>
          <button
            type="submit"
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold bg-blue-600 hover:bg-blue-500 text-white"
          >
            <UserPlus className="w-4 h-4" />
            <span>Grant Access</span>
          </button>
        </form>

        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/85 dark:bg-[#0D1424]/85 p-6">
          <h2 className="font-display text-base font-semibold mb-4">Doctor Access Permissions</h2>
          {loading ? (
            <SkeletonRows count={2} />
          ) : consents.length === 0 ? (
            <p className="text-sm text-slate-500">No explicit consent grants recorded yet.</p>
          ) : (
            <div className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
              {consents.map((c) => (
                <div key={c.id} className="py-3.5 flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <div className="font-medium text-sm">{c.doctor_name}</div>
                    <div className="text-xs text-slate-500">
                      {c.specialization} · Scope: {c.permission_type.replaceAll('_', ' ')} · Granted {c.granted_at.slice(0, 10)}
                    </div>
                  </div>
                  {c.revoked_at ? (
                    <StatusText status="rejected" label="Revoked" />
                  ) : (
                    <button
                      type="button"
                      onClick={() => setRevokeId(c.id)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium text-rose-600 dark:text-rose-400 border border-rose-500/30 hover:bg-rose-500/10"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Revoke</span>
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      <ConfirmDialog
        open={revokeId !== null}
        title="Revoke Doctor Access?"
        description="The doctor will no longer be able to view your longitudinal history unless linked to a confirmed appointment."
        confirmLabel="Revoke Access"
        destructive
        onConfirm={confirmRevoke}
        onCancel={() => setRevokeId(null)}
      />
    </DashboardShell>
  );
}
