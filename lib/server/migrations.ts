import type { Database } from "./database-driver";

const migrations = [
  {
    version: 1,
    sql: `
      ALTER TABLE users ADD COLUMN date_of_birth TEXT;
      ALTER TABLE users ADD COLUMN self_registered INTEGER NOT NULL DEFAULT 0 CHECK(self_registered IN (0,1));
      ALTER TABLE screenings ADD COLUMN questionnaire_version INTEGER NOT NULL DEFAULT 1;
      ALTER TABLE screenings ADD COLUMN details TEXT NOT NULL DEFAULT '{}';
      CREATE TABLE password_resets (
        user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        token_hash TEXT NOT NULL UNIQUE,
        nonce TEXT NOT NULL,
        expires_at INTEGER NOT NULL
      );
      CREATE INDEX password_resets_expiry ON password_resets(expires_at);
      CREATE TABLE recovery_rate_limits (
        key TEXT PRIMARY KEY,
        attempts INTEGER NOT NULL,
        expires_at INTEGER NOT NULL
      );
      CREATE INDEX recovery_rate_limits_expiry ON recovery_rate_limits(expires_at);
    `,
  },
  {
    version: 2,
    sql: `
      ALTER TABLE care_cases ADD COLUMN converted_at TEXT;
      CREATE TABLE treatment_courses (
        id INTEGER PRIMARY KEY,
        case_id INTEGER NOT NULL REFERENCES care_cases(id) ON DELETE CASCADE,
        start_date TEXT,
        end_date TEXT,
        activated_on TEXT,
        first_dose_on TEXT,
        completed_on TEXT,
        closed_at TEXT,
        status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','active','completed','restart')),
        treatment_notes TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        UNIQUE(case_id,id)
      );
      CREATE UNIQUE INDEX treatment_courses_current ON treatment_courses(case_id) WHERE closed_at IS NULL;
      CREATE TABLE course_doses (
        course_id INTEGER NOT NULL REFERENCES treatment_courses(id) ON DELETE CASCADE,
        date TEXT NOT NULL,
        PRIMARY KEY(course_id,date)
      );
      CREATE TABLE dose_verifications (
        course_id INTEGER NOT NULL REFERENCES treatment_courses(id) ON DELETE CASCADE,
        date TEXT NOT NULL,
        outcome TEXT NOT NULL CHECK(outcome IN ('verified_taken','confirmed_missed')),
        notes TEXT NOT NULL DEFAULT '',
        verified_at TEXT NOT NULL,
        verified_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        PRIMARY KEY(course_id,date)
      );
      ALTER TABLE doses ADD COLUMN course_id INTEGER REFERENCES treatment_courses(id) ON DELETE SET NULL;
      ALTER TABLE followups ADD COLUMN course_id INTEGER REFERENCES treatment_courses(id) ON DELETE SET NULL;
      ALTER TABLE appointments ADD COLUMN course_id INTEGER REFERENCES treatment_courses(id) ON DELETE SET NULL;
      ALTER TABLE appointments ADD COLUMN schedule_version INTEGER NOT NULL DEFAULT 1;
      ALTER TABLE appointments ADD COLUMN schedule_changed_at TEXT;
      CREATE INDEX followups_case ON followups(case_id);
      CREATE INDEX followups_course ON followups(course_id);
      CREATE INDEX appointments_case ON appointments(case_id);
      CREATE INDEX appointments_course ON appointments(course_id);
      CREATE INDEX doses_course ON doses(course_id);

      -- Legacy records only stored a link to the converted patient. Record the observation time for that link.
      UPDATE care_cases SET converted_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE converted_case_id IS NOT NULL;
      INSERT INTO treatment_courses
        (case_id,start_date,end_date,activated_on,first_dose_on,completed_on,closed_at,status,treatment_notes,created_at)
      SELECT c.id,c.start_date,c.end_date,c.activated_on,
        COALESCE(
          (SELECT MIN(date) FROM doses WHERE case_id = c.id),
          CASE WHEN c.status IN ('active','restart','completed') AND (c.activated_on IS NOT NULL OR c.completed_on IS NOT NULL)
            THEN c.start_date END
        ),
        c.completed_on,COALESCE(c.archived_at,c.converted_at),c.status,c.treatment_notes,c.created_at
      FROM care_cases c ORDER BY c.id;

      UPDATE doses SET course_id = (SELECT t.id FROM treatment_courses t WHERE t.case_id = doses.case_id);
      UPDATE followups SET course_id = (SELECT t.id FROM treatment_courses t WHERE t.case_id = followups.case_id);
      UPDATE appointments SET course_id = (SELECT t.id FROM treatment_courses t WHERE t.case_id = appointments.case_id);
      INSERT INTO course_doses (course_id,date) SELECT course_id,date FROM doses;
    `,
  },
  {
    version: 3,
    sql: `
      CREATE TABLE side_effect_reports (
        id INTEGER PRIMARY KEY,
        case_id INTEGER NOT NULL REFERENCES care_cases(id) ON DELETE CASCADE,
        course_id INTEGER,
        onset_date TEXT NOT NULL,
        symptoms TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','reviewed','resolved')),
        notes TEXT NOT NULL DEFAULT '',
        submitted_at TEXT NOT NULL,
        reviewed_at TEXT,
        reviewed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        FOREIGN KEY(case_id,course_id) REFERENCES treatment_courses(case_id,id) ON DELETE CASCADE
      );
      CREATE INDEX side_effect_reports_case_course ON side_effect_reports(case_id,course_id);
      CREATE TABLE medication_videos (
        id TEXT PRIMARY KEY NOT NULL,
        case_id INTEGER NOT NULL,
        course_id INTEGER NOT NULL,
        date TEXT NOT NULL,
        object_key TEXT NOT NULL UNIQUE,
        content_type TEXT NOT NULL,
        byte_size INTEGER NOT NULL CHECK(byte_size > 0),
        created_at TEXT NOT NULL,
        uploaded_at TEXT,
        UNIQUE(course_id,date),
        FOREIGN KEY(case_id,course_id) REFERENCES treatment_courses(case_id,id) ON DELETE CASCADE
      );
      CREATE INDEX medication_videos_case_course ON medication_videos(case_id,course_id);
      CREATE TABLE pending_video_deletions (
        object_key TEXT PRIMARY KEY NOT NULL,
        queued_at TEXT NOT NULL,
        byte_size INTEGER NOT NULL DEFAULT 0 CHECK(byte_size >= 0),
        not_before TEXT
      );
    `,
  },
  {
    version: 4,
    sql: `
      ALTER TABLE treatment_courses ADD COLUMN planned_start_date TEXT;
      ALTER TABLE treatment_courses ADD COLUMN planned_end_date TEXT;
      UPDATE treatment_courses SET planned_start_date = start_date, planned_end_date = end_date;

      -- The original app marked a course active at code activation, even when no dose had been recorded.
      UPDATE treatment_courses AS t SET status = 'pending', first_dose_on = NULL
      WHERE t.closed_at IS NULL AND t.status = 'active' AND t.completed_on IS NULL
        AND t.activated_on IS NOT NULL AND t.first_dose_on = t.start_date
        AND EXISTS (SELECT 1 FROM care_cases c WHERE c.id = t.case_id AND c.archived_at IS NULL)
        AND NOT EXISTS (SELECT 1 FROM course_doses d WHERE d.course_id = t.id)
        AND NOT EXISTS (SELECT 1 FROM doses d WHERE d.case_id = t.case_id AND (d.course_id = t.id OR d.course_id IS NULL))
        AND NOT EXISTS (SELECT 1 FROM dose_verifications v WHERE v.course_id = t.id)
        AND NOT EXISTS (SELECT 1 FROM followups f WHERE f.case_id = t.case_id AND (f.course_id = t.id OR f.course_id IS NULL))
        AND NOT EXISTS (SELECT 1 FROM medication_videos v WHERE v.course_id = t.id)
        AND NOT EXISTS (SELECT 1 FROM side_effect_reports r WHERE r.case_id = t.case_id AND (r.course_id = t.id OR r.course_id IS NULL));

      UPDATE care_cases AS c SET status = 'pending'
      WHERE c.archived_at IS NULL AND c.status = 'active' AND c.completed_on IS NULL AND EXISTS (
        SELECT 1 FROM treatment_courses t WHERE t.case_id = c.id AND t.closed_at IS NULL
          AND t.status = 'pending' AND t.activated_on IS NOT NULL AND t.first_dose_on IS NULL
      );
    `,
  },
  {
    version: 5,
    sql: `
      ALTER TABLE screenings ADD COLUMN positive_subtype TEXT CHECK(positive_subtype IN ('tb_so','tb_ro'));
      ALTER TABLE care_cases ADD COLUMN diagnosis TEXT CHECK(diagnosis IN ('clinical','tb_so','tb_ro'));
      ALTER TABLE care_cases ADD COLUMN date_of_birth TEXT;
      ALTER TABLE care_cases ADD COLUMN hiv INTEGER CHECK(hiv IN (0,1));
      ALTER TABLE care_cases ADD COLUMN diabetes INTEGER CHECK(diabetes IN (0,1));
      ALTER TABLE treatment_courses ADD COLUMN loss_to_follow_up_at TEXT;
    `,
  },
];

// Initialization runs all pending migrations and their version markers in one write transaction.
export async function migrateDatabase(db: Database) {
  await db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      applied_at TEXT NOT NULL
    );
  `);
  const applied = new Set((await db.prepare("SELECT version FROM schema_migrations").all()).map(({ version }) => Number(version)));
  for (const { version, sql } of migrations) {
    if (applied.has(version)) continue;
    await db.exec(sql);
    await db.prepare("INSERT INTO schema_migrations (version,applied_at) VALUES (?,?)").run(version, new Date().toISOString());
  }
}
