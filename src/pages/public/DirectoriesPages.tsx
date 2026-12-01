import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Building2, Calendar, Clock, MapPin, Network, Search, Stethoscope, Video } from 'lucide-react';
import { PublicHeader } from '../../components/ui/PublicHeader';
import { StatusText } from '../../components/ui/StatusText';
import { SkeletonRows } from '../../components/ui/Skeleton';
import { EmptyState } from '../../components/ui/EmptyState';
import { apiFetch } from '../../services/api';
import type { DoctorItem, HospitalItem } from '../../types';

export function HospitalDirectoryPage() {
  const [hospitals, setHospitals] = useState<HospitalItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');
  const [city, setCity] = useState('');
  const [verifiedOnly, setVerifiedOnly] = useState(false);

  useEffect(() => {
    setLoading(true);
    const params = new URLSearchParams();
    if (q) params.set('q', q);
    if (city) params.set('city', city);
    if (verifiedOnly) params.set('verifiedOnly', 'true');
    apiFetch<{ hospitals: HospitalItem[] }>(`/hospitals?${params.toString()}`)
      .then((res) => setHospitals(res.hospitals))
      .catch(() => setHospitals([]))
      .finally(() => setLoading(false));
  }, [q, city, verifiedOnly]);

  return (
    <div className="min-h-screen bg-[#F6F8FC] dark:bg-[#070B14] text-slate-900 dark:text-slate-100 relative">
      <div className="pointer-events-none fixed inset-0 ambient-glow-primary" aria-hidden="true" />
      <PublicHeader />
      <main className="relative z-10 max-w-7xl mx-auto px-6 py-10">
        <div className="max-w-2xl">
          <h1 className="font-display text-3xl font-bold tracking-tight">Hospital Directory</h1>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
            Search verified hospitals, departments, and connected diagnostic laboratories.
          </p>
        </div>

        <div className="mt-6 grid sm:grid-cols-4 gap-3">
          <div className="sm:col-span-2 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
            <input
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search hospital name, city, or service..."
              aria-label="Search hospitals"
              className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1424] text-sm"
            />
          </div>
          <select
            value={city}
            onChange={(e) => setCity(e.target.value)}
            aria-label="Filter by city"
            className="px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1424] text-sm"
          >
            <option value="">All cities</option>
            <option value="Bengaluru">Bengaluru</option>
            <option value="Mumbai">Mumbai</option>
            <option value="Hyderabad">Hyderabad</option>
          </select>
          <button
            type="button"
            onClick={() => setVerifiedOnly((v) => !v)}
            className={`px-4 py-2.5 rounded-xl text-sm font-medium border transition-colors whitespace-nowrap ${
              verifiedOnly
                ? 'bg-blue-600 text-white border-blue-600'
                : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1424] text-slate-700 dark:text-slate-300'
            }`}
          >
            Verified Only
          </button>
        </div>

        <div className="mt-8">
          {loading ? (
            <SkeletonRows count={3} />
          ) : hospitals.length === 0 ? (
            <EmptyState
              icon={<Building2 className="w-8 h-8" />}
              title="No matching hospitals"
              description="Adjust your city or keyword filter to view registered medical centers."
            />
          ) : (
            <div className="grid md:grid-cols-2 gap-6">
              {hospitals.map((h) => (
                <Link
                  key={h.id}
                  to={`/hospitals/${h.id}`}
                  className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/85 dark:bg-[#0D1424]/85 p-6 hover:border-blue-500/40 transition-all"
                >
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <h2 className="font-display text-lg font-semibold">{h.name}</h2>
                      <div className="mt-1 flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                        <MapPin className="w-3.5 h-3.5" />
                        <span>{h.address}, {h.city}, {h.state}</span>
                      </div>
                    </div>
                    <StatusText status={h.verification_status} />
                  </div>
                  <p className="mt-3 text-sm text-slate-600 dark:text-slate-400">{h.description}</p>
                  <div className="mt-4 pt-4 border-t border-slate-200/70 dark:border-slate-800/70 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                    <span>{h.operating_hours}</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{h.department_count ?? 0} departments</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{h.doctor_count ?? 0} verified doctors</span>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}

export function HospitalProfilePage() {
  const { id } = useParams();
  const [data, setData] = useState<{
    hospital: HospitalItem;
    departments: Array<{ id: number; department_name: string; description: string }>;
    doctors: DoctorItem[];
  } | null>(null);
  const [referrals, setReferrals] = useState<{
    disclaimer: string;
    reachable: Array<{ hospital: { id: number; name: string; city: string }; hops: number }>;
  } | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    Promise.all([
      apiFetch<{
        hospital: HospitalItem;
        departments: Array<{ id: number; department_name: string; description: string }>;
        doctors: DoctorItem[];
      }>(`/hospitals/${id}`),
      apiFetch<{
        disclaimer: string;
        reachable: Array<{ hospital: { id: number; name: string; city: string }; hops: number }>;
      }>(`/hospitals/referrals/graph?fromId=${id}`),
    ])
      .then(([hRes, refRes]) => {
        setData(hRes);
        setReferrals(refRes);
      })
      .catch(() => setData(null))
      .finally(() => setLoading(false));
  }, [id]);

  return (
    <div className="min-h-screen bg-[#F6F8FC] dark:bg-[#070B14] text-slate-900 dark:text-slate-100 relative">
      <div className="pointer-events-none fixed inset-0 ambient-glow-primary" aria-hidden="true" />
      <PublicHeader />
      <main className="relative z-10 max-w-6xl mx-auto px-6 py-10">
        {loading ? (
          <SkeletonRows count={4} />
        ) : !data ? (
          <EmptyState title="Hospital not found" description="The requested hospital profile could not be located." />
        ) : (
          <div className="space-y-8">
            <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white/85 dark:bg-[#0D1424]/85 p-8">
              <StatusText status={data.hospital.verification_status} />
              <h1 className="mt-2 font-display text-3xl font-bold">{data.hospital.name}</h1>
              <p className="mt-3 text-slate-600 dark:text-slate-300 max-w-3xl">{data.hospital.description}</p>
              <div className="mt-6 grid sm:grid-cols-3 gap-4 pt-6 border-t border-slate-200/80 dark:border-slate-800/80 text-sm">
                <div>
                  <div className="text-xs text-slate-500">Address</div>
                  <div className="mt-1">{data.hospital.address}, {data.hospital.city}, {data.hospital.state}</div>
                </div>
                <div>
                  <div className="text-xs text-slate-500">Operating Hours</div>
                  <div className="mt-1">{data.hospital.operating_hours}</div>
                </div>
                <div>
                  <div className="text-xs text-slate-500">Contact</div>
                  <div className="mt-1 font-mono text-xs">{data.hospital.contact_number} · {data.hospital.email}</div>
                </div>
              </div>
            </div>

            <div className="grid lg:grid-cols-3 gap-8">
              <div className="lg:col-span-2 space-y-6">
                <section>
                  <h2 className="font-display text-xl font-semibold mb-4">Departments</h2>
                  <div className="grid sm:grid-cols-2 gap-4">
                    {data.departments.map((d) => (
                      <div key={d.id} className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/80 dark:bg-[#0D1424]/80 p-4">
                        <div className="font-semibold text-sm">{d.department_name}</div>
                        <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">{d.description}</p>
                      </div>
                    ))}
                  </div>
                </section>

                <section>
                  <h2 className="font-display text-xl font-semibold mb-4">Affiliated Doctors</h2>
                  <div className="space-y-3">
                    {data.doctors.map((doc) => (
                      <Link
                        key={doc.id}
                        to={`/doctors/${doc.id}`}
                        className="flex items-center justify-between gap-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/80 dark:bg-[#0D1424]/80 p-4 hover:border-blue-500/40 transition-colors"
                      >
                        <div>
                          <div className="font-semibold text-sm">{doc.full_name}</div>
                          <div className="text-xs text-slate-500 dark:text-slate-400">
                            {doc.specialization} · {doc.qualifications}
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="font-mono text-sm font-semibold tabular-nums">₹{doc.consultation_fee}</div>
                          <div className="text-xs text-blue-600 dark:text-blue-400">View slots →</div>
                        </div>
                      </Link>
                    ))}
                  </div>
                </section>
              </div>

              <aside className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/80 dark:bg-[#0D1424]/80 p-6 h-fit">
                <div className="flex items-center gap-2 font-display text-base font-semibold">
                  <Network className="w-4 h-4 text-cyan-500" />
                  <span>Transfer Network (BFS)</span>
                </div>
                <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                  {referrals?.disclaimer}
                </p>
                <div className="mt-4 space-y-2.5">
                  {referrals?.reachable.length ? (
                    referrals.reachable.map((r) => (
                      <Link
                        key={r.hospital.id}
                        to={`/hospitals/${r.hospital.id}`}
                        className="block rounded-xl border border-slate-200 dark:border-slate-800 p-3 hover:border-cyan-500/40 transition-colors"
                      >
                        <div className="text-sm font-medium">{r.hospital.name}</div>
                        <div className="text-xs text-slate-500 mt-0.5">
                          {r.hospital.city} · {r.hops} {r.hops === 1 ? 'hop' : 'hops'}
                        </div>
                      </Link>
                    ))
                  ) : (
                    <div className="text-xs text-slate-500">No outgoing transfer edges configured.</div>
                  )}
                </div>
              </aside>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

export function DoctorDirectoryPage() {
  const [doctors, setDoctors] = useState<DoctorItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');
  const [specialization, setSpecialization] = useState('');
  const [onlineOnly, setOnlineOnly] = useState(false);

  useEffect(() => {
    setLoading(true);
    const params = new URLSearchParams();
    if (q) params.set('q', q);
    if (specialization) params.set('specialization', specialization);
    if (onlineOnly) params.set('onlineOnly', 'true');
    apiFetch<{ doctors: DoctorItem[] }>(`/doctors?${params.toString()}`)
      .then((res) => setDoctors(res.doctors))
      .catch(() => setDoctors([]))
      .finally(() => setLoading(false));
  }, [q, specialization, onlineOnly]);

  return (
    <div className="min-h-screen bg-[#F6F8FC] dark:bg-[#070B14] text-slate-900 dark:text-slate-100 relative">
      <div className="pointer-events-none fixed inset-0 ambient-glow-primary" aria-hidden="true" />
      <PublicHeader />
      <main className="relative z-10 max-w-7xl mx-auto px-6 py-10">
        <div className="max-w-2xl">
          <h1 className="font-display text-3xl font-bold tracking-tight">Doctor Directory</h1>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
            Find verified specialists, inspect credentials, and view real-time open slots.
          </p>
        </div>

        <div className="mt-6 grid sm:grid-cols-4 gap-3">
          <div className="sm:col-span-2 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
            <input
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search doctor name, specialty, or hospital..."
              aria-label="Search doctors"
              className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1424] text-sm"
            />
          </div>
          <select
            value={specialization}
            onChange={(e) => setSpecialization(e.target.value)}
            aria-label="Filter by specialization"
            className="px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1424] text-sm"
          >
            <option value="">All specializations</option>
            <option value="Cardiology">Cardiology</option>
            <option value="Neurology">Neurology</option>
            <option value="Internal Medicine">Internal Medicine</option>
            <option value="Orthopedics">Orthopedics</option>
          </select>
          <button
            type="button"
            onClick={() => setOnlineOnly((v) => !v)}
            className={`px-4 py-2.5 rounded-xl text-sm font-medium border transition-colors whitespace-nowrap ${
              onlineOnly
                ? 'bg-blue-600 text-white border-blue-600'
                : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1424] text-slate-700 dark:text-slate-300'
            }`}
          >
            Video Consultations
          </button>
        </div>

        <div className="mt-8">
          {loading ? (
            <SkeletonRows count={3} />
          ) : doctors.length === 0 ? (
            <EmptyState
              icon={<Stethoscope className="w-8 h-8" />}
              title="No verified doctors match your filters"
              description="Try clearing the specialization or search filter."
            />
          ) : (
            <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
              {doctors.map((doc) => (
                <Link
                  key={doc.id}
                  to={`/doctors/${doc.id}`}
                  className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/85 dark:bg-[#0D1424]/85 p-6 hover:border-blue-500/40 transition-all flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-center gap-4">
                      <div className="w-16 h-16 rounded-2xl overflow-hidden bg-slate-800 shrink-0">
                        {doc.avatar_url ? (
                          <img src={doc.avatar_url} alt={doc.full_name} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-slate-400">
                            <Stethoscope className="w-6 h-6" />
                          </div>
                        )}
                      </div>
                      <div className="min-w-0">
                        <h2 className="font-display text-base font-semibold truncate">{doc.full_name}</h2>
                        <div className="text-xs text-slate-600 dark:text-slate-400">
                          {doc.qualifications} · {doc.specialization}
                        </div>
                        <div className="mt-1">
                          <StatusText status={doc.verification_status} label="Verified" />
                        </div>
                      </div>
                    </div>
                    <p className="mt-4 text-sm text-slate-600 dark:text-slate-400 line-clamp-2">{doc.bio}</p>
                  </div>

                  <div className="mt-5 pt-4 border-t border-slate-200/70 dark:border-slate-800/70 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                    <span>{doc.hospital_name || 'Independent'} · {doc.experience} yrs</span>
                    <span className="font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                      ₹{doc.consultation_fee}
                    </span>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}

export function DoctorProfilePage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [doctor, setDoctor] = useState<DoctorItem | null>(null);
  const [affiliations, setAffiliations] = useState<
    Array<{ hospital_id: number; hospital_name: string; city: string; department_name: string }>
  >([]);
  const [selectedDate, setSelectedDate] = useState('2026-12-07');
  const [slots, setSlots] = useState<Array<{ startTime: string; endTime: string; available: boolean; reason?: string }>>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    apiFetch<{
      doctor: DoctorItem;
      affiliations: Array<{ hospital_id: number; hospital_name: string; city: string; department_name: string }>;
    }>(`/doctors/${id}`)
      .then((res) => {
        setDoctor(res.doctor);
        setAffiliations(res.affiliations);
      })
      .catch(() => setDoctor(null))
      .finally(() => setLoading(false));
  }, [id]);

  useEffect(() => {
    if (!id) return;
    apiFetch<{ slots: Array<{ startTime: string; endTime: string; available: boolean; reason?: string }> }>(
      `/doctors/${id}/availability?date=${selectedDate}`,
    )
      .then((res) => setSlots(res.slots))
      .catch(() => setSlots([]));
  }, [id, selectedDate]);

  return (
    <div className="min-h-screen bg-[#F6F8FC] dark:bg-[#070B14] text-slate-900 dark:text-slate-100 relative">
      <div className="pointer-events-none fixed inset-0 ambient-glow-primary" aria-hidden="true" />
      <PublicHeader />
      <main className="relative z-10 max-w-5xl mx-auto px-6 py-10">
        {loading ? (
          <SkeletonRows count={3} />
        ) : !doctor ? (
          <EmptyState title="Doctor not found" description="Unable to find this specialist profile." />
        ) : (
          <div className="space-y-8">
            <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white/85 dark:bg-[#0D1424]/85 p-8 flex flex-col md:flex-row gap-8 items-start">
              <div className="w-28 h-28 rounded-3xl overflow-hidden bg-slate-800 shrink-0">
                {doctor.avatar_url ? (
                  <img src={doctor.avatar_url} alt={doctor.full_name} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-slate-400">
                    <Stethoscope className="w-8 h-8" />
                  </div>
                )}
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex flex-wrap items-center gap-3">
                  <StatusText status={doctor.verification_status} label="Verified Registration" />
                  <span className="text-xs font-mono text-slate-500">{doctor.registration_number}</span>
                </div>
                <h1 className="mt-2 font-display text-3xl font-bold">{doctor.full_name}</h1>
                <div className="mt-1 text-sm text-slate-600 dark:text-slate-300">
                  {doctor.qualifications} · {doctor.specialization} · {doctor.experience} years experience
                </div>
                <p className="mt-4 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">{doctor.bio}</p>
                <div className="mt-5 flex flex-wrap gap-6 text-xs text-slate-500 dark:text-slate-400">
                  <span>Languages: {doctor.languages_spoken}</span>
                  <span>Fee: <strong className="font-mono text-slate-900 dark:text-white">₹{doctor.consultation_fee}</strong></span>
                  {doctor.online_consultation_enabled === 1 && (
                    <span className="inline-flex items-center gap-1 text-cyan-600 dark:text-cyan-400">
                      <Video className="w-3.5 h-3.5" /> Online Video Available
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="grid md:grid-cols-3 gap-6">
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/85 dark:bg-[#0D1424]/85 p-6">
                <h2 className="font-display text-base font-semibold mb-3">Hospital Affiliations</h2>
                <div className="space-y-3">
                  {affiliations.map((a, idx) => (
                    <Link key={idx} to={`/hospitals/${a.hospital_id}`} className="block rounded-xl border border-slate-200 dark:border-slate-800 p-3 hover:border-blue-500/40">
                      <div className="text-sm font-medium">{a.hospital_name}</div>
                      <div className="text-xs text-slate-500 mt-0.5">{a.department_name} · {a.city}</div>
                    </Link>
                  ))}
                </div>
              </div>

              <div className="md:col-span-2 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/85 dark:bg-[#0D1424]/85 p-6">
                <div className="flex flex-wrap items-center justify-between gap-4 mb-5">
                  <div className="flex items-center gap-2">
                    <Calendar className="w-4 h-4 text-blue-500" />
                    <h2 className="font-display text-base font-semibold">Check Available Slots</h2>
                  </div>
                  <input
                    type="date"
                    value={selectedDate}
                    onChange={(e) => setSelectedDate(e.target.value)}
                    aria-label="Select appointment date"
                    className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#070B14] text-sm font-mono"
                  />
                </div>

                {slots.length === 0 ? (
                  <p className="text-sm text-slate-500">No active slots on this weekday. Try Monday–Saturday.</p>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    {slots.map((slot) => (
                      <button
                        key={slot.startTime}
                        type="button"
                        disabled={!slot.available}
                        onClick={() =>
                          navigate(
                            `/app/patient/book?doctorId=${doctor.id}&date=${selectedDate}&time=${slot.startTime}`,
                          )
                        }
                        className={`px-3 py-2.5 rounded-xl text-xs font-mono tabular-nums border transition-colors flex items-center justify-center gap-1.5 ${
                          slot.available
                            ? 'border-slate-200 dark:border-slate-700 hover:border-blue-500 hover:bg-blue-600/10 text-slate-900 dark:text-slate-100'
                            : 'border-slate-200/50 dark:border-slate-800/50 text-slate-400 dark:text-slate-600 line-through cursor-not-allowed'
                        }`}
                      >
                        <Clock className="w-3 h-3" />
                        <span>{slot.startTime}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
