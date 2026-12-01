import React, { useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Bell, CheckCheck, Mic, MicOff, PhoneOff, Video, VideoOff } from 'lucide-react';
import { DashboardShell } from '../../components/ui/DashboardShell';
import { EmptyState } from '../../components/ui/EmptyState';
import { StatusText } from '../../components/ui/StatusText';
import { useAuth } from '../../contexts/AuthContext';
import { useTheme } from '../../contexts/ThemeContext';
import { useToast } from '../../contexts/ToastContext';
import { apiFetch } from '../../services/api';
import type { AppointmentItem, NotificationItem } from '../../types';

export function VideoConsultationPage() {
  const { appointmentId } = useParams();
  const { user } = useAuth();
  const { pushToast } = useToast();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [appointment, setAppointment] = useState<AppointmentItem | null>(null);
  const [roomState, setRoomState] = useState<{
    configured: boolean;
    provider: string;
    roomId: string;
    roomUrl: string | null;
    meetingToken: string | null;
    status: string;
    message: string;
  } | null>(null);
  const [micOn, setMicOn] = useState(true);
  const [camOn, setCamOn] = useState(true);
  const [mediaError, setMediaError] = useState('');
  const [joinedWaitingRoom, setJoinedWaitingRoom] = useState(false);

  useEffect(() => {
    apiFetch<{ appointment: AppointmentItem }>(`/appointments/${appointmentId}`)
      .then((res) => setAppointment(res.appointment))
      .catch(() => {});

    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, [appointmentId]);

  async function startLocalPreviewAndJoin() {
    setMediaError('');
    try {
      if (navigator.mediaDevices?.getUserMedia) {
        const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
      }
    } catch {
      setMediaError('Camera or microphone permission was denied or unavailable on this device.');
    }

    try {
      const res = await apiFetch<NonNullable<typeof roomState>>('/video/join', {
        method: 'POST',
        body: JSON.stringify({ appointmentId: Number(appointmentId) }),
      });
      setRoomState(res);
      setJoinedWaitingRoom(true);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to join video session.', 'error');
    }
  }

  function toggleMic() {
    const next = !micOn;
    setMicOn(next);
    streamRef.current?.getAudioTracks().forEach((t) => {
      t.enabled = next;
    });
  }

  function toggleCam() {
    const next = !camOn;
    setCamOn(next);
    streamRef.current?.getVideoTracks().forEach((t) => {
      t.enabled = next;
    });
  }

  async function leaveCall() {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setJoinedWaitingRoom(false);
    await apiFetch('/video/end', {
      method: 'POST',
      body: JSON.stringify({ appointmentId: Number(appointmentId) }),
    }).catch(() => {});
    pushToast('Consultation room exited.', 'info');
  }

  return (
    <DashboardShell title={`Video Consultation #${appointmentId}`} breadcrumb="Telehealth / Consultation Room">
      <div className="max-w-4xl mx-auto space-y-6">
        {appointment && (
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/85 dark:bg-[#0D1424]/85 p-5 flex flex-wrap justify-between gap-4">
            <div>
              <div className="font-display font-semibold">
                {user?.role === 'doctor' ? appointment.patient_name : appointment.doctor_name}
              </div>
              <div className="text-xs text-slate-500 font-mono">
                {appointment.appointment_date} · {appointment.start_time}–{appointment.end_time} · {appointment.hospital_name}
              </div>
            </div>
            <div className="text-xs text-slate-500">Recording is disabled by default for patient privacy.</div>
          </div>
        )}

        <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-slate-950 overflow-hidden p-6 space-y-5 text-white">
          <div className="aspect-video rounded-2xl bg-slate-900 border border-slate-800 overflow-hidden relative flex items-center justify-center">
            <video ref={videoRef} autoPlay muted playsInline className="w-full h-full object-cover" />
            {!joinedWaitingRoom && (
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center p-6 bg-slate-950/75">
                <Video className="w-10 h-10 text-cyan-400 mb-3" />
                <h2 className="font-display text-lg font-semibold">Telehealth Waiting Room</h2>
                <p className="mt-1 text-xs text-slate-400 max-w-md">
                  Verify your camera and microphone before connecting to the encrypted consultation room.
                </p>
                <button
                  type="button"
                  onClick={startLocalPreviewAndJoin}
                  className="mt-5 px-5 py-2.5 rounded-xl text-sm font-semibold bg-blue-600 hover:bg-blue-500 text-white"
                >
                  Enter Waiting Room & Check Media
                </button>
              </div>
            )}
          </div>

          {mediaError && (
            <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-200">
              {mediaError}
            </div>
          )}

          {roomState && !roomState.configured && (
            <div className="rounded-xl border border-amber-500/40 bg-amber-500/15 p-4 text-xs text-amber-100 leading-relaxed">
              <strong>Integration Required ({roomState.provider}):</strong> {roomState.message}
            </div>
          )}

          {roomState?.configured && roomState.roomUrl && (
            <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/15 p-4 text-xs text-emerald-100 flex flex-wrap items-center justify-between gap-3">
              <span>Encrypted Daily WebRTC room active: {roomState.roomId}</span>
              <span className="font-mono">Token issued</span>
            </div>
          )}

          <div className="flex items-center justify-center gap-3">
            <button
              type="button"
              onClick={toggleMic}
              aria-label={micOn ? 'Mute microphone' : 'Unmute microphone'}
              className={`p-3 rounded-xl border ${micOn ? 'border-slate-700 bg-slate-800' : 'border-rose-500 bg-rose-600'}`}
            >
              {micOn ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={toggleCam}
              aria-label={camOn ? 'Turn camera off' : 'Turn camera on'}
              className={`p-3 rounded-xl border ${camOn ? 'border-slate-700 bg-slate-800' : 'border-rose-500 bg-rose-600'}`}
            >
              {camOn ? <Video className="w-4 h-4" /> : <VideoOff className="w-4 h-4" />}
            </button>
            {joinedWaitingRoom && (
              <button
                type="button"
                onClick={leaveCall}
                className="inline-flex items-center gap-2 px-4 py-3 rounded-xl text-xs font-semibold bg-rose-600 hover:bg-rose-500 text-white"
              >
                <PhoneOff className="w-4 h-4" /> Leave Call
              </button>
            )}
          </div>
        </div>
      </div>
    </DashboardShell>
  );
}

export function NotificationsPage() {
  const { pushToast } = useToast();
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [prefs, setPrefs] = useState({ in_app: 1, email_enabled: 1, sms_enabled: 0 });

  function load() {
    apiFetch<{ notifications: NotificationItem[]; preferences?: typeof prefs }>('/notifications').then((res) => {
      setNotifications(res.notifications);
      if (res.preferences) setPrefs(res.preferences);
    });
  }

  useEffect(() => {
    load();
  }, []);

  async function markAllRead() {
    await apiFetch('/notifications/read-all', { method: 'PUT' });
    load();
  }

  async function markOne(id: number) {
    await apiFetch(`/notifications/${id}/read`, { method: 'PUT' });
    load();
  }

  async function savePrefs(next: typeof prefs) {
    setPrefs(next);
    await apiFetch('/notifications/preferences', {
      method: 'PUT',
      body: JSON.stringify({
        inApp: Boolean(next.in_app),
        emailEnabled: Boolean(next.email_enabled),
        smsEnabled: Boolean(next.sms_enabled),
      }),
    });
    pushToast('Notification preferences saved.', 'success');
  }

  return (
    <DashboardShell title="Notifications" breadcrumb="Account / Notifications">
      <div className="grid lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-4">
          <div className="flex justify-end">
            <button type="button" onClick={markAllRead} className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline">
              <CheckCheck className="w-4 h-4" /> Mark all as read
            </button>
          </div>
          {notifications.length === 0 ? (
            <EmptyState icon={<Bell className="w-8 h-8" />} title="All caught up" description="No notifications at the moment." />
          ) : (
            <div className="space-y-3">
              {notifications.map((n) => (
                <div
                  key={n.id}
                  className={`rounded-2xl border p-4 flex items-start justify-between gap-4 ${
                    n.is_read
                      ? 'border-slate-200 dark:border-slate-800 bg-white/60 dark:bg-[#0D1424]/60'
                      : 'border-blue-500/40 bg-white dark:bg-[#0D1424]'
                  }`}
                >
                  <div>
                    <div className="text-sm font-semibold">{n.title}</div>
                    <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">{n.message}</p>
                    <div className="mt-1.5 font-mono text-[11px] text-slate-400">{n.created_at}</div>
                  </div>
                  {!n.is_read && (
                    <button type="button" onClick={() => markOne(n.id)} className="text-xs text-blue-600 dark:text-blue-400 whitespace-nowrap">
                      Mark read
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        <aside className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/85 dark:bg-[#0D1424]/85 p-6 h-fit space-y-3">
          <h2 className="font-display text-base font-semibold">Preferences</h2>
          <p className="text-xs text-slate-500">Sensitive medical details are never included in email or SMS alerts.</p>
          <label className="flex items-center gap-2 text-sm cursor-pointer">
            <input type="checkbox" checked={Boolean(prefs.in_app)} onChange={(e) => savePrefs({ ...prefs, in_app: e.target.checked ? 1 : 0 })} />
            <span>In-app notifications</span>
          </label>
          <label className="flex items-center gap-2 text-sm cursor-pointer">
            <input type="checkbox" checked={Boolean(prefs.email_enabled)} onChange={(e) => savePrefs({ ...prefs, email_enabled: e.target.checked ? 1 : 0 })} />
            <span>Email alerts</span>
          </label>
          <label className="flex items-center gap-2 text-sm cursor-pointer">
            <input type="checkbox" checked={Boolean(prefs.sms_enabled)} onChange={(e) => savePrefs({ ...prefs, sms_enabled: e.target.checked ? 1 : 0 })} />
            <span>SMS / OTP reminders</span>
          </label>
        </aside>
      </div>
    </DashboardShell>
  );
}

export function SettingsPage() {
  const { user, refreshUser } = useAuth();
  const { theme, setTheme } = useTheme();
  const { pushToast } = useToast();
  const [otp, setOtp] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [loginHistory, setLoginHistory] = useState<
    Array<{
      id: number;
      status: string;
      ip_address: string;
      user_agent: string;
      logged_in_at: string;
      failure_reason?: string;
    }>
  >([]);

  useEffect(() => {
    apiFetch<{ loginHistory: typeof loginHistory }>('/auth/login-history')
      .then((res) => setLoginHistory(res.loginHistory))
      .catch(() => {});
  }, []);

  async function verifyEmail() {
    await apiFetch('/auth/verify-email', { method: 'POST' });
    await refreshUser();
    pushToast('Email verification confirmed.', 'success');
  }

  async function verifyOtp(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/auth/verify-otp', { method: 'POST', body: JSON.stringify({ otp }) });
      await refreshUser();
      pushToast('Mobile number verified.', 'success');
      setOtp('');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'OTP verification failed.', 'error');
    }
  }

  async function changePassword(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/auth/reset-password', { method: 'POST', body: JSON.stringify({ newPassword }) });
      pushToast('Password updated securely.', 'success');
      setNewPassword('');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Password update failed.', 'error');
    }
  }

  return (
    <DashboardShell title="Account Settings" breadcrumb="Account / Settings">
      <div className="max-w-3xl space-y-6">
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/85 dark:bg-[#0D1424]/85 p-6 space-y-3">
          <h2 className="font-display text-base font-semibold">Appearance</h2>
          <div className="flex gap-3">
            <button type="button" onClick={() => setTheme('dark')} className={`px-4 py-2 rounded-xl text-sm font-medium border ${theme === 'dark' ? 'bg-blue-600 text-white border-blue-600' : 'border-slate-200 dark:border-slate-700'}`}>
              Midnight Dark
            </button>
            <button type="button" onClick={() => setTheme('light')} className={`px-4 py-2 rounded-xl text-sm font-medium border ${theme === 'light' ? 'bg-blue-600 text-white border-blue-600' : 'border-slate-200 dark:border-slate-700'}`}>
              Clinical Light
            </button>
          </div>
        </section>

        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/85 dark:bg-[#0D1424]/85 p-6 space-y-4">
          <h2 className="font-display text-base font-semibold">Contact Verification</h2>
          <div className="flex items-center justify-between text-sm">
            <span>Email ({user?.email}): {user?.email_verified ? 'Verified' : 'Unverified'}</span>
            {!user?.email_verified && (
              <button type="button" onClick={verifyEmail} className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline">
                Verify Email
              </button>
            )}
          </div>
          {!user?.phone_verified && (
            <form onSubmit={verifyOtp} className="flex flex-wrap gap-2 items-center">
              <input value={otp} onChange={(e) => setOtp(e.target.value)} placeholder="Enter OTP (demo: 123456)" className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#070B14] text-xs font-mono" />
              <button type="submit" className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-blue-600 text-white">Verify Mobile</button>
            </form>
          )}
        </section>

        <form onSubmit={changePassword} className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/85 dark:bg-[#0D1424]/85 p-6 space-y-3">
          <h2 className="font-display text-base font-semibold">Update Password</h2>
          <input type="password" required value={newPassword} onChange={(e) => setNewPassword(e.target.value)} placeholder="New strong password (8+ chars, A-Z, a-z, 0-9)" className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#070B14] text-sm" />
          <button type="submit" className="px-4 py-2 rounded-xl text-sm font-semibold bg-blue-600 text-white">Update Password</button>
        </form>

        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/85 dark:bg-[#0D1424]/85 p-6 space-y-3 overflow-x-auto">
          <h2 className="font-display text-base font-semibold">Recent Login Activity</h2>
          {loginHistory.length === 0 ? (
            <p className="text-xs text-slate-500">No recorded sign-in events yet.</p>
          ) : (
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <th className="py-2 pr-4 font-medium">Timestamp</th>
                  <th className="py-2 pr-4 font-medium">Outcome</th>
                  <th className="py-2 pr-4 font-medium">IP Address</th>
                  <th className="py-2 font-medium">Client</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
                {loginHistory.map((row) => (
                  <tr key={row.id}>
                    <td className="py-2.5 pr-4 font-mono tabular-nums whitespace-nowrap">{row.logged_in_at}</td>
                    <td className="py-2.5 pr-4">
                      <StatusText status={row.status === 'success' ? 'verified' : 'rejected'} label={row.status} />
                    </td>
                    <td className="py-2.5 pr-4 font-mono">{row.ip_address}</td>
                    <td className="py-2.5 text-slate-500 max-w-xs truncate">{row.user_agent || 'Direct Client'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </div>
    </DashboardShell>
  );
}
