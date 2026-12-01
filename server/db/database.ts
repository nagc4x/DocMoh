import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { hashPassword } from '../core/security.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
export const STORAGE_REPORTS_DIR = path.resolve(process.cwd(), 'storage', 'reports');

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(STORAGE_REPORTS_DIR, { recursive: true });

const DB_PATH = process.env.DOCMOH_DB_PATH
  ? path.resolve(process.env.DOCMOH_DB_PATH)
  : path.join(DATA_DIR, 'docmoh.db');
fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
export const db = new DatabaseSync(DB_PATH);

// Enable strict referential integrity & WAL concurrency
db.exec('PRAGMA foreign_keys = ON;');
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA busy_timeout = 5000;');

function createSchema(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      full_name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      phone TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('patient', 'doctor', 'hospital_admin', 'super_admin')),
      account_status TEXT NOT NULL DEFAULT 'active' CHECK (account_status IN ('active', 'pending', 'suspended')),
      email_verified INTEGER NOT NULL DEFAULT 0,
      phone_verified INTEGER NOT NULL DEFAULT 0,
      avatar_url TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS patient_profiles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE RESTRICT,
      date_of_birth TEXT NOT NULL,
      gender TEXT NOT NULL,
      blood_group TEXT,
      emergency_contact TEXT NOT NULL,
      address TEXT,
      allergies TEXT DEFAULT '',
      existing_conditions TEXT DEFAULT '',
      current_medications TEXT DEFAULT '',
      previous_surgeries TEXT DEFAULT '',
      privacy_consent_accepted INTEGER NOT NULL DEFAULT 1,
      terms_accepted INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS medical_profile_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      patient_id INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
      changed_field TEXT NOT NULL,
      previous_value TEXT,
      new_value TEXT,
      changed_by INTEGER NOT NULL REFERENCES users(id),
      changed_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS hospitals (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      description TEXT NOT NULL,
      address TEXT NOT NULL,
      city TEXT NOT NULL,
      state TEXT NOT NULL,
      contact_number TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      operating_hours TEXT NOT NULL DEFAULT 'Mon-Sat 08:00 - 20:00',
      services TEXT NOT NULL DEFAULT 'Emergency, Diagnostics, Outpatient, Telehealth',
      logo_url TEXT,
      verification_status TEXT NOT NULL DEFAULT 'pending' CHECK (verification_status IN ('pending', 'verified', 'rejected')),
      verification_doc_ref TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS departments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      hospital_id INTEGER NOT NULL REFERENCES hospitals(id) ON DELETE RESTRICT,
      department_name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      UNIQUE(hospital_id, department_name)
    );

    CREATE TABLE IF NOT EXISTS hospital_staff (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      hospital_id INTEGER NOT NULL REFERENCES hospitals(id) ON DELETE RESTRICT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
      staff_role TEXT NOT NULL,
      permissions TEXT NOT NULL DEFAULT 'upload_reports,manage_appointments',
      UNIQUE(hospital_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS doctor_profiles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE RESTRICT,
      registration_number TEXT NOT NULL UNIQUE,
      qualifications TEXT NOT NULL,
      specialization TEXT NOT NULL,
      experience INTEGER NOT NULL DEFAULT 0 CHECK (experience >= 0),
      consultation_fee REAL NOT NULL DEFAULT 500 CHECK (consultation_fee >= 0),
      languages_spoken TEXT NOT NULL DEFAULT 'English, Hindi',
      bio TEXT NOT NULL DEFAULT '',
      verification_doc_ref TEXT,
      verification_status TEXT NOT NULL DEFAULT 'pending' CHECK (verification_status IN ('pending', 'verified', 'rejected')),
      online_consultation_enabled INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS doctor_hospitals (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      doctor_id INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
      hospital_id INTEGER NOT NULL REFERENCES hospitals(id) ON DELETE RESTRICT,
      department_id INTEGER NOT NULL REFERENCES departments(id) ON DELETE RESTRICT,
      affiliation_status TEXT NOT NULL DEFAULT 'pending' CHECK (affiliation_status IN ('pending', 'approved', 'rejected')),
      UNIQUE(doctor_id, hospital_id, department_id)
    );

    CREATE TABLE IF NOT EXISTS doctor_availability (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      doctor_id INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
      hospital_id INTEGER NOT NULL REFERENCES hospitals(id) ON DELETE RESTRICT,
      weekday INTEGER NOT NULL CHECK (weekday BETWEEN 0 AND 6),
      start_time TEXT NOT NULL,
      end_time TEXT NOT NULL,
      slot_duration INTEGER NOT NULL DEFAULT 30 CHECK (slot_duration BETWEEN 10 AND 120),
      is_active INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS doctor_blocked_slots (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      doctor_id INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
      start_datetime TEXT NOT NULL,
      end_datetime TEXT NOT NULL,
      reason TEXT NOT NULL DEFAULT 'Unavailable'
    );

    CREATE TABLE IF NOT EXISTS medical_reports (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      patient_id INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
      hospital_id INTEGER REFERENCES hospitals(id) ON DELETE RESTRICT,
      uploaded_by INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
      associated_doctor_id INTEGER REFERENCES users(id) ON DELETE RESTRICT,
      report_title TEXT NOT NULL,
      report_category TEXT NOT NULL,
      laboratory_name TEXT NOT NULL DEFAULT 'DocMoh Diagnostics Lab',
      file_storage_key TEXT NOT NULL,
      file_mime_type TEXT NOT NULL DEFAULT 'application/pdf',
      file_size_bytes INTEGER NOT NULL DEFAULT 0,
      report_date TEXT NOT NULL,
      upload_date TEXT NOT NULL DEFAULT (datetime('now')),
      verification_status TEXT NOT NULL DEFAULT 'verified' CHECK (verification_status IN ('pending', 'verified', 'patient_uploaded'))
    );

    CREATE TABLE IF NOT EXISTS report_parameters (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      report_id INTEGER NOT NULL REFERENCES medical_reports(id) ON DELETE CASCADE,
      parameter_name TEXT NOT NULL,
      parameter_value TEXT NOT NULL,
      unit TEXT NOT NULL DEFAULT '',
      reference_range TEXT NOT NULL DEFAULT '',
      abnormal_flag TEXT NOT NULL DEFAULT 'normal' CHECK (abnormal_flag IN ('normal', 'high', 'low', 'critical'))
    );

    CREATE TABLE IF NOT EXISTS appointments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      patient_id INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
      doctor_id INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
      hospital_id INTEGER NOT NULL REFERENCES hospitals(id) ON DELETE RESTRICT,
      department_id INTEGER REFERENCES departments(id) ON DELETE RESTRICT,
      appointment_date TEXT NOT NULL,
      start_time TEXT NOT NULL,
      end_time TEXT NOT NULL,
      consultation_type TEXT NOT NULL CHECK (consultation_type IN ('in_person', 'online')),
      consultation_reason TEXT NOT NULL,
      symptoms_notes TEXT DEFAULT '',
      doctor_notes TEXT DEFAULT '',
      appointment_status TEXT NOT NULL DEFAULT 'pending' CHECK (appointment_status IN ('pending', 'confirmed', 'rejected', 'cancelled', 'rescheduled', 'completed', 'no_show')),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS prescriptions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      appointment_id INTEGER REFERENCES appointments(id) ON DELETE RESTRICT,
      patient_id INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
      doctor_id INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
      hospital_id INTEGER REFERENCES hospitals(id) ON DELETE RESTRICT,
      clinical_assessment TEXT NOT NULL,
      instructions TEXT NOT NULL DEFAULT '',
      follow_up_date TEXT,
      doctor_approved INTEGER NOT NULL DEFAULT 1,
      signature_hash TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      version INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS prescription_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      prescription_id INTEGER NOT NULL REFERENCES prescriptions(id) ON DELETE RESTRICT,
      medicine_name TEXT NOT NULL,
      dosage TEXT NOT NULL,
      frequency TEXT NOT NULL,
      duration TEXT NOT NULL,
      instructions TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS ai_sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      patient_id INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
      report_id INTEGER NOT NULL REFERENCES medical_reports(id) ON DELETE CASCADE,
      model_name TEXT NOT NULL,
      structured_summary_json TEXT,
      safety_metadata_json TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS ai_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      session_id INTEGER NOT NULL REFERENCES ai_sessions(id) ON DELETE CASCADE,
      sender TEXT NOT NULL CHECK (sender IN ('user', 'assistant', 'system')),
      message_content TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS video_consultations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      appointment_id INTEGER NOT NULL UNIQUE REFERENCES appointments(id) ON DELETE RESTRICT,
      provider TEXT NOT NULL DEFAULT 'none',
      provider_room_id TEXT NOT NULL,
      room_url TEXT,
      consultation_status TEXT NOT NULL DEFAULT 'scheduled' CHECK (consultation_status IN ('scheduled', 'waiting_room', 'active', 'ended', 'integration_required')),
      start_time TEXT,
      end_time TEXT
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      notification_type TEXT NOT NULL,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS notification_preferences (
      user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      in_app INTEGER NOT NULL DEFAULT 1,
      email_enabled INTEGER NOT NULL DEFAULT 1,
      sms_enabled INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS patient_consents (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      patient_id INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
      granted_to_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
      permission_type TEXT NOT NULL DEFAULT 'full_records' CHECK (permission_type IN ('full_records', 'reports_only', 'consultation_only')),
      granted_at TEXT NOT NULL DEFAULT (datetime('now')),
      expires_at TEXT,
      revoked_at TEXT
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      actor_user_id INTEGER REFERENCES users(id),
      action TEXT NOT NULL,
      resource_type TEXT NOT NULL,
      resource_id TEXT NOT NULL,
      timestamp TEXT NOT NULL DEFAULT (datetime('now')),
      ip_address TEXT NOT NULL DEFAULT '127.0.0.1',
      metadata TEXT NOT NULL DEFAULT '{}'
    );

    CREATE TABLE IF NOT EXISTS refresh_tokens (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL UNIQUE,
      expires_at TEXT NOT NULL,
      revoked_at TEXT
    );

    CREATE TABLE IF NOT EXISTS hospital_referrals (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      from_hospital_id INTEGER NOT NULL REFERENCES hospitals(id) ON DELETE CASCADE,
      to_hospital_id INTEGER NOT NULL REFERENCES hospitals(id) ON DELETE CASCADE,
      department_name TEXT NOT NULL,
      transfer_minutes INTEGER NOT NULL DEFAULT 25
    );

    CREATE TABLE IF NOT EXISTS system_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS login_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      email_attempted TEXT NOT NULL,
      role TEXT,
      status TEXT NOT NULL CHECK (status IN ('success', 'failed', 'suspended')),
      failure_reason TEXT DEFAULT '',
      ip_address TEXT NOT NULL DEFAULT '127.0.0.1',
      user_agent TEXT NOT NULL DEFAULT '',
      logged_in_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- Performance Indexes on frequently queried columns
    CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
    CREATE INDEX IF NOT EXISTS idx_users_phone ON users(phone);
    CREATE INDEX IF NOT EXISTS idx_appointments_patient ON appointments(patient_id);
    CREATE INDEX IF NOT EXISTS idx_appointments_doctor ON appointments(doctor_id);
    CREATE INDEX IF NOT EXISTS idx_appointments_date ON appointments(appointment_date);
    CREATE INDEX IF NOT EXISTS idx_reports_patient ON medical_reports(patient_id);
    CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id);
    CREATE INDEX IF NOT EXISTS idx_consents_patient_doctor ON patient_consents(patient_id, granted_to_user_id);
    CREATE INDEX IF NOT EXISTS idx_audit_timestamp ON audit_logs(timestamp);
    CREATE INDEX IF NOT EXISTS idx_login_history_user ON login_history(user_id);
    CREATE INDEX IF NOT EXISTS idx_login_history_time ON login_history(logged_in_at);
  `);

  const userCols = db.prepare('PRAGMA table_info(users)').all() as Array<{ name: string }>;
  if (!userCols.some((c) => c.name === 'last_login_at')) {
    db.exec('ALTER TABLE users ADD COLUMN last_login_at TEXT;');
  }
}

/**
 * Generates a syntactically valid single-page PDF containing readable clinical report text
 * so PDF viewers and Gemini PDF extraction can parse real text streams.
 */
function buildSyntheticPdfBuffer(lines: string[]): Buffer {
  const escapedLines = lines.map((line) =>
    line.replaceAll('\\', '\\\\').replaceAll('(', '\\(').replaceAll(')', '\\)'),
  );
  let textOps = 'BT\n/F1 11 Tf\n50 760 Td\n16 TL\n';
  for (let i = 0; i < escapedLines.length; i++) {
    if (i === 0) {
      textOps += `(${escapedLines[i]}) Tj\n`;
    } else {
      textOps += `T* (${escapedLines[i]}) Tj\n`;
    }
  }
  textOps += 'ET';

  const objects: string[] = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n',
    `4 0 obj\n<< /Length ${Buffer.byteLength(textOps, 'utf8')} >>\nstream\n${textOps}\nendstream\nendobj\n`,
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
  ];

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, 'utf8'));
    pdf += obj;
  }
  const xrefPos = Buffer.byteLength(pdf, 'utf8');
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`;
  return Buffer.from(pdf, 'utf8');
}

function seedIfEmpty(): void {
  const userCount = db.prepare('SELECT COUNT(*) as cnt FROM users').get() as { cnt: number };
  if (userCount.cnt > 0) return;

  const insertUser = db.prepare(`
    INSERT INTO users (full_name, email, phone, password_hash, role, account_status, email_verified, phone_verified, avatar_url)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const patientHash = hashPassword('DocMohPatient#2026');
  const doctorHash = hashPassword('DocMohDoctor#2026');
  const hospHash = hashPassword('DocMohHosp#2026');
  const adminHash = hashPassword('DocMohAdmin#2026');

  const p1 = Number(
    insertUser.run(
      'Aarav Mehta',
      'patient@docmoh.demo',
      '+91-9876501101',
      patientHash,
      'patient',
      'active',
      1,
      1,
      null,
    ).lastInsertRowid,
  );
  const p2 = Number(
    insertUser.run(
      'Priya Nair',
      'patient2@docmoh.demo',
      '+91-9876501102',
      patientHash,
      'patient',
      'active',
      1,
      1,
      null,
    ).lastInsertRowid,
  );
  const d1 = Number(
    insertUser.run(
      'Dr. Ananya Kapoor',
      'dr.kapoor@docmoh.demo',
      '+91-9876502201',
      doctorHash,
      'doctor',
      'active',
      1,
      1,
      '/src/assets/images/doctor_portrait_cardiology_1796058103740.jpg',
    ).lastInsertRowid,
  );
  const d2 = Number(
    insertUser.run(
      'Dr. Marcus Chen',
      'dr.chen@docmoh.demo',
      '+91-9876502202',
      doctorHash,
      'doctor',
      'active',
      1,
      1,
      '/src/assets/images/doctor_portrait_neurology_1796058104636.jpg',
    ).lastInsertRowid,
  );
  const d3 = Number(
    insertUser.run(
      'Dr. Sarah Jenkins',
      'dr.jenkins@docmoh.demo',
      '+91-9876502203',
      doctorHash,
      'doctor',
      'active',
      1,
      1,
      '/src/assets/images/doctor_portrait_diagnostics_1796058104987.jpg',
    ).lastInsertRowid,
  );
  const d4 = Number(
    insertUser.run(
      'Dr. Vikram Rao',
      'dr.pending@docmoh.demo',
      '+91-9876502204',
      doctorHash,
      'doctor',
      'active',
      1,
      0,
      null,
    ).lastInsertRowid,
  );
  const hAdmin = Number(
    insertUser.run(
      'Rohan Kulkarni',
      'hospital@docmoh.demo',
      '+91-9876503301',
      hospHash,
      'hospital_admin',
      'active',
      1,
      1,
      null,
    ).lastInsertRowid,
  );
  const superAdmin = Number(
    insertUser.run(
      'DocMoh Platform Admin',
      'admin@docmoh.demo',
      '+91-9876509900',
      adminHash,
      'super_admin',
      'active',
      1,
      1,
      null,
    ).lastInsertRowid,
  );

  // Patient profiles
  const insertPatient = db.prepare(`
    INSERT INTO patient_profiles (user_id, date_of_birth, gender, blood_group, emergency_contact, address, allergies, existing_conditions, current_medications, previous_surgeries)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  insertPatient.run(
    p1,
    '1992-04-18',
    'Male',
    'O+',
    'Meera Mehta (+91-9876501199)',
    '42 Indiranagar 12th Main, Bengaluru, Karnataka',
    'Penicillin (mild rash)',
    'Mild Vitamin D deficiency, Borderline hyperlipidemia',
    'Cholecalciferol 1000 IU daily',
    'Appendectomy (2016)',
  );
  insertPatient.run(
    p2,
    '1988-09-05',
    'Female',
    'A+',
    'Karthik Nair (+91-9876501188)',
    '18 Koregaon Park, Pune, Maharashtra',
    'None reported',
    'Hypothyroidism (stable)',
    'Levothyroxine 50 mcg once daily before breakfast',
    'None',
  );

  // Hospitals
  const insertHosp = db.prepare(`
    INSERT INTO hospitals (name, description, address, city, state, contact_number, email, operating_hours, services, logo_url, verification_status, verification_doc_ref)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const h1 = Number(
    insertHosp.run(
      'Aurora Multi-Specialty Medical Center',
      'Quaternary care campus integrating preventive cardiology, neuroimaging, and high-precision diagnostic laboratories.',
      '100 Residency Road, Shanthala Nagar',
      'Bengaluru',
      'Karnataka',
      '+91-80-4100-9000',
      'care@auroramedical.demo',
      'Mon-Sun 07:00 - 22:00 (24x7 Emergency)',
      'Cardiology, Neurology, Diagnostics Lab, Radiology, Telemedicine',
      '/src/assets/images/hospital_aurora_campus_1796058103093.jpg',
      'verified',
      'DEMO-REG-KA-2026-001',
    ).lastInsertRowid,
  );
  const h2 = Number(
    insertHosp.run(
      'Veridian Heart & Diagnostics Institute',
      'Focused cardiovascular diagnostics, metabolic clinic, and outpatient preventive care center.',
      '24 Marine Drive, Churchgate',
      'Mumbai',
      'Maharashtra',
      '+91-22-4800-3200',
      'hello@veridianheart.demo',
      'Mon-Sat 08:00 - 20:00',
      'Preventive Cardiology, ECG, Lipid Clinic, Internal Medicine',
      '/src/assets/images/hero_docmoh_care_1796058102389.jpg',
      'verified',
      'DEMO-REG-MH-2026-014',
    ).lastInsertRowid,
  );
  const h3 = Number(
    insertHosp.run(
      'Surya Neuro & Spine Center',
      'Specialized neurology, stroke rehabilitation, and outpatient diagnostic imaging unit.',
      '77 Jubilee Hills Road No. 36',
      'Hyderabad',
      'Telangana',
      '+91-40-4900-7100',
      'contact@suryaneuro.demo',
      'Mon-Sat 08:30 - 19:30',
      'Neurology, MRI, CT Scan, Neuro-Rehabilitation',
      null,
      'pending',
      'DEMO-REG-TS-2026-089',
    ).lastInsertRowid,
  );

  // Hospital referrals graph edges
  db.prepare(`INSERT INTO hospital_referrals (from_hospital_id, to_hospital_id, department_name, transfer_minutes) VALUES (?, ?, ?, ?)`).run(
    h1,
    h2,
    'Cardiology',
    35,
  );
  db.prepare(`INSERT INTO hospital_referrals (from_hospital_id, to_hospital_id, department_name, transfer_minutes) VALUES (?, ?, ?, ?)`).run(
    h2,
    h3,
    'Neurology',
    45,
  );
  db.prepare(`INSERT INTO hospital_referrals (from_hospital_id, to_hospital_id, department_name, transfer_minutes) VALUES (?, ?, ?, ?)`).run(
    h1,
    h3,
    'Neuro-Diagnostics',
    25,
  );

  // Departments
  const insertDept = db.prepare(`INSERT INTO departments (hospital_id, department_name, description) VALUES (?, ?, ?)`);
  const deptCardio = Number(insertDept.run(h1, 'Cardiology', 'Preventive cardiology, echocardiography, and lipid management.').lastInsertRowid);
  const deptNeuro = Number(insertDept.run(h1, 'Neurology', 'Headache clinic, movement disorders, and neuroimaging review.').lastInsertRowid);
  const deptInternal = Number(insertDept.run(h1, 'Internal Medicine', 'Comprehensive primary adult care and chronic disease management.').lastInsertRowid);
  const deptDiagnostics = Number(insertDept.run(h1, 'Diagnostic Laboratory', 'Hematology, clinical biochemistry, thyroid and metabolic panels.').lastInsertRowid);
  const deptH2Cardio = Number(insertDept.run(h2, 'Preventive Cardiology', 'Non-invasive cardiac screening and telehealth consultations.').lastInsertRowid);
  const deptH3Neuro = Number(insertDept.run(h3, 'Clinical Neurology', 'Outpatient neurological evaluations.').lastInsertRowid);

  // Hospital staff
  db.prepare(`INSERT INTO hospital_staff (hospital_id, user_id, staff_role, permissions) VALUES (?, ?, ?, ?)`).run(
    h1,
    hAdmin,
    'Hospital Administrator',
    'all_admin,upload_reports,manage_appointments,manage_doctors',
  );

  // Doctor profiles (synthetic demo identifiers clearly marked DEMO)
  const insertDoc = db.prepare(`
    INSERT INTO doctor_profiles (user_id, registration_number, qualifications, specialization, experience, consultation_fee, languages_spoken, bio, verification_doc_ref, verification_status, online_consultation_enabled)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  insertDoc.run(
    d1,
    'DEMO-MCI-44102',
    'MD, DM (Cardiology)',
    'Cardiology',
    12,
    1200,
    'English, Hindi, Kannada',
    'Focuses on preventive cardiology, lipid optimization, and long-term hypertension care with clear patient communication.',
    'DEMO-CRED-44102.pdf',
    'verified',
    1,
  );
  insertDoc.run(
    d2,
    'DEMO-MCI-38910',
    'MD, DM (Neurology)',
    'Neurology',
    18,
    1500,
    'English, Mandarin',
    'Senior clinical neurologist specializing in migraine management, peripheral neuropathy, and neuroimaging interpretation.',
    'DEMO-CRED-38910.pdf',
    'verified',
    1,
  );
  insertDoc.run(
    d3,
    'DEMO-MCI-51204',
    'MBBS, MD (Internal Medicine)',
    'Internal Medicine',
    9,
    800,
    'English, Hindi',
    'Comprehensive adult physician managing metabolic health, thyroid balance, and diagnostic lab follow-ups.',
    'DEMO-CRED-51204.pdf',
    'verified',
    1,
  );
  insertDoc.run(
    d4,
    'DEMO-MCI-60192',
    'MS (Orthopedics)',
    'Orthopedics',
    7,
    950,
    'English, Telugu, Hindi',
    'Sports injury and joint preservation specialist awaiting final verification review.',
    'DEMO-CRED-60192.pdf',
    'pending',
    0,
  );

  // Doctor-Hospital affiliations
  const insertAffil = db.prepare(`INSERT INTO doctor_hospitals (doctor_id, hospital_id, department_id, affiliation_status) VALUES (?, ?, ?, ?)`);
  insertAffil.run(d1, h1, deptCardio, 'approved');
  insertAffil.run(d1, h2, deptH2Cardio, 'approved');
  insertAffil.run(d2, h1, deptNeuro, 'approved');
  insertAffil.run(d2, h3, deptH3Neuro, 'approved');
  insertAffil.run(d3, h1, deptInternal, 'approved');
  insertAffil.run(d4, h1, deptDiagnostics, 'pending');

  // Weekly availability (Mon-Sat for verified doctors)
  const insertAvail = db.prepare(`
    INSERT INTO doctor_availability (doctor_id, hospital_id, weekday, start_time, end_time, slot_duration, is_active)
    VALUES (?, ?, ?, ?, ?, ?, 1)
  `);
  for (const weekday of [1, 2, 3, 4, 5, 6]) {
    insertAvail.run(d1, h1, weekday, '09:00', '13:00', 30);
    insertAvail.run(d1, h1, weekday, '15:00', '18:00', 30);
    insertAvail.run(d2, h1, weekday, '10:00', '14:00', 30);
    insertAvail.run(d3, h1, weekday, '09:30', '13:30', 30);
    insertAvail.run(d3, h1, weekday, '16:00', '19:00', 30);
  }
  // Sunday limited slots for Dr. Kapoor
  insertAvail.run(d1, h1, 0, '10:00', '12:00', 30);

  // Generate real synthetic PDF files in private storage
  const cbcPdfKey = 'seed_cbc_aarav_2026_11.pdf';
  const lipidPdfKey = 'seed_lipid_aarav_2026_10.pdf';
  const thyroidPdfKey = 'seed_thyroid_priya_2026_11.pdf';

  fs.writeFileSync(
    path.join(STORAGE_REPORTS_DIR, cbcPdfKey),
    buildSyntheticPdfBuffer([
      'DOCMOH DIAGNOSTICS LABORATORY - SYNTHETIC SAMPLE REPORT',
      'Patient: Aarav Mehta (DOB: 1992-04-18) | Category: Complete Blood Count (CBC)',
      'Lab: Aurora Clinical Diagnostics | Date: 2026-11-18',
      '------------------------------------------------------------------------',
      'Hemoglobin: 14.2 g/dL (Reference Range: 13.5 - 17.5 g/dL) [NORMAL]',
      'WBC Count: 11.4 x10^3/uL (Reference Range: 4.0 - 11.0 x10^3/uL) [HIGH]',
      'Platelet Count: 245 x10^3/uL (Reference Range: 150 - 410 x10^3/uL) [NORMAL]',
      'RBC Count: 4.9 million/uL (Reference Range: 4.5 - 5.9 million/uL) [NORMAL]',
      'Hematocrit (PCV): 43.1 % (Reference Range: 41.0 - 50.0 %) [NORMAL]',
      'MCV: 88.0 fL (Reference Range: 80.0 - 100.0 fL) [NORMAL]',
      'Note: Mildly elevated WBC count. Correlate clinically with recent infection or stress.',
    ]),
  );

  fs.writeFileSync(
    path.join(STORAGE_REPORTS_DIR, lipidPdfKey),
    buildSyntheticPdfBuffer([
      'DOCMOH DIAGNOSTICS LABORATORY - SYNTHETIC SAMPLE REPORT',
      'Patient: Aarav Mehta (DOB: 1992-04-18) | Category: Lipid Profile',
      'Lab: Aurora Clinical Diagnostics | Date: 2026-10-22',
      '------------------------------------------------------------------------',
      'Total Cholesterol: 214 mg/dL (Reference Range: < 200 mg/dL) [HIGH]',
      'LDL Cholesterol: 138 mg/dL (Reference Range: < 100 mg/dL) [HIGH]',
      'HDL Cholesterol: 48 mg/dL (Reference Range: >= 40 mg/dL) [NORMAL]',
      'Triglycerides: 142 mg/dL (Reference Range: < 150 mg/dL) [NORMAL]',
      'VLDL Cholesterol: 28 mg/dL (Reference Range: 5 - 30 mg/dL) [NORMAL]',
      'Note: Borderline elevated Total and LDL cholesterol. Discuss lifestyle/diet with cardiologist.',
    ]),
  );

  fs.writeFileSync(
    path.join(STORAGE_REPORTS_DIR, thyroidPdfKey),
    buildSyntheticPdfBuffer([
      'DOCMOH DIAGNOSTICS LABORATORY - SYNTHETIC SAMPLE REPORT',
      'Patient: Priya Nair (DOB: 1988-09-05) | Category: Thyroid Test',
      'Lab: Aurora Clinical Diagnostics | Date: 2026-11-12',
      '------------------------------------------------------------------------',
      'TSH (Thyroid Stimulating Hormone): 3.4 mIU/L (Reference Range: 0.4 - 4.5 mIU/L) [NORMAL]',
      'Free T4: 1.25 ng/dL (Reference Range: 0.8 - 1.8 ng/dL) [NORMAL]',
      'Free T3: 3.1 pg/mL (Reference Range: 2.3 - 4.2 pg/mL) [NORMAL]',
    ]),
  );

  const insertReport = db.prepare(`
    INSERT INTO medical_reports (patient_id, hospital_id, uploaded_by, associated_doctor_id, report_title, report_category, laboratory_name, file_storage_key, file_mime_type, file_size_bytes, report_date, verification_status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'application/pdf', ?, ?, 'verified')
  `);
  const r1 = Number(
    insertReport.run(
      p1,
      h1,
      hAdmin,
      d3,
      'Complete Blood Count (CBC) — November 2026',
      'Complete Blood Count (CBC)',
      'Aurora Clinical Diagnostics',
      cbcPdfKey,
      fs.statSync(path.join(STORAGE_REPORTS_DIR, cbcPdfKey)).size,
      '2026-11-18',
    ).lastInsertRowid,
  );
  const r2 = Number(
    insertReport.run(
      p1,
      h1,
      hAdmin,
      d1,
      'Fasting Lipid Profile — October 2026',
      'Lipid Profile',
      'Aurora Clinical Diagnostics',
      lipidPdfKey,
      fs.statSync(path.join(STORAGE_REPORTS_DIR, lipidPdfKey)).size,
      '2026-10-22',
    ).lastInsertRowid,
  );
  const r3 = Number(
    insertReport.run(
      p2,
      h1,
      hAdmin,
      d3,
      'Thyroid Function Panel (TSH, FT4, FT3)',
      'Thyroid Test',
      'Aurora Clinical Diagnostics',
      thyroidPdfKey,
      fs.statSync(path.join(STORAGE_REPORTS_DIR, thyroidPdfKey)).size,
      '2026-11-12',
    ).lastInsertRowid,
  );

  const insertParam = db.prepare(`
    INSERT INTO report_parameters (report_id, parameter_name, parameter_value, unit, reference_range, abnormal_flag)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  // CBC parameters
  insertParam.run(r1, 'Hemoglobin', '14.2', 'g/dL', '13.5 - 17.5', 'normal');
  insertParam.run(r1, 'WBC Count', '11.4', 'x10^3/uL', '4.0 - 11.0', 'high');
  insertParam.run(r1, 'Platelet Count', '245', 'x10^3/uL', '150 - 410', 'normal');
  insertParam.run(r1, 'RBC Count', '4.9', 'million/uL', '4.5 - 5.9', 'normal');
  insertParam.run(r1, 'Hematocrit (PCV)', '43.1', '%', '41.0 - 50.0', 'normal');
  // Lipid parameters
  insertParam.run(r2, 'Total Cholesterol', '214', 'mg/dL', '< 200', 'high');
  insertParam.run(r2, 'LDL Cholesterol', '138', 'mg/dL', '< 100', 'high');
  insertParam.run(r2, 'HDL Cholesterol', '48', 'mg/dL', '>= 40', 'normal');
  insertParam.run(r2, 'Triglycerides', '142', 'mg/dL', '< 150', 'normal');
  // Thyroid parameters
  insertParam.run(r3, 'TSH', '3.4', 'mIU/L', '0.4 - 4.5', 'normal');
  insertParam.run(r3, 'Free T4', '1.25', 'ng/dL', '0.8 - 1.8', 'normal');

  // Appointments (future & completed)
  const insertAppt = db.prepare(`
    INSERT INTO appointments (patient_id, doctor_id, hospital_id, department_id, appointment_date, start_time, end_time, consultation_type, consultation_reason, symptoms_notes, doctor_notes, appointment_status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const aCompleted = Number(
    insertAppt.run(
      p1,
      d1,
      h1,
      deptCardio,
      '2026-10-25',
      '10:00',
      '10:30',
      'in_person',
      'Annual lipid & cardiovascular review',
      'Occasional fatigue in evenings; requested preventive panel review.',
      'Reviewed October lipid profile. Recommended structured cardio 150 min/week, dietary fiber increase, and follow-up lipid check in 12 weeks.',
      'completed',
    ).lastInsertRowid,
  );
  const aUpcoming = Number(
    insertAppt.run(
      p1,
      d1,
      h1,
      deptCardio,
      '2026-12-03',
      '10:30',
      '11:00',
      'online',
      'Follow-up on November CBC & preventive care plan',
      'Mild elevated WBC on CBC; no fever.',
      '',
      'confirmed',
    ).lastInsertRowid,
  );
  insertAppt.run(
    p2,
    d3,
    h1,
    deptInternal,
    '2026-12-04',
    '11:00',
    '11:30',
    'online',
    'Thyroid medication dosage review',
    'Feeling well; routine 6-month lab check.',
    '',
    'pending',
  );

  // Video consultation entry for upcoming online appointment
  db.prepare(`
    INSERT INTO video_consultations (appointment_id, provider, provider_room_id, consultation_status)
    VALUES (?, 'none', ?, 'scheduled')
  `).run(aUpcoming, `docmoh-room-${aUpcoming}-demo`);

  // Completed Prescription
  const rx1 = Number(
    db
      .prepare(`
      INSERT INTO prescriptions (appointment_id, patient_id, doctor_id, hospital_id, clinical_assessment, instructions, follow_up_date, doctor_approved, signature_hash, version)
      VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, 1)
    `)
      .run(
        aCompleted,
        p1,
        d1,
        h1,
        'Borderline hyperlipidemia with normal fasting triglycerides and Vitamin D insufficiency.',
        'Maintain Mediterranean-style high-fiber diet, limit saturated fats, 30 min brisk walking 5 days/week.',
        '2027-01-25',
        'sig-kapoor-rx1-verified',
      ).lastInsertRowid,
  );
  const insertRxItem = db.prepare(`
    INSERT INTO prescription_items (prescription_id, medicine_name, dosage, frequency, duration, instructions)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  insertRxItem.run(rx1, 'Cholecalciferol (Vitamin D3)', '1000 IU', 'Once daily', '90 days', 'Take after breakfast');
  insertRxItem.run(rx1, 'Omega-3 Fatty Acid Supplement', '1000 mg', 'Once daily', '60 days', 'Take with evening meal');

  // Patient consent: Aarav granted access to Dr. Ananya Kapoor
  db.prepare(`
    INSERT INTO patient_consents (patient_id, granted_to_user_id, permission_type)
    VALUES (?, ?, 'full_records')
  `).run(p1, d1);

  // Notifications
  const insertNotif = db.prepare(`
    INSERT INTO notifications (user_id, title, message, notification_type, is_read)
    VALUES (?, ?, ?, ?, ?)
  `);
  insertNotif.run(
    p1,
    'New medical report available',
    'Aurora Clinical Diagnostics uploaded Complete Blood Count (CBC) — November 2026.',
    'report_uploaded',
    0,
  );
  insertNotif.run(
    p1,
    'Online consultation confirmed',
    'Dr. Ananya Kapoor confirmed your online consultation on 2026-12-03 at 10:30.',
    'appointment_confirmed',
    0,
  );
  insertNotif.run(
    d3,
    'New appointment request',
    'Priya Nair requested an online consultation on 2026-12-04 at 11:00.',
    'appointment_requested',
    0,
  );
  insertNotif.run(
    superAdmin,
    'Verification queue pending',
    '1 hospital and 1 doctor verification submission awaiting review.',
    'admin_review',
    0,
  );

  // Notification preferences for seeded users
  const insertPref = db.prepare(`INSERT OR IGNORE INTO notification_preferences (user_id, in_app, email_enabled, sms_enabled) VALUES (?, 1, 1, 0)`);
  for (const uid of [p1, p2, d1, d2, d3, d4, hAdmin, superAdmin]) {
    insertPref.run(uid);
  }

  // System settings
  db.prepare(`INSERT OR IGNORE INTO system_settings (key, value) VALUES (?, ?)`).run('require_doctor_verification', 'true');
  db.prepare(`INSERT OR IGNORE INTO system_settings (key, value) VALUES (?, ?)`).run('require_hospital_verification', 'true');
  db.prepare(`INSERT OR IGNORE INTO system_settings (key, value) VALUES (?, ?)`).run('max_report_upload_mb', '10');
  db.prepare(`INSERT OR IGNORE INTO system_settings (key, value) VALUES (?, ?)`).run('ai_retention_days', '365');

  // Audit log seed
  db.prepare(`
    INSERT INTO audit_logs (actor_user_id, action, resource_type, resource_id, metadata)
    VALUES (?, 'SEED_DATABASE', 'system', 'init', '{"mode":"synthetic_demo"}')
  `).run(superAdmin);
}

createSchema();
seedIfEmpty();
