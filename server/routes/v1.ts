import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { db, STORAGE_REPORTS_DIR } from '../db/database.ts';
import {
  createRateLimiter,
  hashPassword,
  resolveSafeStoragePath,
  sha256Hex,
  signAccessToken,
  signReportDownloadToken,
  validatePasswordStrength,
  validateUploadedFileSignature,
  verifyAccessToken,
  verifyPassword,
  verifyReportDownloadToken,
  type JwtPayload,
} from '../core/security.ts';
import {
  BackgroundJobQueue,
  EntityCache,
  HospitalReferralGraph,
  binarySearchById,
  bubbleSort,
  findConflictingAppointments,
  generateAvailableSlots,
  insertionSort,
  linearSearch,
  mergeSort,
  quickSort,
  timeToMinutes,
  type AvailabilityWindow,
  type BlockedInterval,
  type ExistingAppointmentSlot,
} from '../algorithms/dsa.ts';
import {
  answerReportQuestion,
  generateStructuredReportExplanation,
} from '../services/aiService.ts';
import { createOrGetVideoSession } from '../services/videoService.ts';

interface AuthRequest extends Request {
  auth?: JwtPayload;
}

const router = express.Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
});

const doctorCache = new EntityCache<unknown>(45_000);
const jobQueue = new BackgroundJobQueue();
const authLimiter = createRateLimiter(30, 60_000);
const aiLimiter = createRateLimiter(20, 60_000);

function logAudit(
  actorUserId: number | null,
  action: string,
  resourceType: string,
  resourceId: string | number,
  req: Request,
  metadata: Record<string, unknown> = {},
): void {
  try {
    db.prepare(
      `INSERT INTO audit_logs (actor_user_id, action, resource_type, resource_id, ip_address, metadata)
       VALUES (?, ?, ?, ?, ?, ?)`,
    ).run(
      actorUserId,
      action,
      resourceType,
      String(resourceId),
      req.ip ?? '127.0.0.1',
      JSON.stringify(metadata),
    );
  } catch (err) {
    console.error('Audit log error:', err);
  }
}

function recordLoginHistory(
  userId: number | null,
  emailAttempted: string,
  role: string | null,
  status: 'success' | 'failed' | 'suspended',
  req: Request,
  failureReason = '',
): void {
  try {
    const userAgent = String(req.headers['user-agent'] ?? '').slice(0, 250);
    db.prepare(
      `INSERT INTO login_history (user_id, email_attempted, role, status, failure_reason, ip_address, user_agent)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run(userId, emailAttempted.toLowerCase(), role, status, failureReason, req.ip ?? '127.0.0.1', userAgent);
  } catch (err) {
    console.error('Login history error:', err);
  }
}

function enqueueNotification(
  userId: number,
  title: string,
  message: string,
  notificationType: string,
): void {
  const id = `notif-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  jobQueue.enqueue(id, 'notification', { userId, title, message, notificationType });
  jobQueue.processNext((job) => {
    const p = job.payload as {
      userId: number;
      title: string;
      message: string;
      notificationType: string;
    };
    db.prepare(
      `INSERT INTO notifications (user_id, title, message, notification_type) VALUES (?, ?, ?, ?)`,
    ).run(p.userId, p.title, p.message, p.notificationType);
    return true;
  });
}

function requireAuth(req: AuthRequest, res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  const token = header.slice('Bearer '.length).trim();
  const payload = verifyAccessToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Invalid or expired session token.' });
    return;
  }
  const userRow = db
    .prepare('SELECT id, role, account_status, email FROM users WHERE id = ?')
    .get(payload.sub) as
    | { id: number; role: JwtPayload['role']; account_status: string; email: string }
    | undefined;
  if (!userRow) {
    res.status(401).json({ error: 'Account no longer exists.' });
    return;
  }
  if (userRow.account_status === 'suspended') {
    res.status(403).json({ error: 'This account has been suspended by an administrator.' });
    return;
  }
  req.auth = { ...payload, role: userRow.role, email: userRow.email };
  next();
}

function requireRole(...roles: JwtPayload['role'][]) {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    if (!req.auth || !roles.includes(req.auth.role)) {
      res.status(403).json({ error: 'You do not have permission to perform this action.' });
      return;
    }
    next();
  };
}

function canDoctorAccessPatient(doctorId: number, patientId: number): boolean {
  const consent = db
    .prepare(
      `SELECT id FROM patient_consents
       WHERE patient_id = ? AND granted_to_user_id = ? AND revoked_at IS NULL
         AND (expires_at IS NULL OR expires_at > datetime('now'))
       LIMIT 1`,
    )
    .get(patientId, doctorId);
  if (consent) return true;

  const appt = db
    .prepare(
      `SELECT id FROM appointments
       WHERE patient_id = ? AND doctor_id = ? AND appointment_status IN ('confirmed', 'completed')
       LIMIT 1`,
    )
    .get(patientId, doctorId);
  return Boolean(appt);
}

function canUserAccessReport(
  userId: number,
  role: JwtPayload['role'],
  report: {
    patient_id: number;
    hospital_id: number | null;
    uploaded_by: number;
    associated_doctor_id: number | null;
  },
): boolean {
  if (role === 'patient') {
    return report.patient_id === userId;
  }
  if (role === 'doctor') {
    if (report.associated_doctor_id === userId || report.uploaded_by === userId) return true;
    return canDoctorAccessPatient(userId, report.patient_id);
  }
  if (role === 'hospital_admin') {
    if (report.uploaded_by === userId) return true;
    if (!report.hospital_id) return false;
    const staff = db
      .prepare('SELECT id FROM hospital_staff WHERE hospital_id = ? AND user_id = ?')
      .get(report.hospital_id, userId);
    return Boolean(staff);
  }
  if (role === 'super_admin') {
    return false; // Super admin manages platform & audit logs, not private clinical contents directly
  }
  return false;
}

function buildUserResponse(userId: number) {
  const user = db
    .prepare(
      `SELECT id, full_name, email, phone, role, account_status, email_verified, phone_verified, avatar_url, last_login_at, created_at
       FROM users WHERE id = ?`,
    )
    .get(userId) as Record<string, unknown> | undefined;
  if (!user) return null;

  let profile: unknown = null;
  if (user.role === 'patient') {
    profile = db.prepare('SELECT * FROM patient_profiles WHERE user_id = ?').get(userId) ?? null;
  } else if (user.role === 'doctor') {
    profile = db.prepare('SELECT * FROM doctor_profiles WHERE user_id = ?').get(userId) ?? null;
  } else if (user.role === 'hospital_admin') {
    profile =
      db
        .prepare(
          `SELECT h.*, hs.staff_role, hs.permissions
           FROM hospital_staff hs
           JOIN hospitals h ON h.id = hs.hospital_id
           WHERE hs.user_id = ? LIMIT 1`,
        )
        .get(userId) ?? null;
  }
  return { ...user, profile };
}

function issueAuthTokens(userId: number, role: JwtPayload['role'], email: string) {
  const accessToken = signAccessToken({ sub: userId, role, email }, 3600);
  const rawRefresh = crypto.randomBytes(32).toString('hex');
  const tokenHash = sha256Hex(rawRefresh);
  const expiresAt = new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString();
  db.prepare(
    `INSERT INTO refresh_tokens (user_id, token_hash, expires_at) VALUES (?, ?, ?)`,
  ).run(userId, tokenHash, expiresAt);
  return { accessToken, refreshToken: rawRefresh };
}

// =========================
// 1. AUTHENTICATION ROUTES
// =========================

const registerSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  email: z.string().trim().email(),
  phone: z.string().trim().min(7).max(24),
  password: z.string().min(8).max(128),
  role: z.enum(['patient', 'doctor', 'hospital_admin']).default('patient'),
  privacyConsent: z.literal(true),
  termsConsent: z.literal(true),
  // Patient fields
  dateOfBirth: z.string().optional(),
  gender: z.string().optional(),
  emergencyContact: z.string().optional(),
  bloodGroup: z.string().optional(),
  address: z.string().optional(),
  allergies: z.string().optional(),
  existingConditions: z.string().optional(),
  currentMedications: z.string().optional(),
  previousSurgeries: z.string().optional(),
  // Doctor fields
  registrationNumber: z.string().optional(),
  qualifications: z.string().optional(),
  specialization: z.string().optional(),
  experience: z.coerce.number().int().min(0).max(70).optional(),
  consultationFee: z.coerce.number().min(0).max(50000).optional(),
  languagesSpoken: z.string().optional(),
  bio: z.string().max(1000).optional(),
  // Hospital fields
  hospitalName: z.string().optional(),
  hospitalCity: z.string().optional(),
  hospitalState: z.string().optional(),
  hospitalAddress: z.string().optional(),
  hospitalDescription: z.string().optional(),
});

router.post('/auth/register', authLimiter, (req, res) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message ?? 'Invalid registration data.',
      issues: parsed.error.issues,
    });
    return;
  }
  const data = parsed.data;
  const pwCheck = validatePasswordStrength(data.password);
  if (!pwCheck.valid) {
    res.status(400).json({ error: pwCheck.message });
    return;
  }

  const existing = db
    .prepare('SELECT id FROM users WHERE lower(email) = lower(?)')
    .get(data.email);
  if (existing) {
    res.status(409).json({ error: 'An account with this email already exists.' });
    return;
  }

  if (data.role === 'patient') {
    if (!data.dateOfBirth || !data.gender || !data.emergencyContact) {
      res.status(400).json({
        error: 'Date of birth, gender, and emergency contact are required for patient accounts.',
      });
      return;
    }
  } else if (data.role === 'doctor') {
    if (!data.registrationNumber || !data.qualifications || !data.specialization) {
      res.status(400).json({
        error: 'Medical registration number, qualifications, and specialization are required.',
      });
      return;
    }
    const dupReg = db
      .prepare('SELECT id FROM doctor_profiles WHERE registration_number = ?')
      .get(data.registrationNumber);
    if (dupReg) {
      res.status(409).json({ error: 'This medical registration number is already registered.' });
      return;
    }
  } else if (data.role === 'hospital_admin') {
    if (!data.hospitalName || !data.hospitalCity || !data.hospitalState || !data.hospitalAddress) {
      res.status(400).json({
        error: 'Hospital name, address, city, and state are required for hospital registration.',
      });
      return;
    }
  }

  const pwHash = hashPassword(data.password);

  try {
    db.exec('BEGIN IMMEDIATE');
    const userRes = db
      .prepare(
        `INSERT INTO users (full_name, email, phone, password_hash, role, account_status, email_verified, phone_verified, last_login_at)
         VALUES (?, ?, ?, ?, ?, 'active', 0, 0, datetime('now'))`,
      )
      .run(data.fullName, data.email.toLowerCase(), data.phone, pwHash, data.role);
    const userId = Number(userRes.lastInsertRowid);

    if (data.role === 'patient') {
      db.prepare(
        `INSERT INTO patient_profiles (user_id, date_of_birth, gender, blood_group, emergency_contact, address, allergies, existing_conditions, current_medications, previous_surgeries)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        userId,
        data.dateOfBirth!,
        data.gender!,
        data.bloodGroup || null,
        data.emergencyContact!,
        data.address || '',
        data.allergies || '',
        data.existingConditions || '',
        data.currentMedications || '',
        data.previousSurgeries || '',
      );
    } else if (data.role === 'doctor') {
      db.prepare(
        `INSERT INTO doctor_profiles (user_id, registration_number, qualifications, specialization, experience, consultation_fee, languages_spoken, bio, verification_status, online_consultation_enabled)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', 1)`,
      ).run(
        userId,
        data.registrationNumber!,
        data.qualifications!,
        data.specialization!,
        data.experience ?? 1,
        data.consultationFee ?? 600,
        data.languagesSpoken || 'English',
        data.bio || '',
      );
      doctorCache.invalidateByPrefix('doctors:');
    } else if (data.role === 'hospital_admin') {
      const hospRes = db
        .prepare(
          `INSERT INTO hospitals (name, description, address, city, state, contact_number, email, verification_status)
           VALUES (?, ?, ?, ?, ?, ?, ?, 'pending')`,
        )
        .run(
          data.hospitalName!,
          data.hospitalDescription || 'Registered healthcare facility on DocMoh.',
          data.hospitalAddress!,
          data.hospitalCity!,
          data.hospitalState!,
          data.phone,
          data.email.toLowerCase(),
        );
      const hospId = Number(hospRes.lastInsertRowid);
      db.prepare(
        `INSERT INTO hospital_staff (hospital_id, user_id, staff_role, permissions)
         VALUES (?, ?, 'Hospital Administrator', 'all_admin,upload_reports,manage_appointments,manage_doctors')`,
      ).run(hospId, userId);
    }

    db.prepare(
      `INSERT INTO notification_preferences (user_id, in_app, email_enabled, sms_enabled) VALUES (?, 1, 1, 0)`,
    ).run(userId);

    db.exec('COMMIT');

    enqueueNotification(
      userId,
      'Welcome to DocMoh',
      data.role === 'patient'
        ? 'Your health profile is ready. You can now upload records, explore DocMoh AI, and book consultations.'
        : 'Your onboarding submission has been received and queued for credential verification.',
      'welcome',
    );
    recordLoginHistory(userId, data.email, data.role, 'success', req);
    logAudit(userId, 'USER_REGISTER', 'user', userId, req, { role: data.role });

    const tokens = issueAuthTokens(userId, data.role, data.email.toLowerCase());
    res.status(201).json({
      ...tokens,
      user: buildUserResponse(userId),
      verificationPending: data.role !== 'patient',
    });
  } catch (err) {
    db.exec('ROLLBACK');
    console.error('Register error:', err);
    res.status(500).json({ error: 'Unable to complete registration.' });
  }
});

const loginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1),
});

