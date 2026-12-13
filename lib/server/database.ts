import { mkdirSync } from "node:fs";
import path from "node:path";
import { legacyQuestions, localDay, offsetDays, villages } from "./calendar";
import type { Role } from "./contracts";
import { passwordHash } from "./credentials";
import { openLocalDatabase, openRemoteDatabase, type Connection, type Database } from "./database-driver";
import { migrateDatabase } from "./migrations";

export const demoEnabled = process.env.TB_DEMO_MODE !== "0";
const databaseMode = demoEnabled ? "demo" : "pilot";
const initialized = new Set<string>();
let localQueue: Promise<unknown> = Promise.resolve();
let remoteConnection: Promise<Connection> | undefined;

export function withDatabase<T>(operation: (db: Connection) => Promise<T>): Promise<T> {
  const url = process.env.TURSO_DATABASE_URL;
  const token = process.env.TURSO_AUTH_TOKEN;
  if (url || token || process.env.VERCEL === "1") {
    if (!url || !token || !demoEnabled) {
      throw new Error("The hosted demo requires TURSO_DATABASE_URL, TURSO_AUTH_TOKEN and TB_DEMO_MODE=1.");
    }
    remoteConnection ??= connectRemote(url, token).catch((error) => {
      remoteConnection = undefined;
      throw error;
    });
    return remoteConnection.then(operation);
  }

  const override = process.env.TB_DB_PATH;
  // The database is runtime storage and must stay out of build tracing.
  const filename = override
    ? path.resolve(/* turbopackIgnore: true */ override)
    : path.join(process.cwd(), ".data", `${databaseMode}.sqlite`);
  // Keep local requests from contending for a synchronous SQLite write lock.
  const result = localQueue.then(async () => {
    mkdirSync(path.dirname(filename), { recursive: true });
    const db = openLocalDatabase(filename);
    try {
      if (!initialized.has(filename)) {
        await db.transaction(initialize);
        initialized.add(filename);
      }
      return await operation(db);
    } finally {
      db.close();
    }
  });
  localQueue = result.catch(() => undefined);
  return result;
}

