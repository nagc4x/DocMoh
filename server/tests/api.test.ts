import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tempDbPath = path.join(os.tmpdir(), `docmoh-test-${Date.now()}-${Math.random().toString(36).slice(2, 6)}.db`);
process.env.DOCMOH_DB_PATH = tempDbPath;

const { default: v1Router } = await import('../routes/v1.ts');

let server: http.Server;
let baseUrl = '';

test.before(async () => {
  const app = express();
  app.use(express.json());
  app.use('/api/v1', v1Router);
  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address() as { port: number };
      baseUrl = `http://127.0.0.1:${addr.port}/api/v1`;
      resolve();
    });
  });
});

test.after(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  for (const suffix of ['', '-wal', '-shm']) {
    try {
      fs.unlinkSync(`${tempDbPath}${suffix}`);
    } catch {
      // ignore missing cleanup files
    }
  }
});

async function api(path: string, opts: RequestInit = {}) {
  const res = await fetch(`${baseUrl}${path}`, opts);
  const text = await res.text();
  let json: Record<string, unknown> = {};
  try {
    json = JSON.parse(text) as Record<string, unknown>;
  } catch {
    json = { raw: text };
  }
  return { status: res.status, json, headers: res.headers };
}

test('full clinical workflow: register/login, RBAC, consent, report upload, appointment conflict, prescription', async () => {
  // 1. Register new synthetic patient
  const uniqueEmail = `testpatient_${Date.now()}@docmoh.demo`;
  const reg = await api('/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fullName: 'Test Patient',
      email: uniqueEmail,
      phone: '+91-9000012345',
      password: 'SecurePass#2026',
      role: 'patient',
      privacyConsent: true,
      termsConsent: true,
      dateOfBirth: '1995-06-15',
      gender: 'Female',
      emergencyContact: 'Parent +91-9000012346',
      bloodGroup: 'B+',
    }),
  });
  assert.equal(reg.status, 201);
  const patientToken = String(reg.json.accessToken);
  const patientUser = reg.json.user as { id: number };
  assert.ok(patientToken);

  // 2. RBAC: Patient cannot access super admin analytics
  const forbiddenAdmin = await api('/admin/analytics', {
    headers: { Authorization: `Bearer ${patientToken}` },
  });
  assert.equal(forbiddenAdmin.status, 403);

  // 3. Doctor (Dr. Chen id=4) cannot access new patient's history before consent/appointment
  const docLogin = await api('/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'dr.chen@docmoh.demo', password: 'DocMohDoctor#2026' }),
  });
  assert.equal(docLogin.status, 200);
  const docToken = String(docLogin.json.accessToken);
  const docUser = docLogin.json.user as { id: number };

  const deniedHistory = await api(`/doctors/me/patients/${patientUser.id}/history`, {
    headers: { Authorization: `Bearer ${docToken}` },
  });
  assert.equal(deniedHistory.status, 403);

  // 4. Hospital Admin uploads report for new patient -> Patient gets notification + signed download
  const hospLogin = await api('/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'hospital@docmoh.demo', password: 'DocMohHosp#2026' }),
  });
  assert.equal(hospLogin.status, 200);
  const hospToken = String(hospLogin.json.accessToken);

  const uploadRes = await api('/reports/upload', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${hospToken}`,
    },
    body: JSON.stringify({
      patientId: patientUser.id,
      reportTitle: 'Fasting Blood Glucose Test',
      reportCategory: 'Blood Sugar',
      laboratoryName: 'Aurora Clinical Diagnostics',
      reportDate: '2026-11-30',
      identityConfirmed: true,
      clinicalText: 'Fasting Glucose: 94 mg/dL (Ref: 70 - 99 mg/dL) [NORMAL]',
      parametersJson: JSON.stringify([
        { name: 'Fasting Glucose', value: '94', unit: 'mg/dL', referenceRange: '70 - 99', abnormalFlag: 'normal' },
      ]),
    }),
  });
  assert.equal(uploadRes.status, 201);
  const uploadedReport = uploadRes.json.report as { id: number };

  // Patient checks notifications
  const notifs = await api('/notifications', {
    headers: { Authorization: `Bearer ${patientToken}` },
  });
  assert.equal(notifs.status, 200);
  const notifList = notifs.json.notifications as Array<{ title: string }>;
  assert.ok(notifList.some((n) => n.title.includes('New medical report')));

  // Patient fetches report & signed download link
  const reportDetail = await api(`/reports/${uploadedReport.id}`, {
    headers: { Authorization: `Bearer ${patientToken}` },
  });
  assert.equal(reportDetail.status, 200);
  const signedUrl = String(reportDetail.json.signedDownloadUrl);
  const dlRes = await fetch(`http://127.0.0.1:${(server.address() as { port: number }).port}${signedUrl}`);
  assert.equal(dlRes.status, 200);

  // 5. Appointment booking + double-booking conflict check
  const apptDate = '2026-12-14';
  const book1 = await api('/appointments', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${patientToken}`,
    },
    body: JSON.stringify({
      doctorId: docUser.id,
      hospitalId: 1,
      appointmentDate: apptDate,
      startTime: '10:00',
      endTime: '10:30',
      consultationType: 'online',
      consultationReason: 'Headache & preventive review',
    }),
  });
  assert.equal(book1.status, 201);
  const appt = book1.json.appointment as { id: number };

  // Overlapping attempt 10:15-10:45 must fail with 409
  const bookConflict = await api('/appointments', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${patientToken}`,
    },
    body: JSON.stringify({
      doctorId: docUser.id,
      hospitalId: 1,
      appointmentDate: apptDate,
      startTime: '10:15',
      endTime: '10:45',
      consultationType: 'in_person',
      consultationReason: 'Conflicting booking attempt',
    }),
  });
  assert.equal(bookConflict.status, 409);

  // 6. Doctor confirms appointment -> can now view authorized patient history -> creates prescription
  const confirm = await api(`/appointments/${appt.id}/confirm`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${docToken}` },
  });
  assert.equal(confirm.status, 200);

  const authorizedHistory = await api(`/doctors/me/patients/${patientUser.id}/history`, {
    headers: { Authorization: `Bearer ${docToken}` },
  });
  assert.equal(authorizedHistory.status, 200);

  const rxRes = await api('/prescriptions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${docToken}`,
    },
    body: JSON.stringify({
      appointmentId: appt.id,
      patientId: patientUser.id,
      clinicalAssessment: 'Tension-type headache with normal fasting glucose.',
      instructions: 'Adequate hydration and sleep hygiene.',
      doctorApproved: true,
      items: [
        {
          medicineName: 'Paracetamol',
          dosage: '500 mg',
          frequency: 'SOS (max 2/day)',
          duration: '5 days',
          instructions: 'After food if needed',
        },
      ],
    }),
  });
  assert.equal(rxRes.status, 201);

  // Patient sees prescription
  const myRx = await api('/prescriptions', {
    headers: { Authorization: `Bearer ${patientToken}` },
  });
  assert.equal(myRx.status, 200);
  const rxList = myRx.json.prescriptions as Array<{ clinical_assessment: string }>;
  assert.equal(rxList.length, 1);

  // 7. Super Admin analytics check
  const adminLogin = await api('/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'admin@docmoh.demo', password: 'DocMohAdmin#2026' }),
  });
  assert.equal(adminLogin.status, 200);
  const adminAnalytics = await api('/admin/analytics', {
    headers: { Authorization: `Bearer ${String(adminLogin.json.accessToken)}` },
  });
  assert.equal(adminAnalytics.status, 200);
});

