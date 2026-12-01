# DocMoh — Your Health. Your Records. Your Doctor.

DocMoh is a full-stack digital healthcare platform connecting **Patients**, **Doctors**, **Hospital Administrators**, and **Super Admins** inside a single privacy-first ecosystem.

## Key Capabilities

- **4 Dedicated Role Workspaces**: Patient health hub, Doctor clinical portal, Hospital operations center, and Super Admin governance console.
- **Consent-Gated Clinical Records**: Patients manage explicit record-sharing permissions and audit which doctors can review their history.
- **Medical Report Vault & Signed Downloads**: Supports 13 diagnostic categories, magic-byte file verification, structured clinical parameters, and short-lived HMAC-signed downloads.
- **DocMoh AI — Understand Your Health**: Server-side `@google/genai` (`gemini-4-hydrogen`) structured plain-language report breakdown, abnormal value highlights, urgent symptom warning flags, and report-scoped Q&A chat.
- **Conflict-Free Appointment Scheduling**: Transactional booking (`BEGIN IMMEDIATE`) with interval-overlap locking, rescheduling, cancellation, and weekly availability management.
- **Digital Prescriptions & Video Consultations**: Signed digital prescriptions and Daily.co WebRTC consultation integration.
- **Apple-Inspired Dark & Light Themes**: Deep midnight-navy dark primary theme with subtle ambient radial lighting plus full light mode.

## Local Development

```bash
npm install
npm run dev
```

The Express + Vite server listens on `http://localhost:3000`.

### Environment Variables (`.env`)

Copy `.env.example` and configure optional external integrations as needed:
- `GEMINI_API_KEY` — Enables DocMoh AI report explanations and Q&A (`@google/genai`). When omitted, AI endpoints explicitly return HTTP `503` without fabricating responses.
- `JWT_SECRET` — HMAC signing secret for JWT access tokens and report download URLs.
- `VIDEO_PROVIDER` & `DAILY_API_KEY` — Set `VIDEO_PROVIDER=daily` with a Daily.co API key to provision live WebRTC rooms. When unconfigured, the video room transparently displays setup instructions.
- `EMAIL_PROVIDER_API_KEY` / `SMS_PROVIDER_API_KEY` — Optional external email/SMS notification relays.

## Verification & Tests

```bash
npx --yes tsx --test server/algorithms/dsa.test.ts
npx --yes tsx --test server/tests/api.test.ts
npm run lint
npm run build
```

## Demo Accounts (Pre-Seeded Synthetic Data)

| Role | Email | Password |
| :--- | :--- | :--- |
| Patient | `patient@docmoh.demo` | `DocMohPatient#2026` |
| Doctor | `dr.kapoor@docmoh.demo` | `DocMohDoctor#2026` |
| Hospital Admin | `hospital@docmoh.demo` | `DocMohHosp#2026` |
| Super Admin | `admin@docmoh.demo` | `DocMohAdmin#2026` |
