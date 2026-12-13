# PRABU

PRABU (Platform Respons, Aksi, dan Bina Upaya Tuberkulosis) is a mobile-first Next.js application for TB screening and patient support in Driyorejo. The interface is in Indonesian. The local demo includes residents, a village kader, and Puskesmas staff.

## Run locally

Use Node.js 24.12 or later and npm.

```powershell
npm ci
npm run dev -- --hostname 127.0.0.1 --port 3100
```

Open [PRABU](http://127.0.0.1:3100), select **Masuk**, and choose **Warga**, **Kader**, or **Petugas** under **Coba dengan data contoh**. Demo records are synthetic. Use synthetic values when creating additional demo records. The demo database is stored at `.data/demo.sqlite` and persists across restarts.

## Workflows

- **Warga** can open **Skrining** from the home page and answer the questionnaire before signing in. Answers stay in the current tab until the resident signs in or registers and consents to submit them for clinic review. Refreshing or closing the tab clears the unfinished guest questionnaire. A clinic-issued medication number activates the appropriate TB or preventive-treatment calendar. The resident can log today's or a previous day's dose, view follow-up appointments, and acknowledge in-app reminders.
- **Kader** can review screenings, patient and close-contact records, and follow-up items for their assigned village. The record's **Telepon** action opens the device dialer.
- **Petugas** can view one village or all configured villages, record screening results, enroll confirmed patients, link close contacts to a source case, and manage treatment plans, medication numbers, appointments, and follow-up.
- **Kenali TB** is public and includes TB education with links to the Indonesian Ministry of Health and WHO.

## Decisions in this version

- The village list contains Kesamben Wetan, Randegansari, and Driyorejo. Staff create or update clinic records. Kader access is read-only and village-scoped.
- Questionnaire answers go to staff review. There is no automated diagnosis. Staff set the treatment dates and instructions for each course. To claim a number for a staff-created record, the resident's NIK, phone, and village must match.
- Calendar dates use WIB. Once a calendar day passes without a record, active treatment shows an overdue entry for clinic follow-up. A backdated entry clears that date's outstanding flag. Changing the treatment status requires staff action.
- A clinic-confirmed positive result pauses preventive tracking for a close contact. Converting the contact to a patient keeps the old history and cancels future preventive visits. Staff can schedule follow-up on the patient record.
- Medication reminders appear in the app on an eligible day until a dose is logged. Appointment reminders appear up to seven days ahead. Delivery outside the app would need a separate notification integration.

## Hosted synthetic demo

On Vercel, set `TB_DEMO_MODE=1` and `TB_SECURE_COOKIE=1` in the deployment environment. Set `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN` as server-only variables. Use a dedicated Turso demo database. The app creates the schema and adds its built-in synthetic records on first use. Later deployments reuse saved records.

Use **Standard Protection** in Vercel so anyone can open the [public PRABU demo](https://prabu-tb.vercel.app/) while Vercel Authentication protects preview and generated deployment URLs. Use synthetic data throughout the demo.

## Private configuration

Copy `.env.example` to `.env`. Set `TB_DEMO_MODE=0` before configuring a private instance. This disables demo access and uses a separate SQLite database. Provision the initial staff and village kader accounts through the corresponding `TB_STAFF_*` and `TB_KADER_*` environment variables. Use passwords of 12 to 120 characters. Accepted kader village IDs are `kesamben-wetan`, `randegansari`, and `driyorejo`.

Use a single Node.js instance with persistent, access-controlled storage for SQLite. Set `TB_DB_PATH` to select a database file and `TB_SECURE_COOKIE=1` when serving through an HTTPS proxy. Before using real patient records, have the Puskesmas approve the questionnaire and clinical workflow and complete its privacy and deployment review.

## Verify

```powershell
npm run lint
npm run typecheck
npm run build
npx playwright install chromium
npm run test:e2e
```

The Playwright server starts on port 3101 with an isolated demo database.