router.post('/auth/login', authLimiter, (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please provide a valid email and password.' });
    return;
  }
  const { email, password } = parsed.data;
  const user = db
    .prepare('SELECT id, email, password_hash, role, account_status FROM users WHERE lower(email) = lower(?)')
    .get(email) as
    | {
        id: number;
        email: string;
        password_hash: string;
        role: JwtPayload['role'];
        account_status: string;
      }
    | undefined;

  if (!user || !verifyPassword(password, user.password_hash)) {
    recordLoginHistory(
      user?.id ?? null,
      email,
      user?.role ?? null,
      'failed',
      req,
      user ? 'Invalid password' : 'Account not found',
    );
    logAudit(user?.id ?? null, 'USER_LOGIN_FAILED', 'user', user?.id ?? email, req);
    res.status(401).json({ error: 'Invalid email or password.' });
    return;
  }
  if (user.account_status === 'suspended') {
    recordLoginHistory(user.id, email, user.role, 'suspended', req, 'Account suspended');
    res.status(403).json({ error: 'This account has been suspended. Contact support.' });
    return;
  }

  db.prepare(`UPDATE users SET last_login_at = datetime('now'), updated_at = datetime('now') WHERE id = ?`).run(
    user.id,
  );
  recordLoginHistory(user.id, user.email, user.role, 'success', req);
  const tokens = issueAuthTokens(user.id, user.role, user.email);
  logAudit(user.id, 'USER_LOGIN', 'user', user.id, req);
  res.json({
    ...tokens,
    user: buildUserResponse(user.id),
  });
});

router.get('/auth/login-history', requireAuth, (req: AuthRequest, res) => {
  const showAll = req.auth!.role === 'super_admin' && req.query.scope === 'all';
  const rows = showAll
    ? db
        .prepare(
          `SELECT lh.*, u.full_name
           FROM login_history lh
           LEFT JOIN users u ON u.id = lh.user_id
           ORDER BY lh.id DESC LIMIT 100`,
        )
        .all()
    : db
        .prepare(
          `SELECT id, user_id, email_attempted, role, status, failure_reason, ip_address, user_agent, logged_in_at
           FROM login_history
           WHERE user_id = ?
           ORDER BY id DESC LIMIT 25`,
        )
        .all(req.auth!.sub);
  res.json({ loginHistory: rows });
});

router.post('/auth/refresh', (req, res) => {
  const rawToken = typeof req.body?.refreshToken === 'string' ? req.body.refreshToken : '';
  if (!rawToken) {
    res.status(400).json({ error: 'Refresh token required.' });
    return;
  }
  const tokenHash = sha256Hex(rawToken);
  const record = db
    .prepare(
      `SELECT rt.id, rt.user_id, rt.expires_at, rt.revoked_at, u.role, u.email, u.account_status
       FROM refresh_tokens rt
       JOIN users u ON u.id = rt.user_id
       WHERE rt.token_hash = ?`,
    )
    .get(tokenHash) as
    | {
        id: number;
        user_id: number;
        expires_at: string;
        revoked_at: string | null;
        role: JwtPayload['role'];
        email: string;
        account_status: string;
      }
    | undefined;

  if (
    !record ||
    record.revoked_at !== null ||
    new Date(record.expires_at).getTime() < Date.now() ||
    record.account_status === 'suspended'
  ) {
    res.status(401).json({ error: 'Refresh token invalid or expired.' });
    return;
  }

  db.prepare(`UPDATE refresh_tokens SET revoked_at = datetime('now') WHERE id = ?`).run(record.id);
  const tokens = issueAuthTokens(record.user_id, record.role, record.email);
  res.json({ ...tokens, user: buildUserResponse(record.user_id) });
});

router.post('/auth/logout', requireAuth, (req: AuthRequest, res) => {
  const rawToken = typeof req.body?.refreshToken === 'string' ? req.body.refreshToken : '';
  if (rawToken) {
    db.prepare(`UPDATE refresh_tokens SET revoked_at = datetime('now') WHERE token_hash = ?`).run(
      sha256Hex(rawToken),
    );
  }
  logAudit(req.auth!.sub, 'USER_LOGOUT', 'user', req.auth!.sub, req);
  res.json({ success: true });
});

router.post('/auth/verify-email', requireAuth, (req: AuthRequest, res) => {
  db.prepare(`UPDATE users SET email_verified = 1, updated_at = datetime('now') WHERE id = ?`).run(
    req.auth!.sub,
  );
  res.json({ emailVerified: true, user: buildUserResponse(req.auth!.sub) });
});

router.post('/auth/verify-otp', requireAuth, (req: AuthRequest, res) => {
  const otp = String(req.body?.otp ?? '').trim();
  const smsConfigured = Boolean(process.env.SMS_PROVIDER_API_KEY?.trim());
  if (!smsConfigured) {
    // Allow synthetic sandbox verification when external SMS provider is unconfigured, clearly marked
    if (otp !== '123456') {
      res.status(400).json({
        error: 'External SMS OTP provider is not configured. In synthetic demo mode, enter 123456 to verify mobile.',
      });
      return;
    }
  }
  db.prepare(`UPDATE users SET phone_verified = 1, updated_at = datetime('now') WHERE id = ?`).run(
    req.auth!.sub,
  );
  res.json({ phoneVerified: true, user: buildUserResponse(req.auth!.sub) });
});

router.post('/auth/forgot-password', authLimiter, (req, res) => {
  const email = String(req.body?.email ?? '').trim().toLowerCase();
  if (!email) {
    res.status(400).json({ error: 'Email is required.' });
    return;
  }
  res.json({
    accepted: true,
    message: process.env.EMAIL_PROVIDER_API_KEY?.trim()
      ? 'If an account matches this email, recovery instructions have been dispatched.'
      : 'Email provider is not configured in this environment. Set EMAIL_PROVIDER_API_KEY to dispatch recovery emails.',
  });
});

router.post('/auth/reset-password', authLimiter, requireAuth, (req: AuthRequest, res) => {
  const newPassword = String(req.body?.newPassword ?? '');
  const check = validatePasswordStrength(newPassword);
  if (!check.valid) {
    res.status(400).json({ error: check.message });
    return;
  }
  db.prepare(`UPDATE users SET password_hash = ?, updated_at = datetime('now') WHERE id = ?`).run(
    hashPassword(newPassword),
    req.auth!.sub,
  );
  logAudit(req.auth!.sub, 'PASSWORD_RESET', 'user', req.auth!.sub, req);
  res.json({ success: true });
});

router.get('/auth/me', requireAuth, (req: AuthRequest, res) => {
  res.json({ user: buildUserResponse(req.auth!.sub) });
});

// =========================
// 2. PATIENT ROUTES
// =========================

router.get('/patients/me', requireAuth, requireRole('patient'), (req: AuthRequest, res) => {
  res.json({ user: buildUserResponse(req.auth!.sub) });
});

const patientUpdateSchema = z.object({
  fullName: z.string().trim().min(2).max(120).optional(),
  phone: z.string().trim().min(7).max(24).optional(),
  dateOfBirth: z.string().optional(),
  gender: z.string().optional(),
  bloodGroup: z.string().optional(),
  emergencyContact: z.string().optional(),
  address: z.string().optional(),
  allergies: z.string().optional(),
  existingConditions: z.string().optional(),
  currentMedications: z.string().optional(),
  previousSurgeries: z.string().optional(),
});

router.put('/patients/me', requireAuth, requireRole('patient'), (req: AuthRequest, res) => {
  const parsed = patientUpdateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid profile data.' });
    return;
  }
  const d = parsed.data;
  const userId = req.auth!.sub;
  const current = db
    .prepare('SELECT * FROM patient_profiles WHERE user_id = ?')
    .get(userId) as Record<string, string | null> | undefined;

  if (!current) {
    res.status(404).json({ error: 'Patient profile not found.' });
    return;
  }

  db.exec('BEGIN IMMEDIATE');
  try {
    if (d.fullName || d.phone) {
      db.prepare(
        `UPDATE users SET full_name = COALESCE(?, full_name), phone = COALESCE(?, phone), updated_at = datetime('now') WHERE id = ?`,
      ).run(d.fullName ?? null, d.phone ?? null, userId);
    }

    const trackedFields: Array<[string, string, string | undefined]> = [
      ['blood_group', 'Blood Group', d.bloodGroup],
      ['allergies', 'Allergies', d.allergies],
      ['existing_conditions', 'Existing Medical Conditions', d.existingConditions],
      ['current_medications', 'Current Medications', d.currentMedications],
      ['previous_surgeries', 'Previous Surgeries', d.previousSurgeries],
      ['emergency_contact', 'Emergency Contact', d.emergencyContact],
    ];

    for (const [col, label, nextVal] of trackedFields) {
      if (nextVal !== undefined && String(current[col] ?? '') !== nextVal) {
        db.prepare(
          `INSERT INTO medical_profile_history (patient_id, changed_field, previous_value, new_value, changed_by)
           VALUES (?, ?, ?, ?, ?)`,
        ).run(userId, label, String(current[col] ?? ''), nextVal, userId);
      }
    }

    db.prepare(
      `UPDATE patient_profiles SET
        date_of_birth = COALESCE(?, date_of_birth),
        gender = COALESCE(?, gender),
        blood_group = COALESCE(?, blood_group),
        emergency_contact = COALESCE(?, emergency_contact),
        address = COALESCE(?, address),
        allergies = COALESCE(?, allergies),
        existing_conditions = COALESCE(?, existing_conditions),
        current_medications = COALESCE(?, current_medications),
        previous_surgeries = COALESCE(?, previous_surgeries),
        updated_at = datetime('now')
       WHERE user_id = ?`,
    ).run(
      d.dateOfBirth ?? null,
      d.gender ?? null,
      d.bloodGroup ?? null,
      d.emergencyContact ?? null,
      d.address ?? null,
      d.allergies ?? null,
      d.existingConditions ?? null,
      d.currentMedications ?? null,
      d.previousSurgeries ?? null,
      userId,
    );
    db.exec('COMMIT');
    logAudit(userId, 'UPDATE_PATIENT_PROFILE', 'patient_profile', userId, req);
    res.json({ user: buildUserResponse(userId) });
  } catch (err) {
    db.exec('ROLLBACK');
    console.error('Patient update error:', err);
    res.status(500).json({ error: 'Unable to update patient profile.' });
  }
});

router.get('/patients/me/history', requireAuth, requireRole('patient'), (req: AuthRequest, res) => {
  const userId = req.auth!.sub;
  const reports = db
    .prepare(
      `SELECT r.id, r.report_title, r.report_category, r.laboratory_name, r.report_date, r.verification_status,
              h.name as hospital_name
       FROM medical_reports r
       LEFT JOIN hospitals h ON h.id = r.hospital_id
       WHERE r.patient_id = ?
       ORDER BY r.report_date DESC`,
    )
    .all(userId);

  const appointments = db
    .prepare(
      `SELECT a.id, a.appointment_date, a.start_time, a.end_time, a.consultation_type, a.consultation_reason,
              a.doctor_notes, a.appointment_status, u.full_name as doctor_name, dp.specialization, h.name as hospital_name
       FROM appointments a
       JOIN users u ON u.id = a.doctor_id
       JOIN doctor_profiles dp ON dp.user_id = a.doctor_id
       JOIN hospitals h ON h.id = a.hospital_id
       WHERE a.patient_id = ?
       ORDER BY a.appointment_date DESC, a.start_time DESC`,
    )
    .all(userId);

  const prescriptions = db
    .prepare(
      `SELECT p.id, p.clinical_assessment, p.instructions, p.follow_up_date, p.created_at,
              u.full_name as doctor_name, h.name as hospital_name
       FROM prescriptions p
       JOIN users u ON u.id = p.doctor_id
       LEFT JOIN hospitals h ON h.id = p.hospital_id
       WHERE p.patient_id = ?
       ORDER BY p.created_at DESC`,
    )
    .all(userId);

  const profileChanges = db
    .prepare(
      `SELECT id, changed_field, previous_value, new_value, changed_at
       FROM medical_profile_history
       WHERE patient_id = ?
       ORDER BY changed_at DESC`,
    )
    .all(userId);

  res.json({ reports, appointments, prescriptions, profileChanges });
});

router.get('/patients/me/reports', requireAuth, requireRole('patient'), (req: AuthRequest, res) => {
  const rows = db
    .prepare(
      `SELECT r.*, h.name as hospital_name, du.full_name as doctor_name
       FROM medical_reports r
       LEFT JOIN hospitals h ON h.id = r.hospital_id
       LEFT JOIN users du ON du.id = r.associated_doctor_id
       WHERE r.patient_id = ?
       ORDER BY r.report_date DESC, r.id DESC`,
    )
    .all(req.auth!.sub);
  res.json({ reports: rows });
});

router.get('/patients/me/appointments', requireAuth, requireRole('patient'), (req: AuthRequest, res) => {
  const rows = db
    .prepare(
      `SELECT a.*, u.full_name as doctor_name, dp.specialization, dp.consultation_fee,
              h.name as hospital_name, vc.consultation_status as video_status
       FROM appointments a
       JOIN users u ON u.id = a.doctor_id
       JOIN doctor_profiles dp ON dp.user_id = a.doctor_id
       JOIN hospitals h ON h.id = a.hospital_id
       LEFT JOIN video_consultations vc ON vc.appointment_id = a.id
       WHERE a.patient_id = ?
       ORDER BY a.appointment_date DESC, a.start_time DESC`,
    )
    .all(req.auth!.sub);
  res.json({ appointments: rows });
});

router.get('/patients/me/consents', requireAuth, requireRole('patient'), (req: AuthRequest, res) => {
  const rows = db
    .prepare(
      `SELECT pc.*, u.full_name as doctor_name, u.email as doctor_email, dp.specialization, dp.registration_number
       FROM patient_consents pc
       JOIN users u ON u.id = pc.granted_to_user_id
       LEFT JOIN doctor_profiles dp ON dp.user_id = pc.granted_to_user_id
       WHERE pc.patient_id = ?
       ORDER BY pc.granted_at DESC`,
    )
    .all(req.auth!.sub);
  res.json({ consents: rows });
});

