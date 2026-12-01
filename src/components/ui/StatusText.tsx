import { CheckCircle2, Clock, AlertTriangle, XCircle } from 'lucide-react';

export function StatusText({
  status,
  label,
}: {
  status: string;
  label?: string;
}) {
  const s = status.toLowerCase();
  const display = label ?? status.replaceAll('_', ' ');

  if (['verified', 'confirmed', 'completed', 'approved', 'active', 'normal'].includes(s)) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-600 dark:text-emerald-400 capitalize whitespace-nowrap">
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
        <span>{display}</span>
      </span>
    );
  }
  if (['pending', 'rescheduled', 'scheduled', 'patient_uploaded', 'waiting_room'].includes(s)) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-600 dark:text-amber-400 capitalize whitespace-nowrap">
        <Clock className="w-3.5 h-3.5 shrink-0" />
        <span>{display}</span>
      </span>
    );
  }
  if (['high', 'low'].includes(s)) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-600 dark:text-amber-400 capitalize whitespace-nowrap">
        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
        <span>{display}</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-rose-600 dark:text-rose-400 capitalize whitespace-nowrap">
      <XCircle className="w-3.5 h-3.5 shrink-0" />
      <span>{display}</span>
    </span>
  );
}
