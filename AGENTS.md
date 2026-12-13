# PRABU

PRABU (Platform Respons, Aksi, dan Bina Upaya Tuberkulosis) is a mobile-first, Indonesian-language web app for TB screening and patient support in Driyorejo, Gresik. It connects residents with village health workers (kader) and Puskesmas Driyorejo staff.

## How people use the app

- **Visitors** can open the TB education guide or start a six-question symptom screening from the home page. Signing in or registering preserves their answers. Residents give consent before submitting their answers for review.
- **Residents (Warga)** can see their screening history and follow-up status. Residents with a treatment record can log daily doses in the medication calendar and check reminders and upcoming visits. Residents enrolled as close contacts can access their preventive treatment through **Kontak erat**.
- **Village health workers (Kader)** use their assigned village’s follow-up queue to identify residents who need contact or support. They can view screening and treatment records for that village. Puskesmas staff enter clinical screening results.
- **Puskesmas staff (Petugas)** review submissions, record examination results, enroll patients and close contacts, set up treatment monitoring, and schedule or reschedule follow-up visits. A submitted questionnaire prompts review. Diagnosis requires clinical examination.

## Code map

The app uses Next.js. The public home is at `/`, the education guide at `/kenali-tb`, and sign-in and guest screening at `/masuk`. The signed-in workspace at `/ruang` shows the tools available to the current role. Changes to records go through `/api/workspace`. Look in `lib/server/` for database access, role permissions, and treatment calendar logic. Local development uses a SQLite file. The hosted demo uses Turso Cloud.

## Workspace architecture

- `loadWorkspace()` handles workspace reads and mutations through `/api/workspace`.
- `workspace()` builds the role-scoped response. `recordScope()` restricts database reads.
- `performAction()` dispatches mutations and enforces role permissions.
- Successful mutations return a refreshed `Workspace`.
- Guest screening and signed-in screening share `ScreeningForm`.
- Resident and staff medication views share `DoseCalendar`.

## Hosted synthetic demo

- The [GitHub repository](https://github.com/verneylmavt/prabu) uses `main` as the production branch for the [Vercel project](https://vercel.com/verneylmavts-projects/prabu). The Vercel team is `verneylmavts-projects`. A push to `main` can trigger a production deployment.
- Vercel Functions run in Singapore (`sin1`). The Turso Cloud Free database is `prabu-demo` in Singapore (`aws-ap-southeast-1`). PRABU creates the schema and seeds its built-in synthetic records on first use. Redeploys reuse the database and preserve tester changes.
- Vercel production uses `TB_DEMO_MODE=1` and `TB_SECURE_COOKIE=1`. Keep `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN` in Vercel as server-only secrets. Use synthetic data in the hosted demo.
- Keep Vercel Deployment Protection set to **Standard Protection**. Anyone can open the [public PRABU demo](https://prabu-tb.vercel.app/). Vercel Authentication protects preview and generated deployment URLs. Keep any revocable share links out of Git and public documentation.
- After deployment changes, verify that the public URL opens PRABU while signed out of Vercel and that a generated deployment URL still requires Vercel sign-in. Submit a synthetic screening as Warga and open it as Petugas from a separate session. Check that Kader sees only their assigned village, and confirm that the screening and a recorded dose survive a redeploy.

## Git workflow

- You may commit changes to this repository and push them to GitHub without asking for routine approval.
- Stage only files needed for the task. Before committing, review the staged file list with `git diff --cached --name-status` and the contents with `git diff --cached`.
- Never commit or push sensitive information, including patient records, identifying screenshots, credentials, tokens, private keys, or secrets in configuration files.
- Keep unnecessary files out of commits, including `node_modules/`, local databases, Next.js build output, test reports, and logs. Use synthetic data for committed fixtures and placeholders in `.env.example`.
- Before pushing, verify the GitHub remote and target branch. Check all outgoing commits for sensitive information, including files deleted in later commits.