router.post('/patients/me/consents', requireAuth, requireRole('patient'), (req: AuthRequest, res) => {
  const doctorId = Number(req.body?.doctorId);
  const permissionType = String(req.body?.permissionType ?? 'full_records');
  if (!Number.isInteger(doctorId) || !['full_records', 'reports_only', 'consultation_only'].includes(permissionType)) {
    res.status(400).json({ error: 'Valid doctorId and permissionType required.' });
    return;
  }
  const doc = db.prepare(`SELECT id, full_name FROM users WHERE id = ? AND role = 'doctor'`).get(doctorId) as
    | { id: number; full_name: string }
    | undefined;
  if (!doc) {
    res.status(404).json({ error: 'Doctor not found.' });
    return;
  }
  const existing = db
    .prepare(
      `SELECT id FROM patient_consents WHERE patient_id = ? AND granted_to_user_id = ? AND revoked_at IS NULL`,
    )
    .get(req.auth!.sub, doctorId);
  if (existing) {
    res.status(409).json({ error: 'Active consent is already granted to this doctor.' });
    return;
  }
  const result = db
    .prepare(
      `INSERT INTO patient_consents (patient_id, granted_to_user_id, permission_type) VALUES (?, ?, ?)`,
    )
    .run(req.auth!.sub, doctorId, permissionType);
  enqueueNotification(
    doctorId,
    'Patient record access granted',
    'A patient has authorized you to view their medical records.',
    'consent_granted',
  );
  logAudit(req.auth!.sub, 'GRANT_CONSENT', 'patient_consent', Number(result.lastInsertRowid), req, {
    doctorId,
    permissionType,
  });
  res.status(201).json({ id: Number(result.lastInsertRowid) });
});

router.delete('/patients/me/consents/:id', requireAuth, requireRole('patient'), (req: AuthRequest, res) => {
  const consentId = Number(req.params.id);
  const row = db
    .prepare('SELECT id, patient_id FROM patient_consents WHERE id = ?')
    .get(consentId) as { id: number; patient_id: number } | undefined;
  if (!row || row.patient_id !== req.auth!.sub) {
    res.status(404).json({ error: 'Consent record not found.' });
    return;
  }
  db.prepare(`UPDATE patient_consents SET revoked_at = datetime('now') WHERE id = ?`).run(consentId);
  logAudit(req.auth!.sub, 'REVOKE_CONSENT', 'patient_consent', consentId, req);
  res.json({ revoked: true });
});

// =========================
// 3. DOCTORS ROUTES
// =========================

router.get('/doctors', (req, res) => {
  const q = String(req.query.q ?? '').trim().toLowerCase();
  const specialization = String(req.query.specialization ?? '').trim();
  const city = String(req.query.city ?? '').trim();
  const hospitalId = req.query.hospitalId ? Number(req.query.hospitalId) : null;
  const maxFee = req.query.maxFee ? Number(req.query.maxFee) : null;
  const onlineOnly = req.query.onlineOnly === 'true';

  const cacheKey = `doctors:${q}:${specialization}:${city}:${hospitalId ?? ''}:${maxFee ?? ''}:${onlineOnly}`;
  const cached = doctorCache.get(cacheKey);
  if (cached) {
    res.json({ doctors: cached, cached: true });
    return;
  }

  let sql = `
    SELECT u.id, u.full_name, u.avatar_url, dp.registration_number, dp.qualifications, dp.specialization,
           dp.experience, dp.consultation_fee, dp.languages_spoken, dp.bio, dp.verification_status,
           dp.online_consultation_enabled,
           h.id as primary_hospital_id, h.name as hospital_name, h.city as hospital_city,
           d.id as department_id, d.department_name
    FROM users u
    JOIN doctor_profiles dp ON dp.user_id = u.id
    LEFT JOIN doctor_hospitals dh ON dh.doctor_id = u.id AND dh.affiliation_status = 'approved'
    LEFT JOIN hospitals h ON h.id = dh.hospital_id
    LEFT JOIN departments d ON d.id = dh.department_id
    WHERE u.role = 'doctor' AND u.account_status = 'active' AND dp.verification_status = 'verified'
  `;
  const params: Array<string | number> = [];
  if (specialization) {
    sql += ' AND lower(dp.specialization) = lower(?)';
    params.push(specialization);
  }
  if (city) {
    sql += ' AND lower(h.city) = lower(?)';
    params.push(city);
  }
  if (hospitalId) {
    sql += ' AND h.id = ?';
    params.push(hospitalId);
  }
  if (maxFee && Number.isFinite(maxFee)) {
    sql += ' AND dp.consultation_fee <= ?';
    params.push(maxFee);
  }
  if (onlineOnly) {
    sql += ' AND dp.online_consultation_enabled = 1';
  }
  if (q) {
    sql += ` AND (lower(u.full_name) LIKE ? OR lower(dp.specialization) LIKE ? OR lower(COALESCE(h.name, '')) LIKE ?)`;
    const like = `%${q}%`;
    params.push(like, like, like);
  }
  sql += ' GROUP BY u.id ORDER BY dp.experience DESC, u.full_name ASC';

  const doctors = db.prepare(sql).all(...params);
  doctorCache.set(cacheKey, doctors);
  res.json({ doctors, cached: false });
});

router.get('/doctors/me/appointments', requireAuth, requireRole('doctor'), (req: AuthRequest, res) => {
  const rows = db
    .prepare(
      `SELECT a.*, pu.full_name as patient_name, pu.phone as patient_phone,
              pp.blood_group, pp.gender, pp.date_of_birth,
              h.name as hospital_name, vc.consultation_status as video_status
       FROM appointments a
       JOIN users pu ON pu.id = a.patient_id
       LEFT JOIN patient_profiles pp ON pp.user_id = a.patient_id
       JOIN hospitals h ON h.id = a.hospital_id
       LEFT JOIN video_consultations vc ON vc.appointment_id = a.id
       WHERE a.doctor_id = ?
       ORDER BY a.appointment_date ASC, a.start_time ASC`,
    )
    .all(req.auth!.sub);
  res.json({ appointments: rows });
});

router.get('/doctors/me/patients', requireAuth, requireRole('doctor'), (req: AuthRequest, res) => {
  const doctorId = req.auth!.sub;
  const rows = db
    .prepare(
      `SELECT DISTINCT u.id, u.full_name, u.email, u.phone, pp.date_of_birth, pp.gender, pp.blood_group,
              pp.allergies, pp.existing_conditions,
              CASE WHEN pc.id IS NOT NULL THEN 'explicit_consent' ELSE 'appointment_relation' END as access_basis
       FROM users u
       JOIN patient_profiles pp ON pp.user_id = u.id
       LEFT JOIN patient_consents pc
         ON pc.patient_id = u.id AND pc.granted_to_user_id = ? AND pc.revoked_at IS NULL
            AND (pc.expires_at IS NULL OR pc.expires_at > datetime('now'))
       LEFT JOIN appointments a
         ON a.patient_id = u.id AND a.doctor_id = ? AND a.appointment_status IN ('confirmed', 'completed')
       WHERE u.role = 'patient' AND (pc.id IS NOT NULL OR a.id IS NOT NULL)
       ORDER BY u.full_name ASC`,
    )
    .all(doctorId, doctorId);
  res.json({ patients: rows });
});

router.get(
  '/doctors/me/patients/:patientId/history',
  requireAuth,
  requireRole('doctor'),
  (req: AuthRequest, res) => {
    const doctorId = req.auth!.sub;
    const patientId = Number(req.params.patientId);
    if (!canDoctorAccessPatient(doctorId, patientId)) {
      logAudit(doctorId, 'DENIED_PATIENT_HISTORY', 'patient', patientId, req);
      res.status(403).json({
        error: 'Access denied. Patient consent or a confirmed clinical appointment is required.',
      });
      return;
    }

    const patient = db
      .prepare(
        `SELECT u.id, u.full_name, u.email, u.phone, pp.*
         FROM users u JOIN patient_profiles pp ON pp.user_id = u.id
         WHERE u.id = ?`,
      )
      .get(patientId);
    const reports = db
      .prepare(
        `SELECT r.*, h.name as hospital_name FROM medical_reports r
         LEFT JOIN hospitals h ON h.id = r.hospital_id
         WHERE r.patient_id = ? ORDER BY r.report_date DESC`,
      )
      .all(patientId);
    const prescriptions = db
      .prepare(
        `SELECT p.*, u.full_name as doctor_name FROM prescriptions p
         JOIN users u ON u.id = p.doctor_id
         WHERE p.patient_id = ? ORDER BY p.created_at DESC`,
      )
      .all(patientId);

    logAudit(doctorId, 'VIEW_PATIENT_HISTORY', 'patient', patientId, req);
    res.json({ patient, reports, prescriptions });
  },
);

router.get('/doctors/me/availability', requireAuth, requireRole('doctor'), (req: AuthRequest, res) => {
  const windows = db
    .prepare(
      `SELECT da.*, h.name as hospital_name
       FROM doctor_availability da
       JOIN hospitals h ON h.id = da.hospital_id
       WHERE da.doctor_id = ?
       ORDER BY da.weekday ASC, da.start_time ASC`,
    )
    .all(req.auth!.sub);
  const blocked = db
    .prepare('SELECT * FROM doctor_blocked_slots WHERE doctor_id = ? ORDER BY start_datetime ASC')
    .all(req.auth!.sub);
  res.json({ windows, blocked });
});

