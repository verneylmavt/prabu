# PRABU TB

PRABU (Platform Respons, Aksi, dan Bina Upaya Tuberkulosis) is a mobile-first Next.js application for TB screening and patient support in Driyorejo. The interface is in Indonesian. The local demo includes residents, a village kader, and Puskesmas staff.

## Run locally

Use Node.js 24.12 or later and npm.

```powershell
npm ci
npm run dev -- --hostname 127.0.0.1 --port 3100
```

Open [PRABU TB](http://127.0.0.1:3100) and select **Masuk**. Select **Kader Desa** or **Petugas PKM** to open a precreated demo account. For **Warga**, select **Coba dengan akun contoh** on the sign-in page. Use synthetic values when creating demo records. The demo database is stored at `.data/demo.sqlite` and persists across restarts.

## Workflows

- **Warga** can open **Skrining** from the home page and answer the questionnaire before signing in. Answers stay in the current tab until the resident signs in or registers and consents to submit them for clinic review. Refreshing or closing the tab clears the unfinished guest questionnaire. Returning residents see **Riwayat skrining** first unless they have answers in progress. A clinic-issued medication number activates the appropriate TB or preventive-treatment calendar. The resident can log today's or a previous day's dose, view follow-up appointments, and acknowledge in-app reminders. Open **Pengingat** on **Beranda** for routine reminders. Missing doses and schedule changes stay visible.
- **Kader** can review screenings, patient and close-contact records, and follow-up items for their assigned village. The **Telepon** icon opens the device dialer.
- **Petugas** can view one village or all configured villages, record screening results, enroll confirmed patients, link close contacts to a source case, and manage treatment plans, medication numbers, appointments, and follow-up.
- **Kader** and **Petugas** can search directly, open **Filter** to narrow the list and expand **Biodata** to see the full record.
- **Kenali TB** is public and includes TB education with links to the Indonesian Ministry of Health and WHO.

## Decisions in this version

- Warga select one of 16 villages at registration. Petugas PKM create and update clinic records. Kader Desa have read-only access to their assigned village.
- The current screening has 16 yes/no questions, one per step. After **Ya**, **Keterangan** is optional. The history retains the original questions for older screenings.
- Questionnaire answers go to staff review. There is no automated diagnosis. Staff set the treatment dates and instructions for each course. To claim a number for a staff-created record, the resident's NIK, phone, and village must match.
- Calendar dates use WIB. OAT runs for 180 days and TPT runs for 90 days from the first recorded dose. When a scheduled dose is unrecorded at 00.00 WIB the next day, the status changes to **Mengulang**. Petugas PKM verify the date before Warga can enter the dose for that date. A confirmed missed dose requires Petugas PKM to start a new course. Petugas PKM also confirm **Tuntas**.
- A clinic-confirmed positive result pauses preventive tracking for a close contact. Converting the contact to a patient keeps the old history and cancels future preventive visits. Staff can schedule follow-up on the patient record.
- Medication reminders appear in the app from 08.00 WIB until the dose is logged. Appointment reminders are due on H-3 and H-1, before the scheduled visit. Rescheduling updates the notice and the reminder dates.

## Hosted synthetic demo

On Vercel, set `TB_DEMO_MODE=1` and `TB_SECURE_COOKIE=1` in the deployment environment. Set `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN` as server-only variables. Use a dedicated Turso demo database. The app creates the schema and adds its built-in synthetic records on first use. Later deployments reuse saved records.

Use **Standard Protection** in Vercel. Anyone can open the [public PRABU TB demo](https://prabu-tb.vercel.app/). Vercel Authentication protects Preview and generated deployment URLs. Only the protected Preview supports private medication videos, password reset, and the test inbox. Use synthetic data throughout the demo.

## Private configuration

Copy `.env.example` to `.env`. Set `TB_DEMO_MODE=0` before configuring a private instance. This disables demo access and uses a separate SQLite database. Provision the initial staff and village kader accounts through the corresponding `TB_STAFF_*` and `TB_KADER_*` environment variables. Use passwords of 12 to 120 characters. Set `TB_KADER_VILLAGE` to a village ID from `lib/server/calendar.ts`.

Use a single Node.js instance with persistent, access-controlled storage for SQLite. Set `TB_DB_PATH` to select a database file and `TB_SECURE_COOKIE=1` when serving through an HTTPS proxy. Before using real patient records, have the Puskesmas approve the questionnaire and clinical workflow and complete its privacy and deployment review.

## Verify

```powershell
npm run lint
npm run typecheck
npm run build
npx playwright install chromium
npm run test:e2e
```

The Playwright server starts on port 3101 with an isolated demo database. The full suite uses Chromium with a Pixel 7 profile. To run the critical workflows on desktop Chromium, iPhone emulation in WebKit, and desktop Firefox, use the following commands.

```sh
npx playwright install chromium webkit firefox
npm run test:browsers
```
