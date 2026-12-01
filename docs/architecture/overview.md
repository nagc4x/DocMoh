# DocMoh Architecture & Database Overview

## 1. System Architecture

DocMoh runs as a unified TypeScript Express + React (Vite) full-stack application on port `3000`:

- **Frontend**: React 19, TypeScript, Tailwind CSS v4 (`@custom-variant dark`), React Router v7, `lucide-react`.
- **Backend**: Node.js 22 + Express (`server.ts`), modular REST routes (`/api/v1/*` in `server/routes/v1.ts`), server-side Gemini AI integration (`server/services/aiService.ts`), Daily.co WebRTC room adapter (`server/services/videoService.ts`), and DSA engine (`server/algorithms/dsa.ts`).
- **Database**: Persistent SQLite (`node:sqlite` `DatabaseSync`) stored at `./data/docmoh.db` with `PRAGMA foreign_keys = ON` and `WAL` journaling mode.

## 2. Relational Schema & Normalization (22+ Tables)

Core entities are strictly normalized to 3NF with foreign keys, check constraints, and covering indexes:

- **Identity & Access**: `users`, `refresh_tokens`, `audit_logs`
- **Patient Health**: `patient_profiles`, `medical_profile_history`, `patient_consents`
- **Hospitals & Specialists**: `hospitals`, `departments`, `hospital_staff`, `doctor_profiles`, `doctor_hospitals`, `doctor_availability`, `doctor_blocked_slots`, `hospital_referrals`
- **Clinical Artifacts**: `medical_reports`, `report_parameters`, `appointments`, `prescriptions`, `prescription_items`, `video_consultations`
- **AI & Messaging**: `ai_sessions`, `ai_messages`, `notifications`, `notification_preferences`, `system_settings`

### PostgreSQL Migration & Backup Readiness
All SQL schemas avoid dialect-locked extensions and use standard ANSI constraints (`CHECK`, `FOREIGN KEY`, `UNIQUE`, explicit join tables). Migrating to hosted PostgreSQL requires only swapping the `DatabaseSync` wrapper in `server/db/database.ts` for `pg` or Drizzle ORM and configuring scheduled `pg_dump` snapshots (or SQLite `.backup()` snapshots on `./data/docmoh.db`).

## 3. Security & Privacy Enforcement

- **Password Security**: `scryptSync` with per-user 16-byte random salt and `timingSafeEqual` verification.
- **Session Tokens**: Short-lived HS256 JWT access tokens held strictly in client memory + rotating opaque refresh tokens hashed with SHA-256 in `refresh_tokens`.
- **Consent-Gated Clinical Access**: Doctors cannot query arbitrary patients. Backend middleware verifies either an active `patient_consents` grant OR a `confirmed`/`completed` appointment between the doctor and patient, logging every sensitive read/write in `audit_logs`.
- **Private Report Storage**: Uploaded PDFs/images are verified by magic bytes (`%PDF`, PNG, JPEG, WebP), stored outside the public web root under `./storage/reports/`, and served exclusively via short-lived HMAC-signed download URLs.
- **Prescription Integrity**: Prescriptions require explicit clinician approval (`approved_by_doctor = 1`) and record an immutable SHA-256 content signature alongside `version`.
