import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { PublicHeader, getDashboardPathForRole } from '../../components/ui/PublicHeader';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';

const DEMO_ACCOUNTS = [
  {
    label: 'Patient (Aarav Mehta)',
    email: 'patient@docmoh.demo',
    pw: 'DocMohPatient#2026',
    note: 'Reports, DocMoh AI, Appointments, Consents',
  },
  {
    label: 'Doctor (Dr. Ananya Kapoor)',
    email: 'dr.kapoor@docmoh.demo',
    pw: 'DocMohDoctor#2026',
    note: 'Schedule, Authorized Patients, Prescriptions',
  },
  {
    label: 'Hospital Admin (Aurora Center)',
    email: 'hospital@docmoh.demo',
    pw: 'DocMohHosp#2026',
    note: 'Departments, Report Upload, Operations',
  },
  {
    label: 'Super Admin',
    email: 'admin@docmoh.demo',
    pw: 'DocMohAdmin#2026',
    note: 'Verifications, Users, Security Audit Logs',
  },
];

export function LoginPage() {
  const { login } = useAuth();
  const { pushToast } = useToast();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const u = await login(email, password);
      pushToast(`Signed in as ${u.full_name}`, 'success');
      navigate(getDashboardPathForRole(u.role));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setSubmitting(false);
    }
  }

  async function quickDemoSignIn(demoEmail: string, demoPw: string) {
    setEmail(demoEmail);
    setPassword(demoPw);
    setError('');
    setSubmitting(true);
    try {
      const u = await login(demoEmail, demoPw);
      pushToast(`Signed in as ${u.full_name} (Synthetic Demo)`, 'success');
      navigate(getDashboardPathForRole(u.role));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#F6F8FC] dark:bg-[#070B14] text-slate-900 dark:text-slate-100 relative">
      <div className="pointer-events-none fixed inset-0 ambient-glow-primary" aria-hidden="true" />
      <PublicHeader />
      <main className="relative z-10 max-w-5xl mx-auto px-6 py-12 grid lg:grid-cols-12 gap-10 items-start">
        <div className="lg:col-span-6 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white/85 dark:bg-[#0D1424]/85 p-8">
          <h1 className="font-display text-2xl font-bold">Sign in to DocMoh</h1>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
            Access your personal health records, clinical workspace, or hospital console.
          </p>

          {error && (
            <div role="alert" className="mt-5 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-600 dark:text-rose-300">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label htmlFor="login-email" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                Email address
              </label>
              <input
                id="login-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#070B14] text-sm"
              />
            </div>

            <div>
              <label htmlFor="login-password" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                Password
              </label>
              <input
                id="login-password"
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter password"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#070B14] text-sm"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3 rounded-xl text-sm font-semibold bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white transition-colors"
            >
              {submitting ? 'Signing in...' : 'Sign In'}
            </button>
          </form>

          <p className="mt-6 text-xs text-slate-500 dark:text-slate-400">
            New to DocMoh?{' '}
            <Link to="/register" className="text-blue-600 dark:text-blue-400 font-medium hover:underline">
              Create an account
            </Link>
          </p>
        </div>

        <div className="lg:col-span-6 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white/70 dark:bg-[#0D1424]/70 p-8">
          <h2 className="font-display text-lg font-semibold">Synthetic Demonstration Accounts</h2>
          <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
            Use these clearly marked synthetic accounts to explore all four role-isolated portals against the live relational database.
          </p>

          <div className="mt-5 space-y-3">
            {DEMO_ACCOUNTS.map((acc) => (
              <button
                key={acc.email}
                type="button"
                disabled={submitting}
                onClick={() => quickDemoSignIn(acc.email, acc.pw)}
                className="w-full text-left rounded-2xl border border-slate-200 dark:border-slate-800 hover:border-blue-500/50 bg-white dark:bg-[#070B14]/70 p-4 transition-all"
              >
                <div className="flex items-center justify-between gap-3">
                  <span className="text-sm font-semibold">{acc.label}</span>
                  <span className="text-xs font-medium text-blue-600 dark:text-blue-400">Sign in →</span>
                </div>
                <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  {acc.email} · {acc.note}
                </div>
              </button>
            ))}
          </div>
        </div>
      </main>
    </div>
  );
}

export function RegisterPage() {
  const { register } = useAuth();
  const { pushToast } = useToast();
  const navigate = useNavigate();

  const [role, setRole] = useState<'patient' | 'doctor' | 'hospital_admin'>('patient');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [privacyConsent, setPrivacyConsent] = useState(false);
  const [termsConsent, setTermsConsent] = useState(false);

  // Patient
  const [dateOfBirth, setDateOfBirth] = useState('1994-05-10');
  const [gender, setGender] = useState('Female');
  const [emergencyContact, setEmergencyContact] = useState('');
  const [bloodGroup, setBloodGroup] = useState('');
  const [address, setAddress] = useState('');
  const [allergies, setAllergies] = useState('');
  const [existingConditions, setExistingConditions] = useState('');

  // Doctor
  const [registrationNumber, setRegistrationNumber] = useState('');
  const [qualifications, setQualifications] = useState('');
  const [specialization, setSpecialization] = useState('Cardiology');
  const [experience, setExperience] = useState('5');
  const [consultationFee, setConsultationFee] = useState('800');
  const [languagesSpoken, setLanguagesSpoken] = useState('English');
  const [bio, setBio] = useState('');

  // Hospital
  const [hospitalName, setHospitalName] = useState('');
  const [hospitalCity, setHospitalCity] = useState('');
  const [hospitalState, setHospitalState] = useState('');
  const [hospitalAddress, setHospitalAddress] = useState('');
  const [hospitalDescription, setHospitalDescription] = useState('');

  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (!privacyConsent || !termsConsent) {
      setError('You must accept the Privacy Policy and Terms & Conditions to register.');
      return;
    }
    setSubmitting(true);
    try {
      const payload: Record<string, unknown> = {
        role,
        fullName,
        email,
        phone,
        password,
        privacyConsent: true,
        termsConsent: true,
      };
      if (role === 'patient') {
        Object.assign(payload, {
          dateOfBirth,
          gender,
          emergencyContact,
          bloodGroup,
          address,
          allergies,
          existingConditions,
        });
      } else if (role === 'doctor') {
        Object.assign(payload, {
          registrationNumber,
          qualifications,
          specialization,
          experience: Number(experience),
          consultationFee: Number(consultationFee),
          languagesSpoken,
          bio,
        });
      } else {
        Object.assign(payload, {
          hospitalName,
          hospitalCity,
          hospitalState,
          hospitalAddress,
          hospitalDescription,
        });
      }
      const u = await register(payload);
      pushToast('Account created successfully.', 'success');
      navigate(getDashboardPathForRole(u.role));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#F6F8FC] dark:bg-[#070B14] text-slate-900 dark:text-slate-100 relative">
      <div className="pointer-events-none fixed inset-0 ambient-glow-primary" aria-hidden="true" />
      <PublicHeader />
      <main className="relative z-10 max-w-3xl mx-auto px-6 py-10">
        <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white/85 dark:bg-[#0D1424]/85 p-8">
          <h1 className="font-display text-2xl font-bold">Create a DocMoh Account</h1>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
            Select your account type to get started.
          </p>

          <div className="mt-6 grid grid-cols-3 gap-2 p-1 rounded-xl bg-slate-100 dark:bg-[#070B14] border border-slate-200 dark:border-slate-800">
            {[
              { id: 'patient', label: 'Patient' },
              { id: 'doctor', label: 'Doctor' },
              { id: 'hospital_admin', label: 'Hospital' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setRole(tab.id as typeof role)}
                className={`py-2 px-3 rounded-lg text-xs font-semibold transition-colors ${
                  role === tab.id
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {error && (
            <div role="alert" className="mt-5 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-600 dark:text-rose-300">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="reg-name" className="block text-xs font-medium mb-1.5">Full Name</label>
                <input id="reg-name" required value={fullName} onChange={(e) => setFullName(e.target.value)} className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#070B14] text-sm" />
              </div>
              <div>
                <label htmlFor="reg-email" className="block text-xs font-medium mb-1.5">Email</label>
                <input id="reg-email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#070B14] text-sm" />
              </div>
              <div>
                <label htmlFor="reg-phone" className="block text-xs font-medium mb-1.5">Mobile Number</label>
                <input id="reg-phone" required value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+91-9876500000" className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#070B14] text-sm" />
              </div>
              <div>
                <label htmlFor="reg-password" className="block text-xs font-medium mb-1.5">Password (8+ chars, A-Z, a-z, 0-9)</label>
                <input id="reg-password" type="password" required value={password} onChange={(e) => setPassword(e.target.value)} className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#070B14] text-sm" />
              </div>
            </div>

            {role === 'patient' && (
              <div className="grid sm:grid-cols-2 gap-4 pt-2 border-t border-slate-200 dark:border-slate-800">
                <div>
                  <label htmlFor="reg-dob" className="block text-xs font-medium mb-1.5">Date of Birth</label>
                  <input id="reg-dob" type="date" required value={dateOfBirth} onChange={(e) => setDateOfBirth(e.target.value)} className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#070B14] text-sm" />
                </div>
                <div>
                  <label htmlFor="reg-gender" className="block text-xs font-medium mb-1.5">Gender</label>
                  <select id="reg-gender" value={gender} onChange={(e) => setGender(e.target.value)} className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#070B14] text-sm">
                    <option value="Female">Female</option>
                    <option value="Male">Male</option>
                    <option value="Non-binary">Non-binary</option>
                    <option value="Prefer not to say">Prefer not to say</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="reg-ec" className="block text-xs font-medium mb-1.5">Emergency Contact</label>
                  <input id="reg-ec" required value={emergencyContact} onChange={(e) => setEmergencyContact(e.target.value)} placeholder="Name & phone number" className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#070B14] text-sm" />
                </div>
                <div>
                  <label htmlFor="reg-bg" className="block text-xs font-medium mb-1.5">Blood Group (Optional)</label>
                  <input id="reg-bg" value={bloodGroup} onChange={(e) => setBloodGroup(e.target.value)} placeholder="e.g. O+" className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#070B14] text-sm" />
                </div>
                <div>
                  <label htmlFor="reg-allergies" className="block text-xs font-medium mb-1.5">Allergies (Optional)</label>
                  <input id="reg-allergies" value={allergies} onChange={(e) => setAllergies(e.target.value)} className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#070B14] text-sm" />
                </div>
                <div>
                  <label htmlFor="reg-cond" className="block text-xs font-medium mb-1.5">Existing Conditions (Optional)</label>
                  <input id="reg-cond" value={existingConditions} onChange={(e) => setExistingConditions(e.target.value)} className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#070B14] text-sm" />
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="reg-addr" className="block text-xs font-medium mb-1.5">Address (Optional)</label>
                  <input id="reg-addr" value={address} onChange={(e) => setAddress(e.target.value)} placeholder="City, State" className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#070B14] text-sm" />
                </div>
              </div>
            )}

            {role === 'doctor' && (
              <div className="grid sm:grid-cols-2 gap-4 pt-2 border-t border-slate-200 dark:border-slate-800">
                <div>
                  <label htmlFor="doc-regno" className="block text-xs font-medium mb-1.5">Medical Registration Number</label>
                  <input id="doc-regno" required value={registrationNumber} onChange={(e) => setRegistrationNumber(e.target.value)} className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#070B14] text-sm" />
                </div>
                <div>
                  <label htmlFor="doc-qual" className="block text-xs font-medium mb-1.5">Qualifications</label>
                  <input id="doc-qual" required value={qualifications} onChange={(e) => setQualifications(e.target.value)} placeholder="e.g. MBBS, MD" className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#070B14] text-sm" />
                </div>
                <div>
                  <label htmlFor="doc-spec" className="block text-xs font-medium mb-1.5">Specialization</label>
                  <input id="doc-spec" required value={specialization} onChange={(e) => setSpecialization(e.target.value)} className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#070B14] text-sm" />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="doc-exp" className="block text-xs font-medium mb-1.5">Years Exp</label>
                    <input id="doc-exp" type="number" min={0} value={experience} onChange={(e) => setExperience(e.target.value)} className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#070B14] text-sm" />
                  </div>
                  <div>
                    <label htmlFor="doc-fee" className="block text-xs font-medium mb-1.5">Fee (₹)</label>
                    <input id="doc-fee" type="number" min={0} value={consultationFee} onChange={(e) => setConsultationFee(e.target.value)} className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#070B14] text-sm" />
                  </div>
                </div>
                <div>
                  <label htmlFor="doc-lang" className="block text-xs font-medium mb-1.5">Languages Spoken</label>
                  <input id="doc-lang" value={languagesSpoken} onChange={(e) => setLanguagesSpoken(e.target.value)} placeholder="e.g. English, Hindi" className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#070B14] text-sm" />
                </div>
                <div>
                  <label htmlFor="doc-bio" className="block text-xs font-medium mb-1.5">Clinical Bio (Optional)</label>
                  <input id="doc-bio" value={bio} onChange={(e) => setBio(e.target.value)} placeholder="Focus areas & clinical experience" className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#070B14] text-sm" />
                </div>
              </div>
            )}

            {role === 'hospital_admin' && (
              <div className="grid sm:grid-cols-2 gap-4 pt-2 border-t border-slate-200 dark:border-slate-800">
                <div className="sm:col-span-2">
                  <label htmlFor="hosp-name" className="block text-xs font-medium mb-1.5">Hospital / Lab Name</label>
                  <input id="hosp-name" required value={hospitalName} onChange={(e) => setHospitalName(e.target.value)} className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#070B14] text-sm" />
                </div>
                <div>
                  <label htmlFor="hosp-city" className="block text-xs font-medium mb-1.5">City</label>
                  <input id="hosp-city" required value={hospitalCity} onChange={(e) => setHospitalCity(e.target.value)} className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#070B14] text-sm" />
                </div>
                <div>
                  <label htmlFor="hosp-state" className="block text-xs font-medium mb-1.5">State</label>
                  <input id="hosp-state" required value={hospitalState} onChange={(e) => setHospitalState(e.target.value)} className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#070B14] text-sm" />
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="hosp-addr" className="block text-xs font-medium mb-1.5">Address</label>
                  <input id="hosp-addr" required value={hospitalAddress} onChange={(e) => setHospitalAddress(e.target.value)} className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#070B14] text-sm" />
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="hosp-desc" className="block text-xs font-medium mb-1.5">Facility Overview</label>
                  <textarea id="hosp-desc" rows={2} value={hospitalDescription} onChange={(e) => setHospitalDescription(e.target.value)} className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#070B14] text-sm" />
                </div>
              </div>
            )}

            <div className="space-y-2.5 pt-2">
              <label className="flex items-start gap-2.5 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={privacyConsent}
                  onChange={(e) => setPrivacyConsent(e.target.checked)}
                  className="mt-0.5 rounded"
                />
                <span>
                  I consent to DocMoh processing my account and health data under the{' '}
                  <Link to="/privacy" className="text-blue-600 dark:text-blue-400 underline">Privacy Policy</Link>.
                </span>
              </label>
              <label className="flex items-start gap-2.5 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={termsConsent}
                  onChange={(e) => setTermsConsent(e.target.checked)}
                  className="mt-0.5 rounded"
                />
                <span>
                  I agree to the{' '}
                  <Link to="/terms" className="text-blue-600 dark:text-blue-400 underline">Terms and Conditions</Link>.
                </span>
              </label>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3 rounded-xl text-sm font-semibold bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white transition-colors"
            >
              {submitting ? 'Creating Account...' : 'Complete Registration'}
            </button>
          </form>
        </div>
      </main>
    </div>
  );
}