router.put('/doctors/me/profile', requireAuth, requireRole('doctor'), (req: AuthRequest, res) => {
  const schema = z.object({
    fullName: z.string().trim().min(2).max(120).optional(),
    qualifications: z.string().trim().min(2).optional(),
    specialization: z.string().trim().min(2).optional(),
    experience: z.coerce.number().int().min(0).max(70).optional(),
    consultationFee: z.coerce.number().min(0).max(50000).optional(),
    languagesSpoken: z.string().optional(),
    bio: z.string().max(1000).optional(),
    onlineConsultationEnabled: z.boolean().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid profile payload.' });
    return;
  }
  const d = parsed.data;
  const userId = req.auth!.sub;
  if (d.fullName) {
    db.prepare(`UPDATE users SET full_name = ?, updated_at = datetime('now') WHERE id = ?`).run(
      d.fullName,
      userId,
    );
  }
  db.prepare(
    `UPDATE doctor_profiles SET
      qualifications = COALESCE(?, qualifications),
      specialization = COALESCE(?, specialization),
      experience = COALESCE(?, experience),
      consultation_fee = COALESCE(?, consultation_fee),
      languages_spoken = COALESCE(?, languages_spoken),
      bio = COALESCE(?, bio),
      online_consultation_enabled = COALESCE(?, online_consultation_enabled)
     WHERE user_id = ?`,
  ).run(
    d.qualifications ?? null,
    d.specialization ?? null,
    d.experience ?? null,
    d.consultationFee ?? null,
    d.languagesSpoken ?? null,
    d.bio ?? null,
    d.onlineConsultationEnabled === undefined ? null : d.onlineConsultationEnabled ? 1 : 0,
    userId,
  );
  doctorCache.invalidateByPrefix('doctors:');
  res.json({ user: buildUserResponse(userId) });
});

router.put('/doctors/me/availability', requireAuth, requireRole('doctor'), (req: AuthRequest, res) => {
  const schema = z.object({
    windows: z.array(
      z.object({
        hospitalId: z.coerce.number().int().positive(),
        weekday: z.coerce.number().int().min(0).max(6),
        startTime: z.string().regex(/^\d{2}:\d{2}$/),
        endTime: z.string().regex(/^\d{2}:\d{2}$/),
        slotDuration: z.coerce.number().int().min(10).max(120).default(30),
        isActive: z.boolean().default(true),
      }),
    ),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid schedule data.' });
    return;
  }
  const doctorId = req.auth!.sub;
  db.exec('BEGIN IMMEDIATE');
  try {
    db.prepare('DELETE FROM doctor_availability WHERE doctor_id = ?').run(doctorId);
    const ins = db.prepare(
      `INSERT INTO doctor_availability (doctor_id, hospital_id, weekday, start_time, end_time, slot_duration, is_active)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    );
    for (const w of parsed.data.windows) {
      if (timeToMinutes(w.endTime) <= timeToMinutes(w.startTime)) {
        throw new Error('End time must be after start time.');
      }
      ins.run(doctorId, w.hospitalId, w.weekday, w.startTime, w.endTime, w.slotDuration, w.isActive ? 1 : 0);
    }
    db.exec('COMMIT');
    doctorCache.invalidateByPrefix('doctors:');
    res.json({ updated: true, count: parsed.data.windows.length });
  } catch (err) {
    db.exec('ROLLBACK');
    res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to save schedule.' });
  }
});

router.post('/doctors/me/blocked-slots', requireAuth, requireRole('doctor'), (req: AuthRequest, res) => {
  const schema = z.object({
    startDatetime: z.string().min(10),
    endDatetime: z.string().min(10),
    reason: z.string().trim().min(2).max(200),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Valid startDatetime, endDatetime, and reason required.' });
    return;
  }
  const result = db
    .prepare(
      `INSERT INTO doctor_blocked_slots (doctor_id, start_datetime, end_datetime, reason) VALUES (?, ?, ?, ?)`,
    )
    .run(req.auth!.sub, parsed.data.startDatetime, parsed.data.endDatetime, parsed.data.reason);
  res.status(201).json({ id: Number(result.lastInsertRowid) });
});

router.delete('/doctors/me/blocked-slots/:id', requireAuth, requireRole('doctor'), (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  db.prepare('DELETE FROM doctor_blocked_slots WHERE id = ? AND doctor_id = ?').run(id, req.auth!.sub);
  res.json({ deleted: true });
});

router.get('/doctors/:id', (req, res) => {
  const doctorId = Number(req.params.id);
  const doctor = db
    .prepare(
      `SELECT u.id, u.full_name, u.avatar_url, dp.*
       FROM users u JOIN doctor_profiles dp ON dp.user_id = u.id
       WHERE u.id = ? AND u.role = 'doctor'`,
    )
    .get(doctorId);
  if (!doctor) {
    res.status(404).json({ error: 'Doctor not found.' });
    return;
  }
  const affiliations = db
    .prepare(
      `SELECT dh.id, dh.hospital_id, dh.department_id, dh.affiliation_status,
              h.name as hospital_name, h.city, h.address, d.department_name
       FROM doctor_hospitals dh
       JOIN hospitals h ON h.id = dh.hospital_id
       JOIN departments d ON d.id = dh.department_id
       WHERE dh.doctor_id = ? AND dh.affiliation_status = 'approved'`,
    )
    .all(doctorId);
  const availability = db
    .prepare('SELECT * FROM doctor_availability WHERE doctor_id = ? AND is_active = 1 ORDER BY weekday, start_time')
    .all(doctorId);
  res.json({ doctor, affiliations, availability });
});

router.get('/doctors/:id/availability', (req, res) => {
  const doctorId = Number(req.params.id);
  const dateStr = String(req.query.date ?? '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    res.status(400).json({ error: 'Query parameter date=YYYY-MM-DD is required.' });
    return;
  }
  const rawWindows = db
    .prepare(
      `SELECT weekday, start_time, end_time, slot_duration, is_active, hospital_id
       FROM doctor_availability WHERE doctor_id = ?`,
    )
    .all(doctorId) as Array<{
    weekday: number;
    start_time: string;
    end_time: string;
    slot_duration: number;
    is_active: number;
    hospital_id: number;
  }>;

  const windows: AvailabilityWindow[] = rawWindows.map((w) => ({
    weekday: w.weekday,
    startTime: w.start_time,
    endTime: w.end_time,
    slotDuration: w.slot_duration,
    isActive: w.is_active === 1,
  }));

  const rawBlocked = db
    .prepare('SELECT start_datetime, end_datetime FROM doctor_blocked_slots WHERE doctor_id = ?')
    .all(doctorId) as Array<{ start_datetime: string; end_datetime: string }>;
  const blocked: BlockedInterval[] = rawBlocked.map((b) => ({
    startDatetime: b.start_datetime,
    endDatetime: b.end_datetime,
  }));

  const rawExisting = db
    .prepare(
      `SELECT start_time, end_time, appointment_status
       FROM appointments WHERE doctor_id = ? AND appointment_date = ?`,
    )
    .all(doctorId, dateStr) as Array<{
    start_time: string;
    end_time: string;
    appointment_status: string;
  }>;
  const existing: ExistingAppointmentSlot[] = rawExisting.map((a) => ({
    startTime: a.start_time,
    endTime: a.end_time,
    status: a.appointment_status,
  }));

  const slots = generateAvailableSlots(dateStr, windows, blocked, existing);
  res.json({ date: dateStr, doctorId, slots });
});

// =========================
// 4. HOSPITALS ROUTES
// =========================

router.get('/hospitals', (req, res) => {
  const q = String(req.query.q ?? '').trim().toLowerCase();
  const city = String(req.query.city ?? '').trim();
  const verifiedOnly = req.query.verifiedOnly === 'true';

  let sql = `
    SELECT h.*,
      (SELECT COUNT(*) FROM departments d WHERE d.hospital_id = h.id) as department_count,
      (SELECT COUNT(DISTINCT dh.doctor_id) FROM doctor_hospitals dh WHERE dh.hospital_id = h.id AND dh.affiliation_status = 'approved') as doctor_count
    FROM hospitals h WHERE 1=1
  `;
  const params: string[] = [];
  if (verifiedOnly) {
    sql += ` AND h.verification_status = 'verified'`;
  }
  if (city) {
    sql += ` AND lower(h.city) = lower(?)`;
    params.push(city);
  }
  if (q) {
    sql += ` AND (lower(h.name) LIKE ? OR lower(h.city) LIKE ? OR lower(h.services) LIKE ?)`;
    const like = `%${q}%`;
    params.push(like, like, like);
  }
  sql += ` ORDER BY CASE WHEN h.verification_status = 'verified' THEN 0 ELSE 1 END, h.name ASC`;
  const hospitals = db.prepare(sql).all(...params);
  res.json({ hospitals });
});

router.get('/hospitals/referrals/graph', (req, res) => {
  const fromId = Number(req.query.fromId || 1);
  const toId = req.query.toId ? Number(req.query.toId) : null;

  const hospitals = db.prepare('SELECT id, name, city, services FROM hospitals').all() as Array<{
    id: number;
    name: string;
    city: string;
    services: string;
  }>;
  const edges = db.prepare('SELECT * FROM hospital_referrals').all() as Array<{
    from_hospital_id: number;
    to_hospital_id: number;
    department_name: string;
    transfer_minutes: number;
  }>;

  const graph = new HospitalReferralGraph();
  for (const h of hospitals) {
    graph.addNode({
      id: h.id,
      name: h.name,
      city: h.city,
      specialties: h.services.split(',').map((s) => s.trim()),
    });
  }
  for (const e of edges) {
    graph.addEdge({
      fromHospitalId: e.from_hospital_id,
      toHospitalId: e.to_hospital_id,
      department: e.department_name,
      transferMinutes: e.transfer_minutes,
    });
  }

  const reachable = graph.bfsReachable(fromId);
  const shortestPath = toId ? graph.dijkstraShortestPath(fromId, toId) : null;
  res.json({
    disclaimer: 'Logistics and verified transfer-network connectivity only; not a clinical referral recommendation.',
    fromHospitalId: fromId,
    reachable,
    shortestPath,
  });
});

function getAdminHospitalId(userId: number): number | null {
  const row = db
    .prepare('SELECT hospital_id FROM hospital_staff WHERE user_id = ? LIMIT 1')
    .get(userId) as { hospital_id: number } | undefined;
  return row ? row.hospital_id : null;
}

router.get('/hospitals/me/analytics', requireAuth, requireRole('hospital_admin'), (req: AuthRequest, res) => {
  const hospitalId = getAdminHospitalId(req.auth!.sub);
  if (!hospitalId) {
    res.status(404).json({ error: 'Hospital affiliation not found.' });
    return;
  }
  const hospital = db.prepare('SELECT * FROM hospitals WHERE id = ?').get(hospitalId);
  const departments = db.prepare('SELECT * FROM departments WHERE hospital_id = ?').all(hospitalId);
  const totalDoctors = (
    db
      .prepare(`SELECT COUNT(DISTINCT doctor_id) as c FROM doctor_hospitals WHERE hospital_id = ? AND affiliation_status = 'approved'`)
      .get(hospitalId) as { c: number }
  ).c;
  const apptStats = db
    .prepare(
      `SELECT
        COUNT(*) as total,
        SUM(CASE WHEN appointment_status = 'completed' THEN 1 ELSE 0 END) as completed,
        SUM(CASE WHEN appointment_status = 'pending' THEN 1 ELSE 0 END) as pending,
        SUM(CASE WHEN appointment_status = 'confirmed' THEN 1 ELSE 0 END) as confirmed
       FROM appointments WHERE hospital_id = ?`,
    )
    .get(hospitalId) as { total: number; completed: number; pending: number; confirmed: number };
  const totalReports = (
    db.prepare('SELECT COUNT(*) as c FROM medical_reports WHERE hospital_id = ?').get(hospitalId) as {
      c: number;
    }
  ).c;

  res.json({
    hospital,
    departments,
    metrics: {
      totalDoctors,
      totalDepartments: departments.length,
      totalAppointments: apptStats.total || 0,
      completedAppointments: apptStats.completed || 0,
      pendingAppointments: apptStats.pending || 0,
      confirmedAppointments: apptStats.confirmed || 0,
      completionRate: apptStats.total ? Math.round(((apptStats.completed || 0) / apptStats.total) * 100) : 0,
      totalReports,
    },
  });
});

router.put('/hospitals/me', requireAuth, requireRole('hospital_admin'), (req: AuthRequest, res) => {
  const hospitalId = getAdminHospitalId(req.auth!.sub);
  if (!hospitalId) {
    res.status(404).json({ error: 'Hospital not found.' });
    return;
  }
  const schema = z.object({
    name: z.string().min(2).optional(),
    description: z.string().optional(),
    address: z.string().optional(),
    city: z.string().optional(),
    state: z.string().optional(),
    contactNumber: z.string().optional(),
    operatingHours: z.string().optional(),
    services: z.string().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid hospital update payload.' });
    return;
  }
  const d = parsed.data;
  db.prepare(
    `UPDATE hospitals SET
      name = COALESCE(?, name),
      description = COALESCE(?, description),
      address = COALESCE(?, address),
      city = COALESCE(?, city),
      state = COALESCE(?, state),
      contact_number = COALESCE(?, contact_number),
      operating_hours = COALESCE(?, operating_hours),
      services = COALESCE(?, services)
     WHERE id = ?`,
  ).run(
    d.name ?? null,
    d.description ?? null,
    d.address ?? null,
    d.city ?? null,
    d.state ?? null,
    d.contactNumber ?? null,
    d.operatingHours ?? null,
    d.services ?? null,
    hospitalId,
  );
  res.json({ hospital: db.prepare('SELECT * FROM hospitals WHERE id = ?').get(hospitalId) });
});

router.post('/hospitals/me/departments', requireAuth, requireRole('hospital_admin'), (req: AuthRequest, res) => {
  const hospitalId = getAdminHospitalId(req.auth!.sub);
  if (!hospitalId) {
    res.status(404).json({ error: 'Hospital not found.' });
    return;
  }
  const departmentName = String(req.body?.departmentName ?? '').trim();
  const description = String(req.body?.description ?? '').trim();
  if (departmentName.length < 2) {
    res.status(400).json({ error: 'Department name is required.' });
    return;
  }
  try {
    const result = db
      .prepare('INSERT INTO departments (hospital_id, department_name, description) VALUES (?, ?, ?)')
      .run(hospitalId, departmentName, description);
    res.status(201).json({ id: Number(result.lastInsertRowid), department_name: departmentName, description });
  } catch {
    res.status(409).json({ error: 'Department already exists in this hospital.' });
  }
});

router.get('/hospitals/me/doctors', requireAuth, requireRole('hospital_admin'), (req: AuthRequest, res) => {
  const hospitalId = getAdminHospitalId(req.auth!.sub);
  if (!hospitalId) {
    res.status(404).json({ error: 'Hospital not found.' });
    return;
  }
  const rows = db
    .prepare(
      `SELECT dh.id as affiliation_id, dh.affiliation_status, dh.doctor_id, dh.department_id,
              u.full_name, u.email, dp.specialization, dp.registration_number, dp.verification_status,
              dp.consultation_fee, d.department_name
       FROM doctor_hospitals dh
       JOIN users u ON u.id = dh.doctor_id
       JOIN doctor_profiles dp ON dp.user_id = dh.doctor_id
       JOIN departments d ON d.id = dh.department_id
       WHERE dh.hospital_id = ?`,
    )
    .all(hospitalId);
  res.json({ doctors: rows });
});

router.put(
  '/hospitals/me/doctors/:affiliationId',
  requireAuth,
  requireRole('hospital_admin'),
  (req: AuthRequest, res) => {
    const hospitalId = getAdminHospitalId(req.auth!.sub);
    const affiliationId = Number(req.params.affiliationId);
    const status = String(req.body?.status ?? '');
    if (!hospitalId || !['approved', 'rejected'].includes(status)) {
      res.status(400).json({ error: 'Invalid affiliation update.' });
      return;
    }
    db.prepare(
      `UPDATE doctor_hospitals SET affiliation_status = ? WHERE id = ? AND hospital_id = ?`,
    ).run(status, affiliationId, hospitalId);
    doctorCache.invalidateByPrefix('doctors:');
    res.json({ updated: true, status });
  },
);

router.get('/hospitals/me/staff', requireAuth, requireRole('hospital_admin'), (req: AuthRequest, res) => {
  const hospitalId = getAdminHospitalId(req.auth!.sub);
  if (!hospitalId) {
    res.status(404).json({ error: 'Hospital not found.' });
    return;
  }
  const staff = db
    .prepare(
      `SELECT hs.*, u.full_name, u.email, u.phone
       FROM hospital_staff hs JOIN users u ON u.id = hs.user_id
       WHERE hs.hospital_id = ?`,
    )
    .all(hospitalId);
  res.json({ staff });
});

router.get('/hospitals/me/appointments', requireAuth, requireRole('hospital_admin'), (req: AuthRequest, res) => {
  const hospitalId = getAdminHospitalId(req.auth!.sub);
  if (!hospitalId) {
    res.status(404).json({ error: 'Hospital not found.' });
    return;
  }
  const rows = db
    .prepare(
      `SELECT a.id, a.appointment_date, a.start_time, a.end_time, a.consultation_type,
              a.appointment_status, pu.full_name as patient_name, du.full_name as doctor_name,
              dp.specialization, d.department_name
       FROM appointments a
       JOIN users pu ON pu.id = a.patient_id
       JOIN users du ON du.id = a.doctor_id
       JOIN doctor_profiles dp ON dp.user_id = a.doctor_id
       LEFT JOIN departments d ON d.id = a.department_id
       WHERE a.hospital_id = ?
       ORDER BY a.appointment_date DESC, a.start_time DESC`,
    )
    .all(hospitalId);
  res.json({ appointments: rows });
});

router.get('/hospitals/me/patients/search', requireAuth, requireRole('hospital_admin'), (req: AuthRequest, res) => {
  const q = String(req.query.q ?? '').trim().toLowerCase();
  if (q.length < 2) {
    res.json({ patients: [] });
    return;
  }
  // Minimal identity verification projection ONLY (never exposes full medical history)
  const like = `%${q}%`;
  const rows = db
    .prepare(
      `SELECT u.id, u.full_name, u.email, u.phone, pp.date_of_birth
       FROM users u
       JOIN patient_profiles pp ON pp.user_id = u.id
       WHERE u.role = 'patient' AND (lower(u.full_name) LIKE ? OR lower(u.email) LIKE ? OR u.phone LIKE ?)
       LIMIT 10`,
    )
    .all(like, like, like);
  res.json({ patients: rows });
});

router.get('/hospitals/:id', (req, res) => {
  const id = Number(req.params.id);
  const hospital = db.prepare('SELECT * FROM hospitals WHERE id = ?').get(id);
  if (!hospital) {
    res.status(404).json({ error: 'Hospital not found.' });
    return;
  }
  const departments = db.prepare('SELECT * FROM departments WHERE hospital_id = ?').all(id);
  const doctors = db
    .prepare(
      `SELECT u.id, u.full_name, u.avatar_url, dp.qualifications, dp.specialization, dp.experience,
              dp.consultation_fee, dp.verification_status, dp.online_consultation_enabled, d.department_name
       FROM doctor_hospitals dh
       JOIN users u ON u.id = dh.doctor_id
       JOIN doctor_profiles dp ON dp.user_id = dh.doctor_id
       JOIN departments d ON d.id = dh.department_id
       WHERE dh.hospital_id = ? AND dh.affiliation_status = 'approved' AND dp.verification_status = 'verified'`,
    )
    .all(id);
  res.json({ hospital, departments, doctors });
});

// =========================
// 5. MEDICAL REPORTS ROUTES
// =========================

router.post(
  '/reports/upload',
  requireAuth,
  requireRole('patient', 'doctor', 'hospital_admin'),
  upload.single('file'),
  (req: AuthRequest, res) => {
    const actorId = req.auth!.sub;
    const role = req.auth!.role;

    const patientId =
      role === 'patient' ? actorId : Number(req.body?.patientId ?? 0);
    const reportTitle = String(req.body?.reportTitle ?? '').trim();
    const reportCategory = String(req.body?.reportCategory ?? '').trim();
    const laboratoryName = String(req.body?.laboratoryName ?? 'DocMoh Diagnostics Lab').trim();
    const reportDate = String(req.body?.reportDate ?? new Date().toISOString().slice(0, 10)).trim();
    const associatedDoctorId = req.body?.associatedDoctorId ? Number(req.body.associatedDoctorId) : null;
    const identityConfirmed = req.body?.identityConfirmed === 'true' || req.body?.identityConfirmed === true;

    if (!Number.isInteger(patientId) || patientId <= 0 || reportTitle.length < 2 || !reportCategory) {
      res.status(400).json({ error: 'Patient, report title, and category are required.' });
      return;
    }

    if (role !== 'patient' && !identityConfirmed) {
      res.status(400).json({ error: 'Staff/Doctor must confirm patient identity before uploading.' });
      return;
    }

    if (role === 'doctor' && !canDoctorAccessPatient(actorId, patientId)) {
      res.status(403).json({ error: 'Consent or confirmed appointment required to upload for this patient.' });
      return;
    }

    const patientUser = db
      .prepare(`SELECT id, full_name FROM users WHERE id = ? AND role = 'patient'`)
      .get(patientId) as { id: number; full_name: string } | undefined;
    if (!patientUser) {
      res.status(404).json({ error: 'Target patient account not found.' });
      return;
    }

    let hospitalId: number | null = null;
    if (role === 'hospital_admin') {
      hospitalId = getAdminHospitalId(actorId);
    } else if (role === 'doctor') {
      const aff = db
        .prepare(`SELECT hospital_id FROM doctor_hospitals WHERE doctor_id = ? AND affiliation_status = 'approved' LIMIT 1`)
        .get(actorId) as { hospital_id: number } | undefined;
      hospitalId = aff?.hospital_id ?? null;
    }

    let storageKey = '';
    let mimeType = 'text/plain';
    let fileSize = 0;

    if (req.file) {
      const sigCheck = validateUploadedFileSignature(req.file.buffer, req.file.mimetype);
      if (!sigCheck.safe) {
        res.status(400).json({ error: sigCheck.reason });
        return;
      }
      const extMap: Record<string, string> = {
        'application/pdf': '.pdf',
        'image/png': '.png',
        'image/jpeg': '.jpg',
        'image/webp': '.webp',
        'text/plain': '.txt',
      };
      const ext = extMap[req.file.mimetype] ?? '.bin';
      storageKey = `rep_${patientId}_${Date.now()}_${crypto.randomBytes(6).toString('hex')}${ext}`;
      const targetPath = resolveSafeStoragePath(STORAGE_REPORTS_DIR, storageKey);
      fs.writeFileSync(targetPath, req.file.buffer);
      mimeType = req.file.mimetype;
      fileSize = req.file.size;
    } else if (typeof req.body?.clinicalText === 'string' && req.body.clinicalText.trim().length > 0) {
      const textBuf = Buffer.from(req.body.clinicalText.trim(), 'utf8');
      storageKey = `rep_${patientId}_${Date.now()}_${crypto.randomBytes(6).toString('hex')}.txt`;
      const targetPath = resolveSafeStoragePath(STORAGE_REPORTS_DIR, storageKey);
      fs.writeFileSync(targetPath, textBuf);
      mimeType = 'text/plain';
      fileSize = textBuf.length;
    } else {
      res.status(400).json({ error: 'Please attach a PDF, image, or text medical report file.' });
      return;
    }

    let parsedParameters: Array<{
      name: string;
      value: string;
      unit?: string;
      referenceRange?: string;
      abnormalFlag?: 'normal' | 'high' | 'low' | 'critical';
    }> = [];
    if (req.body?.parametersJson) {
      try {
        const raw = JSON.parse(String(req.body.parametersJson));
        if (Array.isArray(raw)) parsedParameters = raw;
      } catch {
        // ignore invalid optional parameters JSON
      }
    }

    const verificationStatus = role === 'patient' ? 'patient_uploaded' : 'verified';

    db.exec('BEGIN IMMEDIATE');
    try {
      const repRes = db
        .prepare(
          `INSERT INTO medical_reports
           (patient_id, hospital_id, uploaded_by, associated_doctor_id, report_title, report_category,
            laboratory_name, file_storage_key, file_mime_type, file_size_bytes, report_date, verification_status)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          patientId,
          hospitalId,
          actorId,
          associatedDoctorId ?? (role === 'doctor' ? actorId : null),
          reportTitle,
          reportCategory,
          laboratoryName,
          storageKey,
          mimeType,
          fileSize,
          reportDate,
          verificationStatus,
        );
      const reportId = Number(repRes.lastInsertRowid);

      const insParam = db.prepare(
        `INSERT INTO report_parameters (report_id, parameter_name, parameter_value, unit, reference_range, abnormal_flag)
         VALUES (?, ?, ?, ?, ?, ?)`,
      );
      for (const p of parsedParameters) {
        if (!p.name || !p.value) continue;
        insParam.run(
          reportId,
          String(p.name),
          String(p.value),
          String(p.unit ?? ''),
          String(p.referenceRange ?? ''),
          ['normal', 'high', 'low', 'critical'].includes(String(p.abnormalFlag))
            ? String(p.abnormalFlag)
            : 'normal',
        );
      }

      db.exec('COMMIT');

      if (patientId !== actorId) {
        enqueueNotification(
          patientId,
          'New medical report available',
          `${laboratoryName} uploaded "${reportTitle}". Open DocMoh AI anytime to understand your results.`,
          'report_uploaded',
        );
      }
      logAudit(actorId, 'UPLOAD_REPORT', 'medical_report', reportId, req, {
        patientId,
        reportCategory,
      });

      const created = db.prepare('SELECT * FROM medical_reports WHERE id = ?').get(reportId);
      res.status(201).json({ report: created });
    } catch (err) {
      db.exec('ROLLBACK');
      console.error('Upload report error:', err);
      res.status(500).json({ error: 'Failed to save medical report.' });
    }
  },
);

router.get('/reports', requireAuth, (req: AuthRequest, res) => {
  const userId = req.auth!.sub;
  const role = req.auth!.role;
  const category = String(req.query.category ?? '').trim();
  const q = String(req.query.q ?? '').trim().toLowerCase();

  let sql = `
    SELECT r.*, pu.full_name as patient_name, h.name as hospital_name, du.full_name as doctor_name
    FROM medical_reports r
    JOIN users pu ON pu.id = r.patient_id
    LEFT JOIN hospitals h ON h.id = r.hospital_id
    LEFT JOIN users du ON du.id = r.associated_doctor_id
    WHERE 1=1
  `;
  const params: Array<string | number> = [];

  if (role === 'patient') {
    sql += ' AND r.patient_id = ?';
    params.push(userId);
  } else if (role === 'doctor') {
    sql += ` AND (r.associated_doctor_id = ? OR r.uploaded_by = ? OR EXISTS (
      SELECT 1 FROM patient_consents pc
      WHERE pc.patient_id = r.patient_id AND pc.granted_to_user_id = ? AND pc.revoked_at IS NULL
        AND (pc.expires_at IS NULL OR pc.expires_at > datetime('now'))
    ) OR EXISTS (
      SELECT 1 FROM appointments a
      WHERE a.patient_id = r.patient_id AND a.doctor_id = ? AND a.appointment_status IN ('confirmed', 'completed')
    ))`;
    params.push(userId, userId, userId, userId);
  } else if (role === 'hospital_admin') {
    const hospId = getAdminHospitalId(userId);
    sql += ' AND (r.uploaded_by = ? OR r.hospital_id = ?)';
    params.push(userId, hospId ?? -1);
  } else {
    res.json({ reports: [] });
    return;
  }

  if (category) {
    sql += ' AND r.report_category = ?';
    params.push(category);
  }
  if (q) {
    sql += ' AND (lower(r.report_title) LIKE ? OR lower(r.laboratory_name) LIKE ? OR lower(pu.full_name) LIKE ?)';
    const like = `%${q}%`;
    params.push(like, like, like);
  }
  sql += ' ORDER BY r.report_date DESC, r.id DESC';

  const reports = db.prepare(sql).all(...params);
  res.json({ reports });
});

router.get('/reports/:id', requireAuth, (req: AuthRequest, res) => {
  const reportId = Number(req.params.id);
  const report = db
    .prepare(
      `SELECT r.*, pu.full_name as patient_name, h.name as hospital_name, du.full_name as doctor_name,
              uu.full_name as uploaded_by_name
       FROM medical_reports r
       JOIN users pu ON pu.id = r.patient_id
       LEFT JOIN hospitals h ON h.id = r.hospital_id
       LEFT JOIN users du ON du.id = r.associated_doctor_id
       LEFT JOIN users uu ON uu.id = r.uploaded_by
       WHERE r.id = ?`,
    )
    .get(reportId) as
    | ({
        id: number;
        patient_id: number;
        hospital_id: number | null;
        uploaded_by: number;
        associated_doctor_id: number | null;
      } & Record<string, unknown>)
    | undefined;

  if (!report) {
    res.status(404).json({ error: 'Medical report not found.' });
    return;
  }

  if (!canUserAccessReport(req.auth!.sub, req.auth!.role, report)) {
    logAudit(req.auth!.sub, 'DENIED_REPORT_VIEW', 'medical_report', reportId, req);
    res.status(403).json({ error: 'Access denied to this medical report.' });
    return;
  }

  const parameters = db
    .prepare('SELECT * FROM report_parameters WHERE report_id = ? ORDER BY id ASC')
    .all(reportId);

  const signedToken = signReportDownloadToken(reportId, req.auth!.sub, 180);
  const signedDownloadUrl = `/api/v1/reports/${reportId}/download?token=${encodeURIComponent(signedToken)}`;

  logAudit(req.auth!.sub, 'VIEW_REPORT', 'medical_report', reportId, req);
  res.json({ report, parameters, signedDownloadUrl });
});

router.get('/reports/:id/download', (req, res) => {
  const reportId = Number(req.params.id);
  const token = String(req.query.token ?? '');
  const verified = verifyReportDownloadToken(token, reportId);
  if (!verified) {
    res.status(401).json({ error: 'Download link expired or invalid. Request a fresh link.' });
    return;
  }

  const report = db
    .prepare('SELECT id, report_title, file_storage_key, file_mime_type FROM medical_reports WHERE id = ?')
    .get(reportId) as
    | { id: number; report_title: string; file_storage_key: string; file_mime_type: string }
    | undefined;
  if (!report) {
    res.status(404).json({ error: 'Report not found.' });
    return;
  }

  const safePath = resolveSafeStoragePath(STORAGE_REPORTS_DIR, report.file_storage_key);
  if (!fs.existsSync(safePath)) {
    res.status(404).json({ error: 'Report file missing from private storage.' });
    return;
  }

  logAudit(verified.userId, 'DOWNLOAD_REPORT', 'medical_report', reportId, req);
  res.setHeader('Content-Type', report.file_mime_type);
  const disposition = req.query.inline === '1' ? 'inline' : 'attachment';
  const cleanName = report.report_title.replace(/[^a-zA-Z0-9._-]+/g, '_');
  const ext = path.extname(report.file_storage_key) || '.pdf';
  res.setHeader('Content-Disposition', `${disposition}; filename="${cleanName}${ext}"`);
  fs.createReadStream(safePath).pipe(res);
});

router.delete('/reports/:id', requireAuth, requireRole('patient'), (req: AuthRequest, res) => {
  const reportId = Number(req.params.id);
  const report = db
    .prepare('SELECT id, patient_id, verification_status, file_storage_key FROM medical_reports WHERE id = ?')
    .get(reportId) as
    | { id: number; patient_id: number; verification_status: string; file_storage_key: string }
    | undefined;
  if (!report || report.patient_id !== req.auth!.sub) {
    res.status(404).json({ error: 'Report not found.' });
    return;
  }
  if (report.verification_status === 'verified') {
    res.status(403).json({
      error: 'Hospital-verified clinical records cannot be deleted directly for medical retention integrity.',
    });
    return;
  }
  db.prepare('DELETE FROM medical_reports WHERE id = ?').run(reportId);
  try {
    const safePath = resolveSafeStoragePath(STORAGE_REPORTS_DIR, report.file_storage_key);
    if (fs.existsSync(safePath)) fs.unlinkSync(safePath);
  } catch {
    // ignore file cleanup failure
  }
  logAudit(req.auth!.sub, 'DELETE_REPORT', 'medical_report', reportId, req);
  res.json({ deleted: true });
});

// =========================
// 6. APPOINTMENTS ROUTES
// =========================

const bookAppointmentSchema = z.object({
  doctorId: z.coerce.number().int().positive(),
  hospitalId: z.coerce.number().int().positive(),
  departmentId: z.coerce.number().int().positive().optional(),
  appointmentDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  startTime: z.string().regex(/^\d{2}:\d{2}$/),
  endTime: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  consultationType: z.enum(['in_person', 'online']),
  consultationReason: z.string().trim().min(3).max(500),
  symptomsNotes: z.string().max(1000).optional(),
});

router.post('/appointments', requireAuth, requireRole('patient'), (req: AuthRequest, res) => {
  const parsed = bookAppointmentSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid appointment data.' });
    return;
  }
  const d = parsed.data;
  const patientId = req.auth!.sub;

  const doc = db
    .prepare(
      `SELECT u.id, u.full_name, dp.verification_status, dp.online_consultation_enabled
       FROM users u JOIN doctor_profiles dp ON dp.user_id = u.id
       WHERE u.id = ? AND u.role = 'doctor'`,
    )
    .get(d.doctorId) as
    | {
        id: number;
        full_name: string;
        verification_status: string;
        online_consultation_enabled: number;
      }
    | undefined;

  if (!doc || doc.verification_status !== 'verified') {
    res.status(404).json({ error: 'Selected doctor is not verified or unavailable.' });
    return;
  }
  if (d.consultationType === 'online' && doc.online_consultation_enabled !== 1) {
    res.status(400).json({ error: 'This doctor has not enabled online video consultations.' });
    return;
  }

  const startMin = timeToMinutes(d.startTime);
  const endTime =
    d.endTime ??
    `${String(Math.floor((startMin + 30) / 60)).padStart(2, '0')}:${String((startMin + 30) % 60).padStart(2, '0')}`;
  const endMin = timeToMinutes(endTime);
  if (endMin <= startMin) {
    res.status(400).json({ error: 'Appointment end time must be after start time.' });
    return;
  }

  // Transactional slot locking (prevents double-booking race conditions)
  db.exec('BEGIN IMMEDIATE');
  try {
    const existing = db
      .prepare(
        `SELECT start_time, end_time, appointment_status
         FROM appointments WHERE doctor_id = ? AND appointment_date = ?`,
      )
      .all(d.doctorId, d.appointmentDate) as Array<{
      start_time: string;
      end_time: string;
      appointment_status: string;
    }>;

    const conflicts = findConflictingAppointments(
      { startMinutes: startMin, endMinutes: endMin },
      existing.map((a) => ({
        startTime: a.start_time,
        endTime: a.end_time,
        status: a.appointment_status,
      })),
    );
    if (conflicts.length > 0) {
      db.exec('ROLLBACK');
      res.status(409).json({
        error: `This time slot (${d.startTime}–${endTime}) conflicts with an existing booking. Please pick another slot.`,
      });
      return;
    }

    const apptRes = db
      .prepare(
        `INSERT INTO appointments
         (patient_id, doctor_id, hospital_id, department_id, appointment_date, start_time, end_time,
          consultation_type, consultation_reason, symptoms_notes, appointment_status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')`,
      )
      .run(
        patientId,
        d.doctorId,
        d.hospitalId,
        d.departmentId ?? null,
        d.appointmentDate,
        d.startTime,
        endTime,
        d.consultationType,
        d.consultationReason,
        d.symptomsNotes ?? '',
      );
    const appointmentId = Number(apptRes.lastInsertRowid);

    if (d.consultationType === 'online') {
      db.prepare(
        `INSERT INTO video_consultations (appointment_id, provider, provider_room_id, consultation_status)
         VALUES (?, ?, ?, 'scheduled')`,
      ).run(appointmentId, process.env.VIDEO_PROVIDER ?? 'none', `docmoh-consult-${appointmentId}`);
    }

    db.exec('COMMIT');

    enqueueNotification(
      d.doctorId,
      'New appointment request',
      `New ${d.consultationType === 'online' ? 'online' : 'in-person'} appointment request for ${d.appointmentDate} at ${d.startTime}.`,
      'appointment_requested',
    );
    enqueueNotification(
      patientId,
      'Appointment requested',
      `Your appointment request with ${doc.full_name} for ${d.appointmentDate} at ${d.startTime} is pending confirmation.`,
      'appointment_requested',
    );
    logAudit(patientId, 'BOOK_APPOINTMENT', 'appointment', appointmentId, req);

    const created = db.prepare('SELECT * FROM appointments WHERE id = ?').get(appointmentId);
    res.status(201).json({ appointment: created });
  } catch (err) {
    db.exec('ROLLBACK');
    console.error('Book appointment error:', err);
    res.status(500).json({ error: 'Unable to book appointment.' });
  }
});

router.get('/appointments', requireAuth, (req: AuthRequest, res) => {
  const userId = req.auth!.sub;
  const role = req.auth!.role;
  let whereClause = '1=0';
  const params: number[] = [];

  if (role === 'patient') {
    whereClause = 'a.patient_id = ?';
    params.push(userId);
  } else if (role === 'doctor') {
    whereClause = 'a.doctor_id = ?';
    params.push(userId);
  } else if (role === 'hospital_admin') {
    const hId = getAdminHospitalId(userId);
    whereClause = 'a.hospital_id = ?';
    params.push(hId ?? -1);
  }

  const rows = db
    .prepare(
      `SELECT a.*, pu.full_name as patient_name, du.full_name as doctor_name,
              dp.specialization, h.name as hospital_name
       FROM appointments a
       JOIN users pu ON pu.id = a.patient_id
       JOIN users du ON du.id = a.doctor_id
       JOIN doctor_profiles dp ON dp.user_id = a.doctor_id
       JOIN hospitals h ON h.id = a.hospital_id
       WHERE ${whereClause}
       ORDER BY a.appointment_date DESC, a.start_time DESC`,
    )
    .all(...params);
  res.json({ appointments: rows });
});

router.get('/appointments/:id', requireAuth, (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  const appt = db
    .prepare(
      `SELECT a.*, pu.full_name as patient_name, du.full_name as doctor_name,
              dp.specialization, h.name as hospital_name, vc.consultation_status as video_status
       FROM appointments a
       JOIN users pu ON pu.id = a.patient_id
       JOIN users du ON du.id = a.doctor_id
       JOIN doctor_profiles dp ON dp.user_id = a.doctor_id
       JOIN hospitals h ON h.id = a.hospital_id
       LEFT JOIN video_consultations vc ON vc.appointment_id = a.id
       WHERE a.id = ?`,
    )
    .get(id) as ({ patient_id: number; doctor_id: number; hospital_id: number } & Record<string, unknown>) | undefined;

  if (!appt) {
    res.status(404).json({ error: 'Appointment not found.' });
    return;
  }
  const { sub, role } = req.auth!;
  const allowed =
    (role === 'patient' && appt.patient_id === sub) ||
    (role === 'doctor' && appt.doctor_id === sub) ||
    (role === 'hospital_admin' && getAdminHospitalId(sub) === appt.hospital_id);
  if (!allowed) {
    res.status(403).json({ error: 'Access denied.' });
    return;
  }
  res.json({ appointment: appt });
});

router.put('/appointments/:id/reschedule', requireAuth, (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  const appointmentDate = String(req.body?.appointmentDate ?? '');
  const startTime = String(req.body?.startTime ?? '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(appointmentDate) || !/^\d{2}:\d{2}$/.test(startTime)) {
    res.status(400).json({ error: 'Valid appointmentDate and startTime are required.' });
    return;
  }
  const appt = db.prepare('SELECT * FROM appointments WHERE id = ?').get(id) as
    | { id: number; patient_id: number; doctor_id: number; appointment_status: string }
    | undefined;
  if (!appt || (appt.patient_id !== req.auth!.sub && appt.doctor_id !== req.auth!.sub)) {
    res.status(404).json({ error: 'Appointment not found.' });
    return;
  }

  const startMin = timeToMinutes(startTime);
  const endMin = startMin + 30;
  const endTime = `${String(Math.floor(endMin / 60)).padStart(2, '0')}:${String(endMin % 60).padStart(2, '0')}`;

  db.exec('BEGIN IMMEDIATE');
  try {
    const existing = db
      .prepare(
        `SELECT start_time, end_time, appointment_status
         FROM appointments WHERE doctor_id = ? AND appointment_date = ? AND id != ?`,
      )
      .all(appt.doctor_id, appointmentDate, id) as Array<{
      start_time: string;
      end_time: string;
      appointment_status: string;
    }>;

    const conflicts = findConflictingAppointments(
      { startMinutes: startMin, endMinutes: endMin },
      existing.map((a) => ({
        startTime: a.start_time,
        endTime: a.end_time,
        status: a.appointment_status,
      })),
    );
    if (conflicts.length > 0) {
      db.exec('ROLLBACK');
      res.status(409).json({ error: 'Selected reschedule time overlaps an existing booking.' });
      return;
    }

    db.prepare(
      `UPDATE appointments SET appointment_date = ?, start_time = ?, end_time = ?, appointment_status = 'rescheduled' WHERE id = ?`,
    ).run(appointmentDate, startTime, endTime, id);
    db.exec('COMMIT');

    enqueueNotification(
      appt.patient_id,
      'Appointment rescheduled',
      `Appointment #${id} has been rescheduled to ${appointmentDate} at ${startTime}.`,
      'appointment_rescheduled',
    );
    enqueueNotification(
      appt.doctor_id,
      'Appointment rescheduled',
      `Appointment #${id} was moved to ${appointmentDate} at ${startTime}.`,
      'appointment_rescheduled',
    );
    res.json({ updated: true, appointmentDate, startTime, endTime });
  } catch (err) {
    db.exec('ROLLBACK');
    console.error('Reschedule error:', err);
    res.status(500).json({ error: 'Failed to reschedule appointment.' });
  }
});

router.post('/appointments/:id/cancel', requireAuth, (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  const appt = db.prepare('SELECT * FROM appointments WHERE id = ?').get(id) as
    | { id: number; patient_id: number; doctor_id: number }
    | undefined;
  if (!appt || (appt.patient_id !== req.auth!.sub && appt.doctor_id !== req.auth!.sub)) {
    res.status(404).json({ error: 'Appointment not found.' });
    return;
  }
  db.prepare(`UPDATE appointments SET appointment_status = 'cancelled' WHERE id = ?`).run(id);
  const notifyTarget = req.auth!.sub === appt.patient_id ? appt.doctor_id : appt.patient_id;
  enqueueNotification(
    notifyTarget,
    'Appointment cancelled',
    `Appointment #${id} was cancelled.`,
    'appointment_cancelled',
  );
  logAudit(req.auth!.sub, 'CANCEL_APPOINTMENT', 'appointment', id, req);
  res.json({ status: 'cancelled' });
});

router.post('/appointments/:id/confirm', requireAuth, requireRole('doctor', 'hospital_admin'), (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  const appt = db.prepare('SELECT * FROM appointments WHERE id = ?').get(id) as
    | { id: number; patient_id: number; doctor_id: number; hospital_id: number; consultation_type: string }
    | undefined;
  if (!appt) {
    res.status(404).json({ error: 'Appointment not found.' });
    return;
  }
  if (req.auth!.role === 'doctor' && appt.doctor_id !== req.auth!.sub) {
    res.status(403).json({ error: 'Access denied.' });
    return;
  }
  db.prepare(`UPDATE appointments SET appointment_status = 'confirmed' WHERE id = ?`).run(id);
  enqueueNotification(
    appt.patient_id,
    'Appointment confirmed',
    appt.consultation_type === 'online'
      ? `Your online video consultation (#${id}) is confirmed. You can join from Video Consultations when ready.`
      : `Your in-person appointment (#${id}) is confirmed.`,
    'appointment_confirmed',
  );
  logAudit(req.auth!.sub, 'CONFIRM_APPOINTMENT', 'appointment', id, req);
  res.json({ status: 'confirmed' });
});

router.post('/appointments/:id/reject', requireAuth, requireRole('doctor', 'hospital_admin'), (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  const appt = db.prepare('SELECT * FROM appointments WHERE id = ?').get(id) as
    | { id: number; patient_id: number; doctor_id: number }
    | undefined;
  if (!appt) {
    res.status(404).json({ error: 'Appointment not found.' });
    return;
  }
  if (req.auth!.role === 'doctor' && appt.doctor_id !== req.auth!.sub) {
    res.status(403).json({ error: 'Access denied.' });
    return;
  }
  db.prepare(`UPDATE appointments SET appointment_status = 'rejected' WHERE id = ?`).run(id);
  enqueueNotification(
    appt.patient_id,
    'Appointment request declined',
    `Appointment #${id} could not be accommodated. Please select another available slot.`,
    'appointment_rejected',
  );
  logAudit(req.auth!.sub, 'REJECT_APPOINTMENT', 'appointment', id, req);
  res.json({ status: 'rejected' });
});

router.post('/appointments/:id/complete', requireAuth, requireRole('doctor'), (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  const doctorNotes = String(req.body?.doctorNotes ?? '').trim();
  const appt = db.prepare('SELECT * FROM appointments WHERE id = ?').get(id) as
    | { id: number; patient_id: number; doctor_id: number }
    | undefined;
  if (!appt || appt.doctor_id !== req.auth!.sub) {
    res.status(404).json({ error: 'Appointment not found.' });
    return;
  }
  db.prepare(
    `UPDATE appointments SET appointment_status = 'completed', doctor_notes = COALESCE(NULLIF(?, ''), doctor_notes) WHERE id = ?`,
  ).run(doctorNotes, id);
  logAudit(req.auth!.sub, 'COMPLETE_APPOINTMENT', 'appointment', id, req);
  res.json({ status: 'completed' });
});

// =========================
// 7. PRESCRIPTIONS ROUTES
// =========================

const prescriptionSchema = z.object({
  appointmentId: z.coerce.number().int().positive().optional(),
  patientId: z.coerce.number().int().positive(),
  clinicalAssessment: z.string().trim().min(3).max(2000),
  instructions: z.string().max(2000).default(''),
  followUpDate: z.string().optional(),
  doctorApproved: z.literal(true),
  items: z
    .array(
      z.object({
        medicineName: z.string().trim().min(1),
        dosage: z.string().trim().min(1),
        frequency: z.string().trim().min(1),
        duration: z.string().trim().min(1),
        instructions: z.string().default(''),
      }),
    )
    .min(1),
});

router.post('/prescriptions', requireAuth, requireRole('doctor'), (req: AuthRequest, res) => {
  const parsed = prescriptionSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message ?? 'Doctor review, explicit approval, and at least one medicine item are required.',
    });
    return;
  }
  const d = parsed.data;
  const doctorId = req.auth!.sub;

  if (!canDoctorAccessPatient(doctorId, d.patientId)) {
    res.status(403).json({ error: 'Authorized clinical relationship required to prescribe for this patient.' });
    return;
  }

  const aff = db
    .prepare(`SELECT hospital_id FROM doctor_hospitals WHERE doctor_id = ? AND affiliation_status = 'approved' LIMIT 1`)
    .get(doctorId) as { hospital_id: number } | undefined;

  const signatureHash = sha256Hex(`${doctorId}:${d.patientId}:${d.clinicalAssessment}:${Date.now()}`);

  db.exec('BEGIN IMMEDIATE');
  try {
    const rxRes = db
      .prepare(
        `INSERT INTO prescriptions
         (appointment_id, patient_id, doctor_id, hospital_id, clinical_assessment, instructions, follow_up_date, doctor_approved, signature_hash, version)
         VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, 1)`,
      )
      .run(
        d.appointmentId ?? null,
        d.patientId,
        doctorId,
        aff?.hospital_id ?? null,
        d.clinicalAssessment,
        d.instructions,
        d.followUpDate || null,
        signatureHash,
      );
    const rxId = Number(rxRes.lastInsertRowid);

    const insItem = db.prepare(
      `INSERT INTO prescription_items (prescription_id, medicine_name, dosage, frequency, duration, instructions)
       VALUES (?, ?, ?, ?, ?, ?)`,
    );
    for (const item of d.items) {
      insItem.run(rxId, item.medicineName, item.dosage, item.frequency, item.duration, item.instructions);
    }

    db.exec('COMMIT');

    enqueueNotification(
      d.patientId,
      'New digital prescription uploaded',
      'Your doctor has approved and signed a new prescription. View or download it in Prescriptions.',
      'prescription_uploaded',
    );
    logAudit(doctorId, 'CREATE_PRESCRIPTION', 'prescription', rxId, req, { patientId: d.patientId });
    res.status(201).json({ id: rxId, signatureHash });
  } catch (err) {
    db.exec('ROLLBACK');
    console.error('Create prescription error:', err);
    res.status(500).json({ error: 'Failed to create prescription.' });
  }
});

