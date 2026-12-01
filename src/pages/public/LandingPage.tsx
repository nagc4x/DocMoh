import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'motion/react';
import { ArrowRight, Building2, FileText, Lock, Sparkles, Stethoscope, Sun, Moon } from 'lucide-react';
import { PublicHeader } from '../../components/ui/PublicHeader';
import { StatusText } from '../../components/ui/StatusText';
import { useTheme } from '../../contexts/ThemeContext';
import { apiFetch } from '../../services/api';
import type { DoctorItem, HospitalItem } from '../../types';

export function LandingPage() {
  const { theme, toggleTheme } = useTheme();
  const [doctors, setDoctors] = useState<DoctorItem[]>([]);
  const [hospitals, setHospitals] = useState<HospitalItem[]>([]);

  useEffect(() => {
    apiFetch<{ doctors: DoctorItem[] }>('/doctors')
      .then((res) => setDoctors(res.doctors.slice(0, 3)))
      .catch(() => {});
    apiFetch<{ hospitals: HospitalItem[] }>('/hospitals?verifiedOnly=true')
      .then((res) => setHospitals(res.hospitals.slice(0, 2)))
      .catch(() => {});
  }, []);

  return (
    <div className="min-h-screen bg-[#F6F8FC] dark:bg-[#070B14] text-slate-900 dark:text-slate-100 relative overflow-x-hidden">
      <div className="pointer-events-none fixed inset-0 ambient-glow-primary" aria-hidden="true" />
      <PublicHeader />

      <main className="relative z-10">
        {/* Hero Split */}
        <section className="max-w-7xl mx-auto px-6 pt-12 pb-16 lg:pt-20 lg:pb-24">
          <div className="grid lg:grid-cols-12 gap-10 items-stretch">
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.25 }}
              className="lg:col-span-7 flex flex-col justify-between py-2"
            >
              <div>
                <p className="text-sm font-medium text-blue-600 dark:text-cyan-400">
                  Your Health. Your Records. Your Doctor.
                </p>
                <h1 className="mt-4 font-display text-4xl sm:text-5xl lg:text-[56px] font-bold tracking-tight leading-[1.08] text-slate-900 dark:text-white [text-wrap:balance]">
                  One calm medical record, connected to every doctor you trust.
                </h1>
                <p className="mt-6 text-base sm:text-lg text-slate-600 dark:text-slate-300 leading-relaxed max-w-2xl">
                  DocMoh brings diagnostic reports, structured DocMoh AI explanations, hospital discovery, smart slot booking, and digital prescriptions into one consent-first ecosystem.
                </p>

                <div className="mt-8 flex flex-wrap items-center gap-4">
                  <Link
                    to="/register"
                    className="inline-flex items-center gap-2 px-6 py-3.5 rounded-xl text-sm font-semibold bg-blue-600 hover:bg-blue-500 text-white shadow-lg shadow-blue-600/20 transition-all whitespace-nowrap"
                  >
                    <span>Create Health Account</span>
                    <ArrowRight className="w-4 h-4" />
                  </Link>
                  <Link
                    to="/doctors"
                    className="inline-flex items-center gap-2 px-5 py-3.5 rounded-xl text-sm font-medium border border-slate-300 dark:border-slate-700 hover:bg-slate-200/50 dark:hover:bg-slate-800/70 transition-colors whitespace-nowrap"
                  >
                    Find Verified Doctors
                  </Link>
                  <button
                    type="button"
                    onClick={toggleTheme}
                    aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
                    className="inline-flex items-center gap-2 px-4 py-3.5 rounded-xl text-sm font-medium border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-200/50 dark:hover:bg-slate-800/70 transition-colors whitespace-nowrap"
                  >
                    {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
                    <span>{theme === 'dark' ? 'Light Mode' : 'Dark Mode'}</span>
                  </button>
                </div>
              </div>

              <div className="mt-10 pt-8 border-t border-slate-200/80 dark:border-slate-800/80 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-slate-500 dark:text-slate-400">
                <span>Consent-gated doctor access</span>
                <span aria-hidden="true">·</span>
                <span>Private signed report links</span>
                <span aria-hidden="true">·</span>
                <span>Conflict-free slot scheduling</span>
              </div>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, scale: 0.98 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.3 }}
              className="lg:col-span-5 relative rounded-3xl overflow-hidden border border-slate-200/80 dark:border-slate-800/80 bg-slate-900 min-h-[320px]"
            >
              <img
                src="/src/assets/images/hero_docmoh_care_1796058102389.jpg"
                alt="Minimalist modern DocMoh clinical pavilion interior with ambient architectural lighting"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/25 to-transparent flex flex-col justify-end p-6">
                <div className="text-xs font-medium text-cyan-300">Unified Clinical Infrastructure</div>
                <div className="mt-1 font-display text-lg font-semibold text-white">
                  Patients, Doctors, Diagnostic Labs & Hospitals
                </div>
              </div>
            </motion.div>
          </div>

          {/* 4-Column Ecosystem Capabilities Strip */}
          <div className="mt-14 grid sm:grid-cols-2 lg:grid-cols-4 gap-5">
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800/90 bg-white/80 dark:bg-[#0D1424]/85 p-6">
              <FileText className="w-5 h-5 text-blue-500 mb-3" />
              <h2 className="font-display text-base font-semibold">01. Private Report Vault</h2>
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                Receive lab PDFs and imaging directly from verified hospitals, accessed through expiring signed links.
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800/90 bg-white/80 dark:bg-[#0D1424]/85 p-6">
              <Sparkles className="w-5 h-5 text-cyan-500 mb-3" />
              <h2 className="font-display text-base font-semibold">02. DocMoh AI Insights</h2>
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                Translate lab ranges and flagged biomarkers into plain English questions for your treating doctor.
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800/90 bg-white/80 dark:bg-[#0D1424]/85 p-6">
              <Stethoscope className="w-5 h-5 text-violet-500 mb-3" />
              <h2 className="font-display text-base font-semibold">03. Smart Slot Booking</h2>
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                Real-time interval validation prevents double booking across in-person and remote consultations.
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800/90 bg-white/80 dark:bg-[#0D1424]/85 p-6">
              <Lock className="w-5 h-5 text-emerald-500 mb-3" />
              <h2 className="font-display text-base font-semibold">04. Granular Consent</h2>
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                Doctors only inspect your records when you grant permission or confirm a clinical visit.
              </p>
            </div>
          </div>
        </section>

        {/* Verified Doctors Preview */}
        <section className="max-w-7xl mx-auto px-6 py-12 border-t border-slate-200/70 dark:border-slate-800/70">
          <div className="flex items-end justify-between gap-4 mb-8">
            <div>
              <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight">Verified Specialists</h2>
              <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
                Sample verified doctor profiles with live slot availability and online consultation support.
              </p>
            </div>
            <Link to="/doctors" className="text-sm font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap">
              Browse all doctors →
            </Link>
          </div>

          <div className="grid md:grid-cols-3 gap-6">
            {doctors.map((doc) => (
              <Link
                key={doc.id}
                to={`/doctors/${doc.id}`}
                className="group rounded-2xl border border-slate-200 dark:border-slate-800/90 bg-white/80 dark:bg-[#0D1424]/85 p-5 hover:border-blue-500/40 transition-all"
              >
                <div className="flex items-center gap-4">
                  <div className="w-16 h-16 rounded-2xl overflow-hidden bg-slate-800 shrink-0">
                    {doc.avatar_url ? (
                      <img
                        src={doc.avatar_url}
                        alt={doc.full_name}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-slate-400">
                        <Stethoscope className="w-6 h-6" />
                      </div>
                    )}
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-display text-base font-semibold truncate group-hover:text-blue-500 transition-colors">
                      {doc.full_name}
                    </h3>
                    <div className="text-xs text-slate-600 dark:text-slate-400 truncate">
                      {doc.specialization} · {doc.experience} yrs exp
                    </div>
                    <div className="mt-1">
                      <StatusText status={doc.verification_status} label="Verified" />
                    </div>
                  </div>
                </div>
                <div className="mt-4 pt-4 border-t border-slate-200/70 dark:border-slate-800/70 flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
                  <span className="truncate">{doc.hospital_name || 'Multi-Center'}</span>
                  <span className="font-mono font-medium text-slate-900 dark:text-slate-200 tabular-nums shrink-0">
                    ₹{doc.consultation_fee}
                  </span>
                </div>
              </Link>
            ))}
          </div>
        </section>

        {/* Verified Hospitals Preview */}
        <section className="max-w-7xl mx-auto px-6 py-12 border-t border-slate-200/70 dark:border-slate-800/70">
          <div className="flex items-end justify-between gap-4 mb-8">
            <div>
              <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight">Partner Hospitals</h2>
              <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
                Multi-department hospitals and diagnostic centers integrated directly with patient vaults.
              </p>
            </div>
            <Link to="/hospitals" className="text-sm font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap">
              Explore hospitals →
            </Link>
          </div>

          <div className="grid md:grid-cols-2 gap-6">
            {hospitals.map((h) => (
              <Link
                key={h.id}
                to={`/hospitals/${h.id}`}
                className="group grid sm:grid-cols-5 overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800/90 bg-white/80 dark:bg-[#0D1424]/85 hover:border-blue-500/40 transition-all"
              >
                <div className="sm:col-span-2 bg-slate-900 min-h-[180px]">
                  {h.logo_url ? (
                    <img
                      src={h.logo_url}
                      alt={h.name}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-slate-500">
                      <Building2 className="w-8 h-8" />
                    </div>
                  )}
                </div>
                <div className="sm:col-span-3 p-6 flex flex-col justify-between">
                  <div>
                    <StatusText status={h.verification_status} />
                    <h3 className="mt-2 font-display text-lg font-semibold group-hover:text-blue-500 transition-colors">
                      {h.name}
                    </h3>
                    <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400 line-clamp-2">
                      {h.description}
                    </p>
                  </div>
                  <div className="mt-4 pt-3 border-t border-slate-200/70 dark:border-slate-800/70 text-xs text-slate-500 dark:text-slate-400 flex items-center gap-2">
                    <span>{h.city}, {h.state}</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{h.department_count ?? 0} departments</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{h.doctor_count ?? 0} doctors</span>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-200 dark:border-slate-800/80 py-10 mt-10 relative z-10">
        <div className="max-w-7xl mx-auto px-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500 dark:text-slate-400">
          <div>DocMoh — Your Health. Your Records. Your Doctor. (Synthetic Demonstration Environment)</div>
          <div className="flex items-center gap-6">
            <Link to="/about" className="hover:text-slate-900 dark:hover:text-white">About</Link>
            <Link to="/privacy" className="hover:text-slate-900 dark:hover:text-white">Privacy Policy</Link>
            <Link to="/terms" className="hover:text-slate-900 dark:hover:text-white">Terms</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
