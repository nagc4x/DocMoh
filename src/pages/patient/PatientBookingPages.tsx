import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Calendar, Clock, Download, Pill, Video } from 'lucide-react';
import { DashboardShell } from '../../components/ui/DashboardShell';
import { StatusText } from '../../components/ui/StatusText';
import { SkeletonRows } from '../../components/ui/Skeleton';
import { EmptyState } from '../../components/ui/EmptyState';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { useToast } from '../../contexts/ToastContext';
import { apiFetch, getAccessToken } from '../../services/api';
import type { AppointmentItem, DoctorItem, PrescriptionRecord } from '../../types';

export function BookAppointmentPage() {
  const [searchParams] = useSearchParams();
  const { pushToast } = useToast();

  const [doctors, setDoctors] = useState<DoctorItem[]>([]);
  const [selectedDoctorId, setSelectedDoctorId] = useState<number>(
    Number(searchParams.get('doctorId') || 0),
  );
  const [selectedDate, setSelectedDate] = useState(
    searchParams.get('date') || '2026-12-07',
  );
  const [slots, setSlots] = useState<
    Array<{ startTime: string; endTime: string; available: boolean; reason?: string }>
  >([]);
  const [selectedSlot, setSelectedSlot] = useState<{ startTime: string; endTime: string } | null>(
    searchParams.get('time')
      ? { startTime: searchParams.get('time')!, endTime: '' }
      : null,
  );
  const [consultationType, setConsultationType] = useState<'in_person' | 'online'>('online');
  const [reason, setReason] = useState('');
  const [symptoms, setSymptoms] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [bookedAppt, setBookedAppt] = useState<AppointmentItem | null>(null);

  useEffect(() => {
    apiFetch<{ doctors: DoctorItem[] }>('/doctors').then((res) => {
      setDoctors(res.doctors);
      if (!selectedDoctorId && res.doctors.length > 0) {
        setSelectedDoctorId(res.doctors[0].id);
      }
    });
  }, []);

  useEffect(() => {
    if (!selectedDoctorId || !selectedDate) return;
    apiFetch<{
      slots: Array<{ startTime: string; endTime: string; available: boolean; reason?: string }>;
    }>(`/doctors/${selectedDoctorId}/availability?date=${selectedDate}`)
      .then((res) => setSlots(res.slots))
      .catch(() => setSlots([]));
  }, [selectedDoctorId, selectedDate]);

  const activeDoc = doctors.find((d) => d.id === selectedDoctorId);

  async function handleBook(e: React.FormEvent) {
    e.preventDefault();
    if (!activeDoc || !selectedSlot) {
      pushToast('Please select an available date and time slot.', 'error');
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiFetch<{ appointment: AppointmentItem }>('/appointments', {
        method: 'POST',
        body: JSON.stringify({
          doctorId: activeDoc.id,
          hospitalId: activeDoc.primary_hospital_id ?? 1,
          departmentId: activeDoc.department_id ?? undefined,
          appointmentDate: selectedDate,
          startTime: selectedSlot.startTime,
          endTime: selectedSlot.endTime || undefined,
          consultationType,
          consultationReason: reason,
          symptomsNotes: symptoms,
        }),
      });
      setBookedAppt(res.appointment);
      pushToast('Appointment request submitted.', 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to book slot.', 'error');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <DashboardShell title="Book Appointment" breadcrumb="Patient Portal / Book Appointment">
      {bookedAppt ? (
        <div className="max-w-xl mx-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-[#0D1424]/90 p-8 text-center space-y-4">
          <StatusText status={bookedAppt.appointment_status} label="Appointment Request Submitted" />
          <h2 className="font-display text-2xl font-bold">Booking #{bookedAppt.id} Recorded</h2>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Scheduled for <span className="font-mono">{bookedAppt.appointment_date}</span> at{' '}
            <span className="font-mono">{bookedAppt.start_time}–{bookedAppt.end_time}</span>. Your doctor has been notified.
          </p>
          <div className="pt-2 flex justify-center gap-3">
            <Link to="/app/patient/appointments" className="px-5 py-2.5 rounded-xl text-sm font-semibold bg-blue-600 text-white">
              View My Appointments
            </Link>
            <button
              type="button"
              onClick={() => {
                setBookedAppt(null);
                setReason('');
                setSymptoms('');
              }}
              className="px-5 py-2.5 rounded-xl text-sm font-medium border border-slate-200 dark:border-slate-700"
            >
              Book Another
            </button>
          </div>
        </div>
      ) : (
        <form onSubmit={handleBook} className="grid lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 space-y-6">
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/85 dark:bg-[#0D1424]/85 p-6 space-y-4">
              <h2 className="font-display text-base font-semibold">1. Select Doctor & Date</h2>
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="bk-doc" className="block text-xs font-medium mb-1">Specialist</label>
                  <select
                    id="bk-doc"
                    value={selectedDoctorId}
                    onChange={(e) => {
                      setSelectedDoctorId(Number(e.target.value));
                      setSelectedSlot(null);
                    }}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#070B14] text-sm"
                  >
                    {doctors.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.full_name} — {d.specialization} (₹{d.consultation_fee})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="bk-date" className="block text-xs font-medium mb-1">Date</label>
                  <input
                    id="bk-date"
                    type="date"
                    value={selectedDate}
                    onChange={(e) => {
                      setSelectedDate(e.target.value);
                      setSelectedSlot(null);
                    }}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#070B14] text-sm font-mono"
                  />
                </div>
              </div>

              <div>
                <div className="text-xs font-medium mb-2">2. Available Time Slots</div>
                {slots.length === 0 ? (
                  <p className="text-xs text-slate-500">No active clinic hours on this weekday. Select Monday–Saturday.</p>
                ) : (
                  <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                    {slots.map((s) => {
                      const active = selectedSlot?.startTime === s.startTime;
                      return (
                        <button
                          key={s.startTime}
                          type="button"
                          disabled={!s.available}
                          onClick={() => setSelectedSlot({ startTime: s.startTime, endTime: s.endTime })}
                          className={`px-3 py-2 rounded-xl text-xs font-mono border transition-colors ${
                            active
                              ? 'bg-blue-600 text-white border-blue-600'
                              : s.available
                                ? 'border-slate-200 dark:border-slate-700 hover:border-blue-500'
                                : 'border-slate-200/40 dark:border-slate-800/40 text-slate-400 line-through cursor-not-allowed'
                          }`}
                        >
                          {s.startTime}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/85 dark:bg-[#0D1424]/85 p-6 space-y-4">
              <h2 className="font-display text-base font-semibold">3. Consultation Details</h2>
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setConsultationType('online')}
                  className={`py-2.5 px-4 rounded-xl text-xs font-semibold border transition-colors ${
                    consultationType === 'online'
                      ? 'bg-blue-600 text-white border-blue-600'
                      : 'border-slate-200 dark:border-slate-700'
                  }`}
                >
                  Online Video Consultation
                </button>
                <button
                  type="button"
                  onClick={() => setConsultationType('in_person')}
                  className={`py-2.5 px-4 rounded-xl text-xs font-semibold border transition-colors ${
                    consultationType === 'in_person'
                      ? 'bg-blue-600 text-white border-blue-600'
                      : 'border-slate-200 dark:border-slate-700'
                  }`}
                >
                  In-Person Hospital Visit
                </button>
              </div>
              <div>
                <label htmlFor="bk-reason" className="block text-xs font-medium mb-1">Reason for Consultation</label>
                <input
                  id="bk-reason"
                  required
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="e.g. Follow-up on recent CBC blood test"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#070B14] text-sm"
                />
              </div>
              <div>
                <label htmlFor="bk-sym" className="block text-xs font-medium mb-1">Symptoms & Notes (Optional)</label>
                <textarea
                  id="bk-sym"
                  rows={3}
                  value={symptoms}
                  onChange={(e) => setSymptoms(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#070B14] text-sm"
                />
              </div>
            </div>
          </div>

          <div className="lg:col-span-5">
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/85 dark:bg-[#0D1424]/85 p-6 space-y-4 sticky top-24">
              <h2 className="font-display text-base font-semibold">Booking Summary</h2>
              {activeDoc && (
                <div className="space-y-2 text-sm">
                  <div className="font-semibold">{activeDoc.full_name}</div>
                  <div className="text-xs text-slate-500">
                    {activeDoc.specialization} · {activeDoc.hospital_name}
                  </div>
                  <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex justify-between text-xs">
                    <span className="text-slate-500">Selected Date</span>
                    <span className="font-mono">{selectedDate}</span>
                  </div>
                  <div className="flex justify-between text-xs">
                    <span className="text-slate-500">Time Slot</span>
                    <span className="font-mono">{selectedSlot ? selectedSlot.startTime : 'Not selected'}</span>
                  </div>
                  <div className="flex justify-between text-xs">
                    <span className="text-slate-500">Consultation Fee</span>
                    <span className="font-mono font-semibold">₹{activeDoc.consultation_fee}</span>
                  </div>
                </div>
              )}
              <button
                type="submit"
                disabled={submitting || !selectedSlot}
                className="w-full py-3 rounded-xl text-sm font-semibold bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white transition-colors"
              >
                {submitting ? 'Confirming Slot...' : 'Submit Appointment Request'}
              </button>
            </div>
          </div>
        </form>
      )}
    </DashboardShell>
  );
}

export function AppointmentsPage() {
  const { pushToast } = useToast();
  const [appointments, setAppointments] = useState<AppointmentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [cancelId, setCancelId] = useState<number | null>(null);
  const [rescheduleTarget, setRescheduleTarget] = useState<AppointmentItem | null>(null);
  const [newDate, setNewDate] = useState('2026-12-08');
  const [newTime, setNewTime] = useState('10:00');

  function load() {
    setLoading(true);
    apiFetch<{ appointments: AppointmentItem[] }>('/patients/me/appointments')
      .then((res) => setAppointments(res.appointments))
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    load();
  }, []);

  async function confirmCancel() {
    if (!cancelId) return;
    try {
      await apiFetch(`/appointments/${cancelId}/cancel`, { method: 'POST' });
      pushToast('Appointment cancelled.', 'info');
      setCancelId(null);
      load();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to cancel.', 'error');
    }
  }

  async function handleReschedule(e: React.FormEvent) {
    e.preventDefault();
    if (!rescheduleTarget) return;
    try {
      await apiFetch(`/appointments/${rescheduleTarget.id}/reschedule`, {
        method: 'PUT',
        body: JSON.stringify({ appointmentDate: newDate, startTime: newTime }),
      });
      pushToast('Appointment rescheduled.', 'success');
      setRescheduleTarget(null);
      load();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to reschedule.', 'error');
    }
  }

  return (
    <DashboardShell title="My Appointments" breadcrumb="Patient Portal / Appointments">
      <div className="space-y-6">
        <div className="flex justify-end">
          <Link to="/app/patient/book" className="px-4 py-2.5 rounded-xl text-sm font-semibold bg-blue-600 text-white">
            + Book Appointment
          </Link>
        </div>

        {loading ? (
          <SkeletonRows count={4} />
        ) : appointments.length === 0 ? (
          <EmptyState
            icon={<Calendar className="w-8 h-8" />}
            title="No appointments yet"
            description="Book an in-person or video consultation with a verified doctor."
          />
        ) : (
          <div className="space-y-4">
            {appointments.map((a) => (
              <div
                key={a.id}
                className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/85 dark:bg-[#0D1424]/85 p-5 flex flex-wrap items-center justify-between gap-4"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-3">
                    <span className="font-display font-semibold">{a.doctor_name}</span>
                    <span className="text-xs text-slate-500">{a.specialization}</span>
                    <StatusText status={a.appointment_status} />
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                    {a.appointment_date} · {a.start_time}–{a.end_time} · {a.hospital_name} · {a.consultation_type === 'online' ? 'Online Video' : 'In-Person'}
                  </div>
                  <div className="text-xs text-slate-600 dark:text-slate-300">Reason: {a.consultation_reason}</div>
                  {a.doctor_notes && (
                    <div className="text-xs text-emerald-600 dark:text-emerald-400">Doctor Notes: {a.doctor_notes}</div>
                  )}
                </div>

                <div className="flex flex-wrap gap-2">
                  {a.consultation_type === 'online' && ['confirmed', 'rescheduled'].includes(a.appointment_status) && (
                    <Link
                      to={`/app/video/${a.id}`}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-cyan-600 hover:bg-cyan-500 text-white"
                    >
                      <Video className="w-3.5 h-3.5" />
                      <span>Join Video</span>
                    </Link>
                  )}
                  {['pending', 'confirmed', 'rescheduled'].includes(a.appointment_status) && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setRescheduleTarget(a);
                          setNewDate(a.appointment_date);
                          setNewTime(a.start_time);
                        }}
                        className="px-3.5 py-2 rounded-xl text-xs font-medium border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        Reschedule
                      </button>
                      <button
                        type="button"
                        onClick={() => setCancelId(a.id)}
                        className="px-3.5 py-2 rounded-xl text-xs font-medium text-rose-600 dark:text-rose-400 border border-rose-500/30 hover:bg-rose-500/10"
                      >
                        Cancel
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {rescheduleTarget && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm">
          <form onSubmit={handleReschedule} className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1424] p-6 space-y-4">
            <h3 className="font-display text-lg font-semibold">Reschedule Appointment</h3>
            <div>
              <label className="block text-xs font-medium mb-1">New Date</label>
              <input type="date" required value={newDate} onChange={(e) => setNewDate(e.target.value)} className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#070B14] text-sm font-mono" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">New Time (HH:MM)</label>
              <input type="time" required value={newTime} onChange={(e) => setNewTime(e.target.value)} className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#070B14] text-sm font-mono" />
            </div>
            <div className="flex justify-end gap-3 pt-2">
              <button type="button" onClick={() => setRescheduleTarget(null)} className="px-4 py-2 rounded-xl text-sm border border-slate-200 dark:border-slate-700">Close</button>
              <button type="submit" className="px-4 py-2 rounded-xl text-sm font-semibold bg-blue-600 text-white">Save New Time</button>
            </div>
          </form>
        </div>
      )}

      <ConfirmDialog
        open={cancelId !== null}
        title="Cancel Appointment?"
        description="Your doctor will be notified and this time slot will be released."
        confirmLabel="Cancel Appointment"
        destructive
        onConfirm={confirmCancel}
        onCancel={() => setCancelId(null)}
      />
    </DashboardShell>
  );
}

export function PrescriptionsPage() {
  const [prescriptions, setPrescriptions] = useState<PrescriptionRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [dateFilter, setDateFilter] = useState('');

  useEffect(() => {
    apiFetch<{ prescriptions: PrescriptionRecord[] }>('/prescriptions')
      .then((res) => setPrescriptions(res.prescriptions))
      .finally(() => setLoading(false));
  }, []);

  const filtered = dateFilter
    ? prescriptions.filter((p) => p.created_at.startsWith(dateFilter))
    : prescriptions;

  async function downloadPrescription(id: number) {
    const token = getAccessToken();
    const res = await fetch(`/api/v1/prescriptions/${id}/download`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `DocMoh_Prescription_${id}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <DashboardShell title="Prescriptions" breadcrumb="Patient Portal / Prescriptions">
      <div className="space-y-6">
        <div className="flex items-center justify-between gap-4">
          <input
            type="date"
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
            aria-label="Filter prescriptions by date"
            className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1424] text-sm font-mono"
          />
          {dateFilter && (
            <button type="button" onClick={() => setDateFilter('')} className="text-xs text-blue-500 hover:underline">
              Clear date filter
            </button>
          )}
        </div>

        {loading ? (
          <SkeletonRows count={3} />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={<Pill className="w-8 h-8" />}
            title="No prescriptions found"
            description="Doctor-approved digital prescriptions will appear here after consultations."
          />
        ) : (
          <div className="space-y-5">
            {filtered.map((rx) => (
              <article
                key={rx.id}
                className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/85 dark:bg-[#0D1424]/85 p-6 space-y-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <div className="text-xs text-slate-500 font-mono">
                      #RX-{rx.id} · Version {rx.version} · {rx.created_at.slice(0, 10)}
                    </div>
                    <h2 className="mt-1 font-display text-lg font-semibold">{rx.clinical_assessment}</h2>
                    <div className="text-xs text-slate-500 mt-0.5">
                      Prescribed by {rx.doctor_name} ({rx.specialization}) · {rx.hospital_name || 'Telehealth'}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => downloadPrescription(rx.id)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download</span>
                  </button>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-sm text-left">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                        <th className="py-2 pr-4">Medicine</th>
                        <th className="py-2 pr-4">Dosage</th>
                        <th className="py-2 pr-4">Frequency</th>
                        <th className="py-2 pr-4">Duration</th>
                        <th className="py-2">Instructions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
                      {rx.items.map((it) => (
                        <tr key={it.id}>
                          <td className="py-2.5 pr-4 font-medium">{it.medicine_name}</td>
                          <td className="py-2.5 pr-4 font-mono text-xs">{it.dosage}</td>
                          <td className="py-2.5 pr-4 text-xs">{it.frequency}</td>
                          <td className="py-2.5 pr-4 text-xs">{it.duration}</td>
                          <td className="py-2.5 text-xs text-slate-500">{it.instructions || '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="pt-3 border-t border-slate-200/70 dark:border-slate-800/70 flex flex-wrap justify-between gap-2 text-xs text-slate-500">
                  <span>General Instructions: {rx.instructions || 'None'}</span>
                  {rx.follow_up_date && (
                    <span className="font-mono">Follow-up: {rx.follow_up_date}</span>
                  )}
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    </DashboardShell>
  );
}