router.get('/prescriptions', requireAuth, (req: AuthRequest, res) => {
  const userId = req.auth!.sub;
  const role = req.auth!.role;
  const where = role === 'patient' ? 'p.patient_id = ?' : role === 'doctor' ? 'p.doctor_id = ?' : '1=0';
  const rows = db
    .prepare(
      `SELECT p.*, pu.full_name as patient_name, du.full_name as doctor_name,
              dp.specialization, dp.registration_number, h.name as hospital_name
       FROM prescriptions p
       JOIN users pu ON pu.id = p.patient_id
       JOIN users du ON du.id = p.doctor_id
       LEFT JOIN doctor_profiles dp ON dp.user_id = p.doctor_id
       LEFT JOIN hospitals h ON h.id = p.hospital_id
       WHERE ${where}
       ORDER BY p.created_at DESC`,
    )
    .all(userId) as Array<Record<string, unknown>>;

  const getItems = db.prepare('SELECT * FROM prescription_items WHERE prescription_id = ? ORDER BY id ASC');
  const enriched = rows.map((r) => ({ ...r, items: getItems.all(Number(r.id)) }));
  res.json({ prescriptions: enriched });
});

router.get('/prescriptions/:id', requireAuth, (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  const rx = db
    .prepare(
      `SELECT p.*, pu.full_name as patient_name, du.full_name as doctor_name,
              dp.specialization, dp.registration_number, h.name as hospital_name
       FROM prescriptions p
       JOIN users pu ON pu.id = p.patient_id
       JOIN users du ON du.id = p.doctor_id
       LEFT JOIN doctor_profiles dp ON dp.user_id = p.doctor_id
       LEFT JOIN hospitals h ON h.id = p.hospital_id
       WHERE p.id = ?`,
    )
    .get(id) as ({ patient_id: number; doctor_id: number } & Record<string, unknown>) | undefined;

  if (!rx || (rx.patient_id !== req.auth!.sub && rx.doctor_id !== req.auth!.sub)) {
    res.status(404).json({ error: 'Prescription not found.' });
    return;
  }
  const items = db.prepare('SELECT * FROM prescription_items WHERE prescription_id = ?').all(id);
  res.json({ prescription: { ...rx, items } });
});

