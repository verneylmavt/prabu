import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, test } from "@playwright/test";
import type { User } from "../lib/server/contracts";
import { withDatabase } from "../lib/server/database";
import { openLocalDatabase, type Connection, type Database } from "../lib/server/database-driver";
import { migrateDatabase } from "../lib/server/migrations";
import { workspace } from "../lib/server/workspace";

const legacyAnswers = '{"cough":true,"fever":false,"sweats":false,"weight":false,"chest":false,"fatigue":true}';

function temporaryDatabase() {
  const directory = mkdtempSync(path.join(tmpdir(), "prabu-migrations-"));
  const filename = path.join(directory, "test.sqlite");
  const env = ["TB_DB_PATH", "TURSO_DATABASE_URL", "TURSO_AUTH_TOKEN", "VERCEL"] as const;
  const previous = env.map((key) => process.env[key]);
  for (const key of env) delete process.env[key];
  process.env.TB_DB_PATH = filename;
  return {
    filename,
    dispose() {
      for (const [index, key] of env.entries()) {
        const value = previous[index];
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
      rmSync(directory, { recursive: true });
    },
  };
}

async function legacyFixture(db: Connection) {
  await db.exec(`
    CREATE TABLE metadata (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    INSERT INTO metadata VALUES ('mode','demo'), ('demo_initialized','1');
    CREATE TABLE users (
      id INTEGER PRIMARY KEY, role TEXT NOT NULL, name TEXT NOT NULL, nik TEXT NOT NULL DEFAULT '',
      gender TEXT NOT NULL DEFAULT '', phone TEXT NOT NULL DEFAULT '', address TEXT NOT NULL DEFAULT '',
      village_id TEXT NOT NULL DEFAULT '', email TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL, weight REAL, height REAL
    );
    INSERT INTO users (id,role,name,nik,village_id,email,password_hash)
    VALUES (1,'resident','Warga Uji','0000000000000001','kesamben-wetan','fixture@example.test','synthetic');
    CREATE TABLE care_cases (
      id INTEGER PRIMARY KEY, user_id INTEGER REFERENCES users(id), kind TEXT NOT NULL, name TEXT NOT NULL,
      nik TEXT NOT NULL, gender TEXT NOT NULL, phone TEXT NOT NULL, address TEXT NOT NULL, village_id TEXT NOT NULL,
      email TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'pending', assessment TEXT NOT NULL DEFAULT 'pending',
      notes TEXT NOT NULL DEFAULT '', treatment_notes TEXT NOT NULL DEFAULT '', source_case_id INTEGER REFERENCES care_cases(id),
      converted_case_id INTEGER REFERENCES care_cases(id), code TEXT UNIQUE, start_date TEXT, end_date TEXT,
      activated_on TEXT, completed_on TEXT, created_at TEXT NOT NULL, archived_at TEXT
    );
    INSERT INTO care_cases (
      id,user_id,kind,name,nik,gender,phone,address,village_id,status,assessment,treatment_notes,code,start_date,end_date,activated_on,created_at
    ) VALUES (11,1,'patient','Warga Uji','0000000000000001','','','','kesamben-wetan','active','positive','Catatan asli',
      '00123456','2026-01-04','2026-06-20','2026-01-04','2026-01-01T00:00:00.000Z');
    INSERT INTO care_cases (id,user_id,kind,name,nik,gender,phone,address,village_id,source_case_id,converted_case_id,created_at)
    VALUES (12,1,'contact','Kontak Uji','0000000000000001','','','','kesamben-wetan',11,11,'2025-12-01T00:00:00.000Z');
    INSERT INTO care_cases (id,kind,name,nik,gender,phone,address,village_id,created_at)
    VALUES (13,'patient','Pasien Baru','0000000000000002','','','','randegansari','2026-02-01T00:00:00.000Z');
    CREATE TABLE screenings (
      id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), status TEXT NOT NULL DEFAULT 'unexamined',
      notes TEXT NOT NULL DEFAULT '', answers TEXT NOT NULL, submitted_at TEXT NOT NULL,
      converted_case_id INTEGER REFERENCES care_cases(id), archived_at TEXT
    );
    CREATE TABLE doses (case_id INTEGER NOT NULL REFERENCES care_cases(id), date TEXT NOT NULL, PRIMARY KEY(case_id,date));
    CREATE TABLE followups (
      id INTEGER PRIMARY KEY, case_id INTEGER NOT NULL REFERENCES care_cases(id), date TEXT NOT NULL, notes TEXT NOT NULL, recorded_at TEXT NOT NULL
    );
    CREATE TABLE appointments (
      id INTEGER PRIMARY KEY, case_id INTEGER NOT NULL REFERENCES care_cases(id), date TEXT NOT NULL, time TEXT NOT NULL,
      notes TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'scheduled'
    );
    INSERT INTO doses VALUES (11,'2026-01-05'), (11,'2026-01-07');
    INSERT INTO followups VALUES (21,11,'2026-01-06','Tindak lanjut lama','2026-01-07T00:00:00.000Z');
    INSERT INTO appointments VALUES (31,11,'2026-01-10','10:00','Kontrol lama','attended'),
      (32,13,'2026-03-01','09:00','Kontrol sebelum pengobatan','scheduled');
  `);
  await db.prepare(`
    INSERT INTO screenings (id,user_id,status,notes,answers,submitted_at,converted_case_id)
    VALUES (41,1,'positive','Hasil asli',?,'2026-01-01T01:00:00.000Z',11)
  `).run(legacyAnswers);
}

async function snapshot(db: Database) {
  const tables = ["schema_migrations", "users", "screenings", "care_cases", "treatment_courses", "doses", "course_doses", "followups", "appointments"];
  return Promise.all(tables.map((name) => db.prepare(`SELECT * FROM ${name} ORDER BY rowid`).all()));
}

test("initializes fresh demo screenings and courses with readable legacy records", async () => {
  const fixture = temporaryDatabase();
  try {
    await withDatabase(async (db) => {
      const screening = await db.prepare("SELECT questionnaire_version,details,answers FROM screenings ORDER BY id LIMIT 1").get();
      expect(screening).toMatchObject({ questionnaire_version: 1, details: "{}" });
      expect(JSON.parse(String(screening?.answers))).toEqual(JSON.parse(legacyAnswers));
      expect(await db.prepare(`
        SELECT c.status,julianday(t.end_date) - julianday(t.start_date) + 1 AS days,
          t.first_dose_on = t.start_date AS began_on_schedule,COUNT(d.date) AS doses
        FROM care_cases c JOIN treatment_courses t ON t.case_id = c.id AND t.closed_at IS NULL
        LEFT JOIN course_doses d ON d.course_id = t.id WHERE c.code = '12688888'
        GROUP BY c.id,t.id
      `).get()).toMatchObject({ status: "active", days: 180, began_on_schedule: 1, doses: 5 });
      expect(await db.prepare(`
        SELECT julianday(t.end_date) - julianday(t.start_date) + 1 AS days
        FROM care_cases c JOIN treatment_courses t ON t.case_id = c.id WHERE c.code = '1265556'
      `).get()).toEqual({ days: 90 });
      const before = await snapshot(db);
      await db.transaction(migrateDatabase);
      expect(await snapshot(db)).toEqual(before);
    });
  } finally {
    fixture.dispose();
  }
});

test("upgrades old SQLite while preserving screening, patient, contact and visit history", async () => {
  const fixture = temporaryDatabase();
  try {
    const legacy = openLocalDatabase(fixture.filename);
    try {
      await legacyFixture(legacy);
    } finally {
      legacy.close();
    }

    await withDatabase(async (db) => {
      expect(await db.prepare("SELECT date_of_birth,self_registered,village_id FROM users WHERE id = 1").get())
        .toMatchObject({ date_of_birth: null, self_registered: 0, village_id: "kesamben-wetan" });
      expect(await db.prepare("SELECT * FROM screenings WHERE id = 41").get()).toMatchObject({
        questionnaire_version: 1, details: "{}", answers: legacyAnswers, status: "positive", positive_subtype: null, notes: "Hasil asli",
        submitted_at: "2026-01-01T01:00:00.000Z", converted_case_id: 11,
      });
      expect(await db.prepare("SELECT diagnosis,date_of_birth,hiv,diabetes FROM care_cases WHERE id = 11").get()).toEqual({
        diagnosis: null, date_of_birth: null, hiv: null, diabetes: null,
      });
      const active = await db.prepare("SELECT * FROM treatment_courses WHERE case_id = 11").get();
      expect(active).toMatchObject({
        status: "active", start_date: "2026-01-04", end_date: "2026-06-20", activated_on: "2026-01-04",
        first_dose_on: "2026-01-05", treatment_notes: "Catatan asli", closed_at: null, loss_to_follow_up_at: null,
      });
      expect(await db.prepare("SELECT case_id,date,course_id FROM doses ORDER BY date").all()).toEqual([
        { case_id: 11, date: "2026-01-05", course_id: active?.id }, { case_id: 11, date: "2026-01-07", course_id: active?.id },
      ]);
      expect(await db.prepare("SELECT date FROM course_doses ORDER BY date").all())
        .toEqual([{ date: "2026-01-05" }, { date: "2026-01-07" }]);
      expect(await db.prepare("SELECT * FROM followups WHERE id = 21").get()).toMatchObject({
        case_id: 11, course_id: active?.id, date: "2026-01-06", notes: "Tindak lanjut lama", recorded_at: "2026-01-07T00:00:00.000Z",
      });
      expect(await db.prepare("SELECT * FROM appointments WHERE id = 31").get()).toMatchObject({
        case_id: 11, course_id: active?.id, date: "2026-01-10", time: "10:00", status: "attended", schedule_version: 1,
      });
      expect(await db.prepare(`
        SELECT a.date,a.status,t.start_date,t.case_id FROM appointments a JOIN treatment_courses t ON t.id = a.course_id WHERE a.id = 32
      `).get()).toMatchObject({ date: "2026-03-01", case_id: 13, start_date: null, status: "scheduled" });
      const converted = await db.prepare(`
        SELECT c.converted_at,c.converted_case_id,c.source_case_id,t.closed_at
        FROM care_cases c JOIN treatment_courses t ON t.case_id = c.id WHERE c.id = 12
      `).get();
      expect(converted).toMatchObject({ converted_case_id: 11, source_case_id: 11 });
      expect(converted?.converted_at).toBeTruthy();
      expect(converted?.closed_at).toBeTruthy();
      expect(await db.prepare("PRAGMA foreign_key_check").all()).toEqual([]);

      const before = await snapshot(db);
      await db.transaction(migrateDatabase);
      expect(await snapshot(db)).toEqual(before);
    });
  } finally {
    fixture.dispose();
  }
});

test("an old medication activation without a recorded dose migrates as pending", async () => {
  const fixture = temporaryDatabase();
  try {
    const legacy = openLocalDatabase(fixture.filename);
    try {
      await legacyFixture(legacy);
      await legacy.prepare("DELETE FROM doses WHERE case_id = 11").run();
      await legacy.prepare(`
        INSERT INTO care_cases (id,user_id,kind,name,nik,gender,phone,address,village_id,status,assessment,start_date,end_date,activated_on,created_at)
        SELECT 14,user_id,kind,name,'0000000000000003',gender,phone,address,village_id,status,assessment,start_date,end_date,activated_on,created_at
        FROM care_cases WHERE id = 11
      `).run();
      await legacy.prepare("UPDATE followups SET case_id = 14 WHERE case_id = 11").run();
    } finally {
      legacy.close();
    }
    await withDatabase(async (db) => {
      expect(await db.prepare(`
        SELECT t.status,t.first_dose_on,t.activated_on,t.start_date,t.end_date,c.status AS case_status
        FROM treatment_courses t JOIN care_cases c ON c.id = t.case_id WHERE c.id = 11
      `).get()).toMatchObject({
        status: "pending", first_dose_on: null, activated_on: "2026-01-04", case_status: "pending",
        start_date: "2026-01-04", end_date: "2026-06-20",
      });
      expect(await db.prepare("SELECT status,first_dose_on FROM treatment_courses WHERE case_id = 14").get())
        .toMatchObject({ status: "active", first_dose_on: "2026-01-04" });
      expect(await db.prepare("SELECT status FROM appointments WHERE case_id = 11").get()).toMatchObject({ status: "attended" });
      expect(await db.prepare("PRAGMA foreign_key_check").all()).toEqual([]);
    });
  } finally {
    fixture.dispose();
  }
});

test("workspace projects age and treatment status while withholding HIV and diabetes from Kader", async () => {
  const fixture = temporaryDatabase();
  try {
    const legacy = openLocalDatabase(fixture.filename);
    try {
      await legacyFixture(legacy);
    } finally {
      legacy.close();
    }

    await withDatabase(async (db) => {
      await db.exec(`
        UPDATE users SET date_of_birth = '2011-01-02' WHERE id = 1;
        UPDATE care_cases SET diagnosis = 'tb_ro', date_of_birth = '1950-01-01', hiv = 0, diabetes = 1 WHERE id = 11;
        UPDATE care_cases SET date_of_birth = '1960-01-08', diagnosis = 'clinical' WHERE id = 13;
        UPDATE treatment_courses SET loss_to_follow_up_at = '2026-01-07T01:00:00.000Z' WHERE case_id = 11;
        INSERT INTO screenings (id,user_id,status,positive_subtype,questionnaire_version,answers,details,submitted_at) VALUES
          (42,1,'positive','tb_so',2,'{"fatigue":false}','{}','2026-01-01T16:59:59.000Z'),
          (43,1,'positive','tb_ro',3,'{"fatigue":false,"hiv":true,"diabetes":false}',
            '{"hiv":"Synthetic detail"}','2026-01-01T17:00:00.000Z');
      `);
      const resident: User = { id: 1, role: "resident", name: "Warga Uji", villageId: "kesamben-wetan", dateOfBirth: "2011-01-02",
        nik: "", gender: "", phone: "", address: "", email: "fixture@example.test", weight: null, height: null };
      const now = new Date("2026-01-07T22:00:00.000Z");
      const staff = await workspace(db, { ...resident, id: 2, role: "staff", dateOfBirth: null }, now);
      const kader = await workspace(db, { ...resident, id: 3, role: "kader", dateOfBirth: null }, now);
      const warga = await workspace(db, resident, now);

      expect(staff.screenings.map(({ id, status, ageGroup }) => ({ id, status, ageGroup }))).toEqual([
        { id: 43, status: "positive_ro", ageGroup: "adult" }, { id: 42, status: "positive_so", ageGroup: "child" },
        { id: 41, status: "positive", ageGroup: "child" },
      ]);
      expect(staff.screenings.find(({ id }) => id === 41)?.questions).toHaveLength(6);
      expect(staff.screenings.find(({ id }) => id === 42)?.questions).toHaveLength(9);
      for (const view of [staff, warga]) {
        expect(view.screenings[0].questions.map(({ id }) => id)).toEqual(expect.arrayContaining(["hiv", "diabetes"]));
        expect(view.screenings[0]).toMatchObject({ answers: { hiv: true, diabetes: false }, details: { hiv: "Synthetic detail" } });
      }
      expect(kader.questions.some(({ id }) => id === "hiv" || id === "diabetes")).toBe(false);
      expect(kader.screenings[0].questions.some(({ id }) => id === "hiv" || id === "diabetes")).toBe(false);
      expect(kader.screenings[0].answers).toEqual({ fatigue: false });
      expect(kader.screenings[0].details).toEqual({});

      expect(staff.cases.find(({ id }) => id === 11)).toMatchObject({ diagnosis: "tb_ro", dateOfBirth: "1950-01-01",
        ageGroup: "senior", health: { hiv: false, diabetes: true }, status: "lost_to_follow_up", overdueDates: ["2026-01-06"], readyToComplete: false });
      expect(staff.cases.find(({ id }) => id === 13)).toMatchObject({ diagnosis: "clinical", dateOfBirth: "1960-01-08",
        ageGroup: "senior", health: { hiv: null, diabetes: null } });
      expect(staff.appointments.some(({ id }) => id === 31)).toBe(true);
      for (const view of [kader, warga]) {
        const patient = view.cases.find(({ id }) => id === 11);
        expect(patient).toMatchObject({ diagnosis: "tb_ro", ageGroup: "senior", status: "lost_to_follow_up" });
        expect(patient).not.toHaveProperty("dateOfBirth");
        expect(patient).not.toHaveProperty("health");
        expect(view.cases.some(({ id }) => id === 13)).toBe(false);
      }
    });
  } finally {
    fixture.dispose();
  }
});
