import { PublicHeader } from '../../components/ui/PublicHeader';

export function AboutPage() {
  return (
    <div className="min-h-screen bg-[#F6F8FC] dark:bg-[#070B14] text-slate-900 dark:text-slate-100 relative">
      <div className="pointer-events-none fixed inset-0 ambient-glow-primary" aria-hidden="true" />
      <PublicHeader />
      <main className="relative z-10 max-w-4xl mx-auto px-6 py-12 space-y-8">
        <div>
          <h1 className="font-display text-3xl font-bold">About DocMoh</h1>
          <p className="mt-3 text-slate-600 dark:text-slate-300 leading-relaxed">
            DocMoh ("Your Health. Your Records. Your Doctor.") unifies diagnostic records, doctor scheduling, video consultations, and digital prescriptions inside a consent-first platform.
          </p>
        </div>
        <div className="grid sm:grid-cols-2 gap-6">
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/80 dark:bg-[#0D1424]/80 p-6">
            <h2 className="font-display text-lg font-semibold">Patient Ownership</h2>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              Every diagnostic report is stored privately and shared only through explicit patient consent or active clinical appointments, backed by server-side access checks and audit logs.
            </p>
          </div>
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/80 dark:bg-[#0D1424]/80 p-6">
            <h2 className="font-display text-lg font-semibold">Educational AI Clarity</h2>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              DocMoh AI helps patients understand laboratory terminology and prepare informed questions for their physicians, without diagnosing conditions or replacing professional care.
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}

export function PrivacyPolicyPage() {
  return (
    <div className="min-h-screen bg-[#F6F8FC] dark:bg-[#070B14] text-slate-900 dark:text-slate-100 relative">
      <div className="pointer-events-none fixed inset-0 ambient-glow-primary" aria-hidden="true" />
      <PublicHeader />
      <main className="relative z-10 max-w-4xl mx-auto px-6 py-12 space-y-6">
        <h1 className="font-display text-3xl font-bold">Privacy Policy</h1>
        <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
          DocMoh enforces backend role-based access control, patient consent grants, private file storage with short-lived signed download URLs, and comprehensive access audit logging.
        </p>
        <section className="space-y-2 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">Data Protection Principles</h2>
          <p>
            Sensitive medical documents are isolated per patient. Doctors and hospital personnel are restricted by explicit consent grants and active clinical relationships. Patients may grant or revoke doctor record access at any time from Privacy & Consent settings.
          </p>
          <p>
            Before production deployment in India or other jurisdictions, operators must complete legal and regulatory readiness assessments under the Digital Personal Data Protection Act (DPDP) and applicable medical record retention laws.
          </p>
        </section>
      </main>
    </div>
  );
}

export function TermsPage() {
  return (
    <div className="min-h-screen bg-[#F6F8FC] dark:bg-[#070B14] text-slate-900 dark:text-slate-100 relative">
      <div className="pointer-events-none fixed inset-0 ambient-glow-primary" aria-hidden="true" />
      <PublicHeader />
      <main className="relative z-10 max-w-4xl mx-auto px-6 py-12 space-y-6">
        <h1 className="font-display text-3xl font-bold">Terms and Conditions</h1>
        <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
          DocMoh AI ("Understand Your Health") provides strictly educational explanations of laboratory documents and cannot diagnose diseases, prescribe medications, or replace licensed medical evaluation.
        </p>
        <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
          In a medical emergency, contact emergency medical services or visit the nearest emergency department immediately.
        </p>
      </main>
    </div>
  );
}