router.get('/prescriptions/:id/download', requireAuth, (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  const rx = db
    .prepare(
      `SELECT p.*, pu.full_name as patient_name, du.full_name as doctor_name,
              dp.qualifications, dp.specialization, dp.registration_number, h.name as hospital_name, h.address as hospital_address
       FROM prescriptions p
       JOIN users pu ON pu.id = p.patient_id
       JOIN users du ON du.id = p.doctor_id
       LEFT JOIN doctor_profiles dp ON dp.user_id = p.doctor_id
       LEFT JOIN hospitals h ON h.id = p.hospital_id
       WHERE p.id = ?`,
    )
    .get(id) as ({ patient_id: number; doctor_id: number } & Record<string, string>) | undefined;

  if (!rx || (Number(rx.patient_id) !== req.auth!.sub && Number(rx.doctor_id) !== req.auth!.sub)) {
    res.status(404).json({ error: 'Prescription not found.' });
    return;
  }
  const items = db.prepare('SELECT * FROM prescription_items WHERE prescription_id = ?').all(id) as Array<
    Record<string, string>
  >;

  const text = [
    'DOCMOH DIGITAL PRESCRIPTION',
    `Prescription ID: #RX-${id} (Version ${rx.version})`,
    `Date: ${rx.created_at}`,
    `Hospital: ${rx.hospital_name || 'Independent Telehealth Clinic'}`,
    `Doctor: ${rx.doctor_name} (${rx.qualifications || ''} · ${rx.specialization || ''})`,
    `Reg No: ${rx.registration_number || 'N/A'}`,
    `Patient: ${rx.patient_name}`,
    '------------------------------------------------------------',
    `Clinical Assessment: ${rx.clinical_assessment}`,
    '',
    'Medications:',
    ...items.map(
      (it, idx) =>
        `${idx + 1}. ${it.medicine_name} — ${it.dosage} | ${it.frequency} | ${it.duration}${it.instructions ? ` (${it.instructions})` : ''}`,
    ),
    '',
    `Instructions: ${rx.instructions || 'None'}`,
    `Follow-up Date: ${rx.follow_up_date || 'As advised'}`,
    `Doctor Digital Signature Hash: ${rx.signature_hash}`,
  ].join('\n');

  logAudit(req.auth!.sub, 'DOWNLOAD_PRESCRIPTION', 'prescription', id, req);
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="DocMoh_Prescription_${id}.txt"`);
  res.send(text);
});

// =========================
// 8. DOCMOH AI ROUTES
// =========================

async function handleExplainReport(req: AuthRequest, res: Response): Promise<void> {
  const reportId = Number(req.params.id ?? req.body?.reportId);
  if (!Number.isInteger(reportId) || reportId <= 0) {
    res.status(400).json({ error: 'Valid reportId is required.' });
    return;
  }

  const report = db
    .prepare('SELECT * FROM medical_reports WHERE id = ?')
    .get(reportId) as
    | {
        id: number;
        patient_id: number;
        hospital_id: number | null;
        uploaded_by: number;
        associated_doctor_id: number | null;
        report_title: string;
        report_category: string;
        laboratory_name: string;
        file_storage_key: string;
        file_mime_type: string;
        report_date: string;
      }
    | undefined;

  if (!report) {
    res.status(404).json({ error: 'Medical report not found.' });
    return;
  }
  if (!canUserAccessReport(req.auth!.sub, req.auth!.role, report)) {
    res.status(403).json({ error: 'Access denied. You may only analyze permitted reports.' });
    return;
  }

  const parameters = db
    .prepare('SELECT * FROM report_parameters WHERE report_id = ?')
    .all(reportId) as Array<{
    parameter_name: string;
    parameter_value: string;
    unit: string;
    reference_range: string;
    abnormal_flag: string;
  }>;

  try {
    const { explanation, modelName } = await generateStructuredReportExplanation({
      reportId: report.id,
      reportTitle: report.report_title,
      reportCategory: report.report_category,
      laboratoryName: report.laboratory_name,
      reportDate: report.report_date,
      fileStorageKey: report.file_storage_key,
      fileMimeType: report.file_mime_type,
      parameters,
    });

    const safetyMeta = {
      urgentWarningDetected: explanation.urgentWarningDetected,
      educationalOnly: true,
      generatedAt: new Date().toISOString(),
    };

    const sessionRes = db
      .prepare(
        `INSERT INTO ai_sessions (patient_id, report_id, model_name, structured_summary_json, safety_metadata_json)
         VALUES (?, ?, ?, ?, ?)`,
      )
      .run(
        report.patient_id,
        reportId,
        modelName,
        JSON.stringify(explanation),
        JSON.stringify(safetyMeta),
      );
    const sessionId = Number(sessionRes.lastInsertRowid);

    db.prepare(
      `INSERT INTO ai_messages (session_id, sender, message_content) VALUES (?, 'assistant', ?)`,
    ).run(sessionId, explanation.simpleExplanation);

    logAudit(req.auth!.sub, 'AI_EXPLAIN_REPORT', 'medical_report', reportId, req, {
      sessionId,
      modelName,
    });

    res.json({ sessionId, modelName, explanation, safetyMetadata: safetyMeta });
  } catch (err) {
    const statusCode = (err as Error & { statusCode?: number }).statusCode ?? 502;
    res.status(statusCode).json({
      error:
        err instanceof Error
          ? err.message
          : 'DocMoh AI service is currently unavailable. Please try again later.',
    });
  }
}

router.post('/reports/:id/explain', requireAuth, aiLimiter, handleExplainReport);
router.post('/ai/report-explanation', requireAuth, aiLimiter, handleExplainReport);

router.post('/ai/chat', requireAuth, aiLimiter, async (req: AuthRequest, res) => {
  const reportId = Number(req.body?.reportId);
  let sessionId = req.body?.sessionId ? Number(req.body.sessionId) : null;
  const message = String(req.body?.message ?? '').trim();

  if (!Number.isInteger(reportId) || message.length < 2 || message.length > 1500) {
    res.status(400).json({ error: 'Valid reportId and a message (2-1500 chars) are required.' });
    return;
  }

  const report = db
    .prepare('SELECT * FROM medical_reports WHERE id = ?')
    .get(reportId) as
    | {
        id: number;
        patient_id: number;
        hospital_id: number | null;
        uploaded_by: number;
        associated_doctor_id: number | null;
        report_title: string;
        report_category: string;
        laboratory_name: string;
        file_storage_key: string;
        file_mime_type: string;
        report_date: string;
      }
    | undefined;

  if (!report || !canUserAccessReport(req.auth!.sub, req.auth!.role, report)) {
    res.status(403).json({ error: 'Access denied to this medical report.' });
    return;
  }

  const parameters = db
    .prepare('SELECT * FROM report_parameters WHERE report_id = ?')
    .all(reportId) as Array<{
    parameter_name: string;
    parameter_value: string;
    unit: string;
    reference_range: string;
    abnormal_flag: string;
  }>;

  if (!sessionId) {
    const created = db
      .prepare(`INSERT INTO ai_sessions (patient_id, report_id, model_name) VALUES (?, ?, 'gemini-4-hydrogen')`)
      .run(report.patient_id, reportId);
    sessionId = Number(created.lastInsertRowid);
  } else {
    const sess = db
      .prepare('SELECT id, patient_id FROM ai_sessions WHERE id = ?')
      .get(sessionId) as { id: number; patient_id: number } | undefined;
    if (!sess || (req.auth!.role === 'patient' && sess.patient_id !== req.auth!.sub)) {
      res.status(403).json({ error: 'Cannot access this AI conversation session.' });
      return;
    }
  }

  const history = db
    .prepare('SELECT sender, message_content FROM ai_messages WHERE session_id = ? ORDER BY id ASC')
    .all(sessionId) as Array<{ sender: string; message_content: string }>;

  try {
    const { answer, modelName, urgentWarning } = await answerReportQuestion(
      {
        reportId: report.id,
        reportTitle: report.report_title,
        reportCategory: report.report_category,
        laboratoryName: report.laboratory_name,
        reportDate: report.report_date,
        fileStorageKey: report.file_storage_key,
        fileMimeType: report.file_mime_type,
        parameters,
      },
      history,
      message,
    );

    db.prepare(`INSERT INTO ai_messages (session_id, sender, message_content) VALUES (?, 'user', ?)`).run(
      sessionId,
      message,
    );
    db.prepare(
      `INSERT INTO ai_messages (session_id, sender, message_content) VALUES (?, 'assistant', ?)`,
    ).run(sessionId, answer);

    res.json({ sessionId, modelName, answer, urgentWarning });
  } catch (err) {
    const statusCode = (err as Error & { statusCode?: number }).statusCode ?? 502;
    res.status(statusCode).json({
      error: err instanceof Error ? err.message : 'DocMoh AI chat unavailable.',
    });
  }
});

router.get('/ai/sessions', requireAuth, requireRole('patient'), (req: AuthRequest, res) => {
  const reportId = req.query.reportId ? Number(req.query.reportId) : null;
  let sql = `
    SELECT s.*, r.report_title, r.report_category
    FROM ai_sessions s
    JOIN medical_reports r ON r.id = s.report_id
    WHERE s.patient_id = ?
  `;
  const params: number[] = [req.auth!.sub];
  if (reportId) {
    sql += ' AND s.report_id = ?';
    params.push(reportId);
  }
  sql += ' ORDER BY s.created_at DESC, s.id DESC';
  const sessions = db.prepare(sql).all(...params);
  res.json({ sessions });
});

router.get('/ai/sessions/:id', requireAuth, requireRole('patient'), (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  const session = db
    .prepare('SELECT * FROM ai_sessions WHERE id = ? AND patient_id = ?')
    .get(id, req.auth!.sub);
  if (!session) {
    res.status(404).json({ error: 'AI session not found.' });
    return;
  }
  const messages = db
    .prepare('SELECT * FROM ai_messages WHERE session_id = ? ORDER BY id ASC')
    .all(id);
  res.json({ session, messages });
});

router.delete('/ai/sessions/:id', requireAuth, requireRole('patient'), (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  const session = db
    .prepare('SELECT id FROM ai_sessions WHERE id = ? AND patient_id = ?')
    .get(id, req.auth!.sub);
  if (!session) {
    res.status(404).json({ error: 'AI session not found.' });
    return;
  }
  db.prepare('DELETE FROM ai_sessions WHERE id = ?').run(id);
  logAudit(req.auth!.sub, 'DELETE_AI_SESSION', 'ai_session', id, req);
  res.json({ deleted: true });
});

// =========================
// 9. VIDEO CONSULTATION ROUTES
// =========================

router.post('/video/create-room', requireAuth, async (req: AuthRequest, res) => {
  const appointmentId = Number(req.body?.appointmentId);
  const appt = db
    .prepare(
      `SELECT a.*, u.full_name as participant_name
       FROM appointments a JOIN users u ON u.id = ?
       WHERE a.id = ?`,
    )
    .get(req.auth!.sub, appointmentId) as
    | {
        id: number;
        patient_id: number;
        doctor_id: number;
        consultation_type: string;
        appointment_status: string;
        participant_name: string;
      }
    | undefined;

  if (!appt || (appt.patient_id !== req.auth!.sub && appt.doctor_id !== req.auth!.sub)) {
    res.status(404).json({ error: 'Appointment not found.' });
    return;
  }
  if (appt.consultation_type !== 'online') {
    res.status(400).json({ error: 'This appointment is scheduled as in-person.' });
    return;
  }

  const room = await createOrGetVideoSession(
    appointmentId,
    appt.participant_name,
    req.auth!.role === 'doctor',
  );

  db.prepare(
    `INSERT INTO video_consultations (appointment_id, provider, provider_room_id, room_url, consultation_status, start_time)
     VALUES (?, ?, ?, ?, ?, datetime('now'))
     ON CONFLICT(appointment_id) DO UPDATE SET
       provider = excluded.provider,
       room_url = excluded.room_url,
       consultation_status = excluded.consultation_status`,
  ).run(appointmentId, room.provider, room.roomId, room.roomUrl, room.status);

  res.json(room);
});

router.post('/video/join', requireAuth, async (req: AuthRequest, res) => {
  const appointmentId = Number(req.body?.appointmentId);
  const appt = db.prepare('SELECT * FROM appointments WHERE id = ?').get(appointmentId) as
    | { id: number; patient_id: number; doctor_id: number; appointment_status: string }
    | undefined;
  if (!appt || (appt.patient_id !== req.auth!.sub && appt.doctor_id !== req.auth!.sub)) {
    res.status(404).json({ error: 'Appointment not found.' });
    return;
  }
  if (!['confirmed', 'rescheduled', 'completed'].includes(appt.appointment_status)) {
    res.status(400).json({ error: 'Appointment must be confirmed by the doctor before joining video.' });
    return;
  }
  const user = db.prepare('SELECT full_name FROM users WHERE id = ?').get(req.auth!.sub) as {
    full_name: string;
  };
  const room = await createOrGetVideoSession(
    appointmentId,
    user.full_name,
    req.auth!.role === 'doctor',
  );
  logAudit(req.auth!.sub, 'JOIN_VIDEO_CONSULTATION', 'appointment', appointmentId, req, {
    configured: room.configured,
  });
  res.json(room);
});

router.post('/video/end', requireAuth, (req: AuthRequest, res) => {
  const appointmentId = Number(req.body?.appointmentId);
  const appt = db.prepare('SELECT * FROM appointments WHERE id = ?').get(appointmentId) as
    | { id: number; patient_id: number; doctor_id: number }
    | undefined;
  if (!appt || (appt.patient_id !== req.auth!.sub && appt.doctor_id !== req.auth!.sub)) {
    res.status(404).json({ error: 'Appointment not found.' });
    return;
  }
  db.prepare(
    `UPDATE video_consultations SET consultation_status = 'ended', end_time = datetime('now') WHERE appointment_id = ?`,
  ).run(appointmentId);
  res.json({ ended: true });
});

// =========================
// 10. NOTIFICATIONS ROUTES
// =========================

router.get('/notifications', requireAuth, (req: AuthRequest, res) => {
  const rows = db
    .prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC, id DESC LIMIT 60')
    .all(req.auth!.sub);
  const prefs = db
    .prepare('SELECT * FROM notification_preferences WHERE user_id = ?')
    .get(req.auth!.sub);
  res.json({ notifications: rows, preferences: prefs });
});

router.put('/notifications/read-all', requireAuth, (req: AuthRequest, res) => {
  db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ?').run(req.auth!.sub);
  res.json({ updated: true });
});

router.put('/notifications/:id/read', requireAuth, (req: AuthRequest, res) => {
  db.prepare('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?').run(
    Number(req.params.id),
    req.auth!.sub,
  );
  res.json({ updated: true });
});

router.put('/notifications/preferences', requireAuth, (req: AuthRequest, res) => {
  const inApp = req.body?.inApp ? 1 : 0;
  const emailEnabled = req.body?.emailEnabled ? 1 : 0;
  const smsEnabled = req.body?.smsEnabled ? 1 : 0;
  db.prepare(
    `INSERT INTO notification_preferences (user_id, in_app, email_enabled, sms_enabled)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(user_id) DO UPDATE SET in_app = excluded.in_app, email_enabled = excluded.email_enabled, sms_enabled = excluded.sms_enabled`,
  ).run(req.auth!.sub, inApp, emailEnabled, smsEnabled);
  res.json({ in_app: inApp, email_enabled: emailEnabled, sms_enabled: smsEnabled });
});

// =========================
// 11. SUPER ADMIN ROUTES
// =========================

router.get('/admin/analytics', requireAuth, requireRole('super_admin'), (_req, res) => {
  const totalUsers = (db.prepare('SELECT COUNT(*) as c FROM users').get() as { c: number }).c;
  const verifiedHospitals = (
    db.prepare(`SELECT COUNT(*) as c FROM hospitals WHERE verification_status = 'verified'`).get() as {
      c: number;
    }
  ).c;
  const pendingHospitals = (
    db.prepare(`SELECT COUNT(*) as c FROM hospitals WHERE verification_status = 'pending'`).get() as {
      c: number;
    }
  ).c;
  const verifiedDoctors = (
    db.prepare(`SELECT COUNT(*) as c FROM doctor_profiles WHERE verification_status = 'verified'`).get() as {
      c: number;
    }
  ).c;
  const pendingDoctors = (
    db.prepare(`SELECT COUNT(*) as c FROM doctor_profiles WHERE verification_status = 'pending'`).get() as {
      c: number;
    }
  ).c;
  const totalAppointments = (db.prepare('SELECT COUNT(*) as c FROM appointments').get() as { c: number }).c;
  const totalReports = (db.prepare('SELECT COUNT(*) as c FROM medical_reports').get() as { c: number }).c;
  const recentAuditCount = (db.prepare('SELECT COUNT(*) as c FROM audit_logs').get() as { c: number }).c;

  res.json({
    analytics: {
      totalUsers,
      verifiedHospitals,
      pendingHospitals,
      verifiedDoctors,
      pendingDoctors,
      totalAppointments,
      totalReports,
      recentAuditCount,
    },
  });
});

router.get('/admin/users', requireAuth, requireRole('super_admin'), (_req, res) => {
  const users = db
    .prepare(
      `SELECT id, full_name, email, phone, role, account_status, email_verified, phone_verified, created_at
       FROM users ORDER BY created_at DESC`,
    )
    .all();
  res.json({ users });
});

router.put('/admin/users/:id/status', requireAuth, requireRole('super_admin'), (req: AuthRequest, res) => {
  const targetId = Number(req.params.id);
  const status = String(req.body?.status ?? '');
  if (!['active', 'suspended'].includes(status)) {
    res.status(400).json({ error: 'Invalid status.' });
    return;
  }
  if (targetId === req.auth!.sub) {
    res.status(400).json({ error: 'Cannot suspend your own administrator account.' });
    return;
  }
  db.prepare(`UPDATE users SET account_status = ?, updated_at = datetime('now') WHERE id = ?`).run(
    status,
    targetId,
  );
  logAudit(req.auth!.sub, 'ADMIN_USER_STATUS', 'user', targetId, req, { status });
  res.json({ updated: true, status });
});

router.get('/admin/hospitals', requireAuth, requireRole('super_admin'), (_req, res) => {
  const hospitals = db.prepare('SELECT * FROM hospitals ORDER BY created_at DESC').all();
  res.json({ hospitals });
});

router.put('/admin/hospitals/:id/verify', requireAuth, requireRole('super_admin'), (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  const status = String(req.body?.status ?? '');
  if (!['verified', 'rejected', 'pending'].includes(status)) {
    res.status(400).json({ error: 'Invalid verification status.' });
    return;
  }
  db.prepare('UPDATE hospitals SET verification_status = ? WHERE id = ?').run(status, id);
  logAudit(req.auth!.sub, 'ADMIN_VERIFY_HOSPITAL', 'hospital', id, req, { status });
  res.json({ updated: true, status });
});

router.get('/admin/doctors', requireAuth, requireRole('super_admin'), (_req, res) => {
  const doctors = db
    .prepare(
      `SELECT dp.*, u.full_name, u.email, u.phone, u.account_status
       FROM doctor_profiles dp JOIN users u ON u.id = dp.user_id
       ORDER BY CASE WHEN dp.verification_status = 'pending' THEN 0 ELSE 1 END, u.created_at DESC`,
    )
    .all();
  res.json({ doctors });
});

router.put('/admin/doctors/:userId/verify', requireAuth, requireRole('super_admin'), (req: AuthRequest, res) => {
  const userId = Number(req.params.userId);
  const status = String(req.body?.status ?? '');
  if (!['verified', 'rejected', 'pending'].includes(status)) {
    res.status(400).json({ error: 'Invalid verification status.' });
    return;
  }
  db.prepare('UPDATE doctor_profiles SET verification_status = ? WHERE user_id = ?').run(status, userId);
  doctorCache.invalidateByPrefix('doctors:');
  enqueueNotification(
    userId,
    status === 'verified' ? 'Doctor credentials verified' : 'Doctor verification update',
    status === 'verified'
      ? 'Your medical registration has been verified. Your profile is now visible to patients.'
      : `Your verification status was updated to: ${status}.`,
    'verification_update',
  );
  logAudit(req.auth!.sub, 'ADMIN_VERIFY_DOCTOR', 'doctor', userId, req, { status });
  res.json({ updated: true, status });
});

router.get('/admin/audit-logs', requireAuth, requireRole('super_admin'), (_req, res) => {
  const logs = db
    .prepare(
      `SELECT al.*, u.full_name as actor_name, u.email as actor_email, u.role as actor_role
       FROM audit_logs al
       LEFT JOIN users u ON u.id = al.actor_user_id
       ORDER BY al.id DESC LIMIT 150`,
    )
    .all();
  res.json({ logs });
});

router.get('/admin/settings', requireAuth, requireRole('super_admin'), (_req, res) => {
  const settings = db.prepare('SELECT * FROM system_settings ORDER BY key ASC').all();
  res.json({ settings });
});

router.put('/admin/settings', requireAuth, requireRole('super_admin'), (req: AuthRequest, res) => {
  const key = String(req.body?.key ?? '').trim();
  const value = String(req.body?.value ?? '').trim();
  if (!key) {
    res.status(400).json({ error: 'Setting key is required.' });
    return;
  }
  db.prepare(
    `INSERT INTO system_settings (key, value, updated_at) VALUES (?, ?, datetime('now'))
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`,
  ).run(key, value);
  logAudit(req.auth!.sub, 'ADMIN_UPDATE_SETTING', 'system_setting', key, req, { value });
  res.json({ key, value });
});

// =========================
// 12. ENGINEERING / DSA BENCHMARK
// =========================

router.get('/engineering/dsa-benchmark', (_req, res) => {
  const size = 400;
  const dataset = Array.from({ length: size }, (_, idx) => ({
    id: size - idx,
    score: ((idx * 37) % size) + 1,
  }));
  const cmp = (a: { id: number }, b: { id: number }) => a.id - b.id;

  const bench = (fn: () => void) => {
    const start = performance.now();
    fn();
    return Number((performance.now() - start).toFixed(3));
  };

  const bubbleMs = bench(() => bubbleSort(dataset, cmp));
  const insertionMs = bench(() => insertionSort(dataset, cmp));
  const mergeMs = bench(() => mergeSort(dataset, cmp));
  const quickMs = bench(() => quickSort(dataset, cmp));
  const sorted = mergeSort(dataset, cmp);
  const linearMs = bench(() => linearSearch(sorted, (x) => x.id === size - 5));
  const binaryMs = bench(() => binarySearchById(sorted, size - 5));

  res.json({
    sampleSize: size,
    sortingMs: { bubbleMs, insertionMs, mergeMs, quickMs },
    searchingMs: { linearMs, binaryMs },
    cacheSize: doctorCache.size,
    queueStats: jobQueue.stats(),
  });
});

export default router;