test('persists login history, complete patient details, and complete doctor details in SQLite', async () => {
  const uniqueSuffix = Date.now();
  const patientEmail = `persist_patient_${uniqueSuffix}@docmoh.demo`;

  // Register patient with extended health details
  const regPatient = await api('/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fullName: 'Riya Verma',
      email: patientEmail,
      phone: '+91-9811100001',
      password: 'PatientPass#2026',
      role: 'patient',
      privacyConsent: true,
      termsConsent: true,
      dateOfBirth: '1992-08-21',
      gender: 'Female',
      emergencyContact: 'Karan Verma +91-9811100002',
      bloodGroup: 'A+',
      address: '42 Indiranagar, Bengaluru',
      allergies: 'Sulfa drugs',
      existingConditions: 'Mild asthma',
      currentMedications: 'Budesonide inhaler SOS',
      previousSurgeries: 'Appendectomy (2018)',
    }),
  });
  assert.equal(regPatient.status, 201);
  const pUser = regPatient.json.user as {
    last_login_at: string;
    profile: { address: string; current_medications: string; previous_surgeries: string; blood_group: string };
  };
  assert.ok(pUser.last_login_at);
  assert.equal(pUser.profile.address, '42 Indiranagar, Bengaluru');
  assert.equal(pUser.profile.current_medications, 'Budesonide inhaler SOS');
  assert.equal(pUser.profile.previous_surgeries, 'Appendectomy (2018)');
  assert.equal(pUser.profile.blood_group, 'A+');

  // Failed login attempt followed by successful login
  const badLogin = await api('/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: patientEmail, password: 'WrongPassword#1' }),
  });
  assert.equal(badLogin.status, 401);

  const goodLogin = await api('/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: patientEmail, password: 'PatientPass#2026' }),
  });
  assert.equal(goodLogin.status, 200);
  const pToken = String(goodLogin.json.accessToken);

  const loginHistRes = await api('/auth/login-history', {
    headers: { Authorization: `Bearer ${pToken}` },
  });
  assert.equal(loginHistRes.status, 200);
  const entries = loginHistRes.json.loginHistory as Array<{ status: string }>;
  assert.ok(entries.some((e) => e.status === 'failed'));
  assert.ok(entries.filter((e) => e.status === 'success').length >= 2);

  // Register doctor with full credentials and update profile
  const doctorEmail = `persist_doc_${uniqueSuffix}@docmoh.demo`;
  const regDoc = await api('/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fullName: 'Dr. Meera Iyer',
      email: doctorEmail,
      phone: '+91-9822200001',
      password: 'DoctorPass#2026',
      role: 'doctor',
      privacyConsent: true,
      termsConsent: true,
      registrationNumber: `MCI-${uniqueSuffix}`,
      qualifications: 'MBBS, MD (Internal Medicine)',
      specialization: 'Internal Medicine',
      experience: 9,
      consultationFee: 950,
      languagesSpoken: 'English, Tamil, Hindi',
      bio: 'Preventive cardiometabolic and primary care specialist.',
    }),
  });
  assert.equal(regDoc.status, 201);
  const docToken = String(regDoc.json.accessToken);
  const dUser = regDoc.json.user as {
    profile: { languages_spoken: string; bio: string; consultation_fee: number };
  };
  assert.equal(dUser.profile.languages_spoken, 'English, Tamil, Hindi');
  assert.equal(dUser.profile.consultation_fee, 950);

  const updateDoc = await api('/doctors/me/profile', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${docToken}` },
    body: JSON.stringify({
      qualifications: 'MBBS, MD, FACP',
      experience: 10,
      consultationFee: 1100,
    }),
  });
  assert.equal(updateDoc.status, 200);
  const updatedDocUser = updateDoc.json.user as {
    profile: { qualifications: string; experience: number; consultation_fee: number };
  };
  assert.equal(updatedDocUser.profile.qualifications, 'MBBS, MD, FACP');
  assert.equal(updatedDocUser.profile.experience, 10);
  assert.equal(updatedDocUser.profile.consultation_fee, 1100);
});