async function connectRemote(url: string, token: string) {
  const db = openRemoteDatabase(url, token);
  try {
    await db.transaction(initialize);
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}

async function initialize(db: Database) {
  await db.exec(`
    CREATE TABLE IF NOT EXISTS metadata (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY,
      role TEXT NOT NULL CHECK(role IN ('resident', 'kader', 'staff')),
      name TEXT NOT NULL,
      nik TEXT NOT NULL DEFAULT '',
      gender TEXT NOT NULL DEFAULT '',
      phone TEXT NOT NULL DEFAULT '',
      address TEXT NOT NULL DEFAULT '',
      village_id TEXT NOT NULL DEFAULT '',
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      weight REAL,
      height REAL
    );
    CREATE UNIQUE INDEX IF NOT EXISTS residents_nik ON users(nik) WHERE role = 'resident';
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id),
      expires_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS sessions_expiry ON sessions(expires_at);
    CREATE TABLE IF NOT EXISTS login_attempts (
      email TEXT PRIMARY KEY,
      failures INTEGER NOT NULL,
      expires_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS care_cases (
      id INTEGER PRIMARY KEY,
      user_id INTEGER REFERENCES users(id),
      kind TEXT NOT NULL CHECK(kind IN ('patient','contact')),
      name TEXT NOT NULL,
      nik TEXT NOT NULL,
      gender TEXT NOT NULL,
      phone TEXT NOT NULL,
      address TEXT NOT NULL,
      village_id TEXT NOT NULL,
      email TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','active','completed','restart')),
      assessment TEXT NOT NULL DEFAULT 'pending' CHECK(assessment IN ('pending','negative','positive')),
      notes TEXT NOT NULL DEFAULT '',
      treatment_notes TEXT NOT NULL DEFAULT '',
      source_case_id INTEGER REFERENCES care_cases(id),
      converted_case_id INTEGER REFERENCES care_cases(id),
      code TEXT UNIQUE,
      start_date TEXT,
      end_date TEXT,
      activated_on TEXT,
      completed_on TEXT,
      created_at TEXT NOT NULL,
      archived_at TEXT
    );
    CREATE INDEX IF NOT EXISTS care_cases_user ON care_cases(user_id);
    CREATE INDEX IF NOT EXISTS care_cases_village ON care_cases(village_id);
    CREATE TABLE IF NOT EXISTS screenings (
      id INTEGER PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id),
      status TEXT NOT NULL DEFAULT 'unexamined' CHECK(status IN ('unexamined','pending','negative','positive')),
      notes TEXT NOT NULL DEFAULT '',
      answers TEXT NOT NULL,
      submitted_at TEXT NOT NULL,
      converted_case_id INTEGER REFERENCES care_cases(id),
      archived_at TEXT
    );
    CREATE INDEX IF NOT EXISTS screenings_user ON screenings(user_id);
    CREATE TABLE IF NOT EXISTS doses (
      case_id INTEGER NOT NULL REFERENCES care_cases(id),
      date TEXT NOT NULL,
      PRIMARY KEY(case_id, date)
    );
    CREATE TABLE IF NOT EXISTS followups (
      id INTEGER PRIMARY KEY,
      case_id INTEGER NOT NULL REFERENCES care_cases(id),
      date TEXT NOT NULL,
      notes TEXT NOT NULL,
      recorded_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS appointments (
      id INTEGER PRIMARY KEY,
      case_id INTEGER NOT NULL REFERENCES care_cases(id),
      date TEXT NOT NULL,
      time TEXT NOT NULL,
      notes TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'scheduled' CHECK(status IN ('scheduled','attended','missed','cancelled'))
    );
    CREATE TABLE IF NOT EXISTS read_reminders (
      user_id INTEGER NOT NULL REFERENCES users(id),
      reminder_id TEXT NOT NULL,
      PRIMARY KEY(user_id, reminder_id)
    );
  `);

  const configuredMode = await db.prepare("SELECT value FROM metadata WHERE key = 'mode'").get();
  if (configuredMode && configuredMode.value !== databaseMode) {
    throw new Error("The database is already initialized with a different demo setting.");
  }
  await db.prepare("INSERT OR IGNORE INTO metadata (key, value) VALUES ('mode', ?)").run(databaseMode);
  if (demoEnabled) await initializeDemo(db);
  else await initializePilot(db);
  await migrateDatabase(db);
}

export const demoEmail: Record<Role, string> = {
  resident: "warga@example.test",
  kader: "kader@example.test",
  staff: "petugas@example.test",
};

async function initializeDemo(db: Database) {
  if (await db.prepare("SELECT 1 FROM metadata WHERE key = 'demo_initialized'").get()) return;

  const hash = passwordHash("Demo-TB-2026!");
  const createUser = db.prepare(`
    INSERT INTO users (role, name, nik, gender, phone, address, village_id, email, password_hash, weight, height)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const createResident = async (name: string, number: number, gender: string, address: string, villageId: string, email: string) => Number(
    (await createUser.run("resident", name, String(1000000000000000 + number), gender, `08000000${String(number).padStart(4, "0")}`,
      address, villageId, email, hash, null, null)).lastInsertRowid,
  );
  const villageId = "kesamben-wetan";
  const resident = await createResident("Dewi Anggraini", 1, "Perempuan", "Dusun Wetan", villageId, demoEmail.resident);
  const tri = await createResident("Tri Mulyani", 2, "Perempuan", "Dusun Kesamben", villageId, "tri@example.test");
  const adit = await createResident("Aditya Pratama", 3, "Laki-laki", "Dusun Gempol", villageId, "aditya@example.test");
  const rina = await createResident("Rina Lestari", 4, "Perempuan", "Dusun Krajan", "randegansari", "rina@example.test");
  const budi = await createResident("Budi Santoso", 5, "Laki-laki", "Dusun Wetan", villageId, "budi@example.test");

  await createUser.run("kader", "Nisa Kurnia", "", "", "", "", villageId, demoEmail.kader, hash, null, null);
  await createUser.run("staff", "Ratri Handayani", "", "", "", "", "", demoEmail.staff, hash, null, null);

  const now = new Date().toISOString();
  const today = localDay();
  const createScreening = db.prepare("INSERT INTO screenings (user_id,status,answers,submitted_at) VALUES (?,?,?,?)");
  const sample = (positiveAnswers: string[]) => JSON.stringify(Object.fromEntries(legacyQuestions.map(({ id }) => [id, positiveAnswers.includes(id)])));
  await createScreening.run(tri, "unexamined", sample(["cough", "fatigue"]), now);
  await createScreening.run(adit, "pending", sample(["fever", "sweats"]), now);
  await createScreening.run(rina, "positive", sample(["cough", "weight"]), now);

  const createCase = db.prepare(`
    INSERT INTO care_cases (user_id,kind,name,nik,gender,phone,address,village_id,email,status,assessment,code,start_date,end_date,activated_on,source_case_id,created_at)
    SELECT id,?,name,nik,gender,phone,address,village_id,email,?,?,?,?,?,?,?,? FROM users WHERE id = ?
  `);
  const start = offsetDays(today, -6);
  const patient = Number((await createCase.run("patient", "active", "positive", "12688888", start, offsetDays(start, 179), start, null, now, resident)).lastInsertRowid);
  const source = Number((await createCase.run("patient", "pending", "positive", null, null, null, null, null, now, adit)).lastInsertRowid);
  const contact = Number((await createCase.run("contact", "pending", "negative", "1265555", today, offsetDays(today, 89), null, source, now, resident)).lastInsertRowid);
  const budiCase = Number((await createCase.run("contact", "active", "negative", "1265556", start, offsetDays(start, 89), start, patient, now, budi)).lastInsertRowid);
  const createDose = db.prepare("INSERT INTO doses (case_id,date) VALUES (?,?)");
  for (const days of [-6, -5, -4, -2, -1]) await createDose.run(patient, offsetDays(today, days));
  for (const days of [-6, -5, -4, -3, -2, -1]) await createDose.run(budiCase, offsetDays(today, days));
  await db.prepare("INSERT INTO appointments (case_id,date,time,notes) VALUES (?,?,?,?)")
    .run(patient, offsetDays(today, 2), "09:00", "Kontrol di Puskesmas Driyorejo.");
  await db.prepare("INSERT INTO appointments (case_id,date,time,notes) VALUES (?,?,?,?)")
    .run(contact, offsetDays(today, 7), "10:00", "Tindak lanjut pencegahan TB.");
  await db.prepare("INSERT INTO metadata (key,value) VALUES ('demo_initialized','1')").run();
}

async function initializePilot(db: Database) {
  for (const role of ["staff", "kader"] as const) {
    const prefix = role === "staff" ? "TB_STAFF" : "TB_KADER";
    const email = process.env[`${prefix}_EMAIL`]?.trim().toLowerCase();
    const password = process.env[`${prefix}_PASSWORD`];
    if (!email && !password) continue;
    const name = process.env[`${prefix}_NAME`]?.trim() || (role === "staff" ? "Petugas Puskesmas" : "Kader Puskesmas");
    const villageId = role === "kader" ? process.env.TB_KADER_VILLAGE ?? "kesamben-wetan" : "";
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !password || password.length < 12 || password.length > 120 || (role === "kader" && !villages.some((village) => village.id === villageId))) {
      throw new Error(`Invalid pilot bootstrap configuration for ${prefix}.`);
    }
    const account = await db.prepare("SELECT role FROM users WHERE email = ?").get(email);
    if (account?.role === role) continue;
    if (account) throw new Error(`Email for ${prefix} is already registered for a different role.`);
    await db.prepare("INSERT INTO users (role,name,village_id,email,password_hash) VALUES (?,?,?,?,?)")
      .run(role, name, villageId, email, passwordHash(password));
  }
}
