import type { Connection, Database } from "./database-driver";
import { updatedAppointmentNotes } from "../appointment-notes";
import { localDay, looksLikeDay, offsetDays, questions, villages } from "./calendar";
import type { Person, User } from "./contracts";
import { passwordHash, SESSION_DURATION, sessionHash, sessionToken, verifyPassword } from "./credentials";
import { demoEmail, demoEnabled } from "./database";
import { personFields, workspace } from "./workspace";

type Payload = Record<string, unknown>;

const roles = ["resident", "kader", "staff"] as const;
const screeningStatuses = ["unexamined", "pending", "negative", "positive"] as const;
const treatmentStatuses = ["pending", "active", "completed", "restart"] as const;
const assessments = ["pending", "negative", "positive"] as const;
const appointmentStatuses = ["scheduled", "attended", "missed", "cancelled"] as const;
const genders: Record<string, string> = {
  "laki-laki": "Laki-laki", "laki laki": "Laki-laki", male: "Laki-laki", l: "Laki-laki",
  perempuan: "Perempuan", female: "Perempuan", p: "Perempuan", "tidak disebutkan": "Tidak disebutkan",
};
const authenticatingActions = ["login", "register", "demo", "logout"] as const;

export class ActionError extends Error {
  constructor(message: string, public readonly status = 400) {
    super(message);
  }
}

function object(value: unknown): Payload {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new ActionError("Format data tidak valid.");
  }
  return value as Payload;
}

function inputText(value: unknown, label: string, maximum = 300): string {
  if (typeof value !== "string" || !value.trim() || value.trim().length > maximum) {
    throw new ActionError(`${label} wajib diisi dan maksimal ${maximum} karakter.`);
  }
  return value.trim();
}

function note(value: unknown): string | null {
  if (value === undefined) return null;
  if (typeof value !== "string" || value.trim().length > 2000) {
    throw new ActionError("Catatan maksimal 2.000 karakter.");
  }
  return value.trim();
}

function id(value: unknown): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 1) {
    throw new ActionError("Nomor rekam tidak valid.");
  }
  return value;
}

function choice<const T extends string>(value: unknown, choices: readonly T[], label: string): T {
  const match = choices.find((option) => option === value);
  if (!match) throw new ActionError(`${label} tidak valid.`);
  return match;
}

function day(value: unknown, label: string): string {
  if (typeof value !== "string" || !looksLikeDay(value)) throw new ActionError(`${label} tidak valid.`);
  return value;
}

function clock(value: unknown): string {
  if (typeof value !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) {
    throw new ActionError("Jam kontrol tidak valid.");
  }
  return value;
}

function medicationCode(value: unknown): string {
  if (typeof value !== "string" || !/^\d{4,20}$/.test(value.trim())) {
    throw new ActionError("Nomor obat harus berisi 4 sampai 20 angka.");
  }
  return value.trim();
}

function emailAddress(value: unknown): string {
  const email = inputText(value, "Email", 254).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new ActionError("Masukkan alamat email yang valid.");
  return email;
}

function passwordText(value: unknown, minimum: number): string {
  if (typeof value !== "string" || value.length < minimum || value.length > 120) {
    throw new ActionError(`Kata sandi harus berisi ${minimum} sampai 120 karakter.`);
  }
  return value;
}

function measurement(value: unknown, label: string, minimum: number, maximum: number): number | null {
  if (value === "" || value === undefined || value === null) return null;
  const amount = typeof value === "string" ? Number(value.replace(",", ".")) : value;
  if (typeof amount !== "number" || !Number.isFinite(amount) || amount < minimum || amount > maximum) {
    throw new ActionError(`${label} harus antara ${minimum} dan ${maximum}.`);
  }
  return amount;
}

function personDetails(data: Payload): Omit<Person, "email"> {
  const name = inputText(data.name, "Nama lengkap", 100);
  const nik = inputText(data.nik, "NIK", 16);
  if (!/^\d{16}$/.test(nik)) throw new ActionError("NIK harus berisi 16 angka.");
  const genderValue = inputText(data.gender, "Jenis kelamin", 30).toLowerCase();
  const gender = Object.hasOwn(genders, genderValue) ? genders[genderValue] : undefined;
  if (!gender) throw new ActionError("Jenis kelamin tidak valid.");
  const enteredPhone = inputText(data.phone, "Nomor telepon", 30).replace(/[\s().-]/g, "");
  if (!/^\+?\d{8,16}$/.test(enteredPhone)) throw new ActionError("Nomor telepon harus berisi 8 sampai 16 angka.");
  const phone = enteredPhone.replace(/^(?:\+62|62)(?=8)/, "0");
  const address = inputText(data.address, "Alamat", 250);
  const villageId = inputText(data.villageId, "Desa", 40);
  if (!villages.some((village) => village.id === villageId)) throw new ActionError("Pilih desa yang tersedia.");
  return { name, nik, gender, phone, address, villageId };
}

async function startSession(db: Database, userId: number, previousToken?: string): Promise<string> {
  const token = sessionToken();
  if (previousToken) await db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(sessionHash(previousToken));
  await db.prepare("DELETE FROM sessions WHERE expires_at <= ?").run(Date.now());
  await db.prepare("INSERT INTO sessions (token_hash,user_id,expires_at) VALUES (?,?,?)")
    .run(sessionHash(token), userId, Date.now() + SESSION_DURATION * 1000);
  return token;
}

async function publicUser(db: Database, userId: number): Promise<User> {
  return await db.prepare(`SELECT u.id,u.role,u.weight,u.height,${personFields("u")} FROM users u WHERE id = ?`)
    .get(userId) as unknown as User;
}

type IdentityResult = { user: User | null; token?: string | null };

async function authenticate(db: Connection, action: typeof authenticatingActions[number], data: Payload, previousToken?: string): Promise<IdentityResult> {
  if (action === "logout") {
    if (previousToken) await db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(sessionHash(previousToken));
    return { user: null, token: null };
  }

  if (action === "demo") {
    if (!demoEnabled) throw new ActionError("Akun demo tidak tersedia.", 403);
    const role = choice(data.role, roles, "Peran");
    const account = await db.prepare("SELECT id FROM users WHERE email = ? AND role = ?").get(demoEmail[role], role);
    if (!account) throw new ActionError("Akun demo tidak ditemukan.", 404);
    const userId = Number(account.id);
    return db.transaction(async (db) => ({ user: await publicUser(db, userId), token: await startSession(db, userId, previousToken) }));
  }

  const email = emailAddress(data.email);
  if (action === "register") {
    const password = passwordText(data.password, 8);
    const person = personDetails(data);
    const weight = measurement(data.weight, "Berat badan", 1, 450);
    const height = measurement(data.height, "Tinggi badan", 30, 260);

    return db.transaction(async (db) => {
      if (await db.prepare("SELECT 1 FROM users WHERE email = ? OR (role = 'resident' AND nik = ?)").get(email, person.nik)) {
        throw new ActionError("Email atau NIK sudah terdaftar.", 409);
      }
      const newUser = await db.prepare(`
        INSERT INTO users (role,name,nik,gender,phone,address,village_id,email,password_hash,weight,height)
        VALUES ('resident',?,?,?,?,?,?,?,?,?,?)
      `).run(person.name, person.nik, person.gender, person.phone, person.address, person.villageId, email, passwordHash(password), weight, height);
      const userId = Number(newUser.lastInsertRowid);

      return { user: await publicUser(db, userId), token: await startSession(db, userId, previousToken) };
    });
  }

  if (typeof data.password !== "string" || !data.password.length || data.password.length > 120) {
    throw new ActionError("Email atau kata sandi salah.", 401);
  }

  const now = Date.now();
  await db.prepare("DELETE FROM login_attempts WHERE expires_at <= ?").run(now);
  const attempts = await db.prepare("SELECT failures FROM login_attempts WHERE email = ?").get(email);
  if (attempts && Number(attempts.failures) >= 10) {
    throw new ActionError("Terlalu banyak percobaan masuk. Coba lagi dalam 15 menit.", 429);
  }

  const account = await db.prepare("SELECT id,password_hash AS passwordHash FROM users WHERE email = ?").get(email);
  const dummyHash = "ad1c1c053fe42a1e3901a82260ae5346:" + "00".repeat(64);
  const passwordMatches = verifyPassword(data.password, account ? String(account.passwordHash) : dummyHash);
  if (!account || !passwordMatches) {
    await db.prepare(`
      INSERT INTO login_attempts (email,failures,expires_at) VALUES (?,1,?)
      ON CONFLICT(email) DO UPDATE SET failures = failures + 1
    `).run(email, now + 15 * 60 * 1000);
    throw new ActionError("Email atau kata sandi salah.", 401);
  }

  const userId = Number(account.id);
  return db.transaction(async (db) => {
    await db.prepare("DELETE FROM login_attempts WHERE email = ?").run(email);
    return { user: await publicUser(db, userId), token: await startSession(db, userId, previousToken) };
  });
}

type RecordCase = Person & {
  id: number;
  userId: number | null;
  kind: "patient" | "contact";
  status: string;
  assessment: string;
  code: string | null;
  startDate: string | null;
  endDate: string | null;
  activatedOn: string | null;
  convertedCaseId: number | null;
};

async function careRecord(db: Database, caseId: number): Promise<RecordCase> {
  const record = await db.prepare(`
    SELECT c.id,c.user_id AS userId,c.kind,c.status,c.assessment,c.code,c.start_date AS startDate,c.end_date AS endDate,
      c.activated_on AS activatedOn,c.converted_case_id AS convertedCaseId,${personFields("c")}
    FROM care_cases c WHERE c.id = ? AND c.archived_at IS NULL
  `).get(caseId) as unknown as RecordCase | undefined;
  if (!record) throw new ActionError("Rekam perawatan tidak ditemukan.", 404);
  return record;
}

function canManageTreatment(record: RecordCase) {
  if (record.convertedCaseId) throw new ActionError("Kontak ini sudah terdaftar sebagai pasien.", 409);
}

function canTrackMedication(record: RecordCase) {
  canManageTreatment(record);
  if (record.kind === "contact" && record.assessment === "positive") {
    throw new ActionError("Hubungi Puskesmas untuk tindak lanjut hasil pemeriksaan positif.", 409);
  }
}

async function residentAction(db: Database, action: string, data: Payload, user: User) {
  switch (action) {
    case "submit-screening": {
      if (data.consent !== true) throw new ActionError("Berikan persetujuan sebelum mengirim skrining.");
      const answers = object(data.answers);
      if (Object.keys(answers).length !== questions.length || questions.some(({ id }) => typeof answers[id] !== "boolean")) {
        throw new ActionError("Jawab semua pertanyaan sebelum mengirim skrining.");
      }
      await db.prepare("INSERT INTO screenings (user_id,answers,submitted_at) VALUES (?,?,?)")
        .run(user.id, JSON.stringify(answers), new Date().toISOString());
      return;
    }
    case "activate-treatment": {
      const code = medicationCode(data.code);
      const row = await db.prepare(`
        SELECT id FROM care_cases WHERE code = ? AND archived_at IS NULL
          AND (user_id = ? OR (user_id IS NULL AND nik = ? AND phone = ? AND village_id = ?))
      `).get(code, user.id, user.nik, user.phone, user.villageId);
      if (!row) throw new ActionError("Nomor obat tidak cocok dengan rekam Anda.", 404);
      const record = await careRecord(db, Number(row.id));
      if ((data.caseId !== undefined && id(data.caseId) !== record.id) || (data.kind !== undefined && data.kind !== record.kind)) {
        throw new ActionError("Nomor obat tidak cocok dengan jenis perawatan yang dipilih.", 404);
      }
      canTrackMedication(record);
      if (record.status === "completed") throw new ActionError("Perawatan ini sudah selesai.", 409);
      if (record.activatedOn) return;
      const today = localDay();
      if (!record.startDate || !record.endDate || today < record.startDate || today > record.endDate) {
        throw new ActionError("Kalender belum tersedia untuk tanggal ini. Hubungi Puskesmas.", 409);
      }
      await db.prepare("UPDATE care_cases SET user_id = ?, email = ?, activated_on = ?, status = 'active' WHERE id = ?")
        .run(user.id, user.email, today, record.id);
      return;
    }
    case "log-dose": {
      const caseId = id(data.caseId);
      const date = day(data.date, "Tanggal");
      if (typeof data.taken !== "boolean") throw new ActionError("Status minum obat tidak valid.");
      const record = await careRecord(db, caseId);
      if (record.userId !== user.id) throw new ActionError("Rekam perawatan tidak ditemukan.", 404);
      canTrackMedication(record);
      if (!record.activatedOn || !record.startDate || !record.endDate || !["active", "restart"].includes(record.status)) {
        throw new ActionError("Kalender obat belum aktif atau perawatan sudah selesai.", 409);
      }
      if (date < record.startDate || date > record.endDate || date > localDay()) {
        throw new ActionError("Tanggal di luar hari perawatan yang bisa dicatat.");
      }
      if (data.taken) await db.prepare("INSERT OR IGNORE INTO doses (case_id,date) VALUES (?,?)").run(caseId, date);
      else await db.prepare("DELETE FROM doses WHERE case_id = ? AND date = ?").run(caseId, date);
      return;
    }
    case "read-reminder": {
      const reminderId = inputText(data.reminderId, "Nomor pengingat", 100);
      if (!(await workspace(db, user)).reminders.some((reminder) => reminder.id === reminderId)) {
        throw new ActionError("Pengingat tidak ditemukan.", 404);
      }
      await db.prepare("INSERT OR IGNORE INTO read_reminders (user_id,reminder_id) VALUES (?,?)").run(user.id, reminderId);
      return;
    }
    default:
      throw new ActionError("Tindakan ini hanya tersedia untuk petugas.", 403);
  }
}

async function existingPatient(db: Database, person: Pick<Person, "nik" | "villageId">) {
  return await db.prepare(`
    SELECT id,user_id AS userId,phone FROM care_cases
    WHERE kind = 'patient' AND nik = ? AND village_id = ? AND archived_at IS NULL AND status <> 'completed'
    ORDER BY id DESC LIMIT 1
  `).get(person.nik, person.villageId);
}

async function patientFor(db: Database, person: Person, userId: number | null) {
  const current = await existingPatient(db, person);
  if (current) {
    if (userId && current.userId === null && person.phone === current.phone) {
      await db.prepare("UPDATE care_cases SET user_id = ?, email = ? WHERE id = ?").run(userId, person.email, Number(current.id));
    }
    return Number(current.id);
  }
  const result = await db.prepare(`
    INSERT INTO care_cases (user_id,kind,name,nik,gender,phone,address,village_id,email,assessment,created_at)
    VALUES (?,'patient',?,?,?,?,?,?,?,'positive',?)
  `).run(userId, person.name, person.nik, person.gender, person.phone, person.address, person.villageId, person.email, new Date().toISOString());
  return Number(result.lastInsertRowid);
}

type ScreeningRecord = Person & { userId: number; status: string; convertedCaseId: number | null };

async function screeningRecord(db: Database, screeningId: number) {
  const record = await db.prepare(`
    SELECT s.user_id AS userId,s.status,s.converted_case_id AS convertedCaseId,${personFields("u")}
    FROM screenings s JOIN users u ON s.user_id = u.id WHERE s.id = ? AND s.archived_at IS NULL
  `).get(screeningId) as unknown as ScreeningRecord | undefined;
  if (!record) throw new ActionError("Skrining tidak ditemukan.", 404);
  return record;
}

async function staffAction(db: Database, action: string, data: Payload) {
  switch (action) {
    case "update-screening": {
      const screeningId = id(data.screeningId);
      const record = await screeningRecord(db, screeningId);
      const status = choice(data.status, screeningStatuses, "Status skrining");
      if (record.convertedCaseId && status !== "positive") {
        throw new ActionError("Skrining ini sudah terhubung ke rekam pasien.", 409);
      }
      await db.prepare("UPDATE screenings SET status = ?, notes = COALESCE(?, notes) WHERE id = ?").run(status, note(data.notes), screeningId);
      return;
    }
    case "convert-screening": {
      const screeningId = id(data.screeningId);
      const record = await screeningRecord(db, screeningId);
      if (record.convertedCaseId) return;
      if (record.status !== "positive") throw new ActionError("Catat hasil pemeriksaan positif terlebih dahulu.", 409);
      await db.prepare("UPDATE screenings SET converted_case_id = ? WHERE id = ?").run(await patientFor(db, record, record.userId), screeningId);
      return;
    }
    case "create-patient": {
      if (data.confirmed !== true) throw new ActionError("Konfirmasikan hasil pemeriksaan pasien terlebih dahulu.");
      const person = personDetails(data);
      if (await existingPatient(db, person)) throw new ActionError("Pasien sudah memiliki rekam perawatan di desa ini.", 409);
      await patientFor(db, { ...person, email: "" }, null);
      return;
    }
    case "create-contact": {
      const person = personDetails(data);
      const sourceCaseId = data.sourceCaseId == null ? null : id(data.sourceCaseId);
      if (sourceCaseId !== null) {
        const source = await careRecord(db, sourceCaseId);
        if (source.kind !== "patient" || source.nik === person.nik || source.villageId !== person.villageId) {
          throw new ActionError("Pilih pasien sumber yang berbeda dari kontak dan berada di desa yang sama.");
        }
      }
      if (await db.prepare(`
        SELECT 1 FROM care_cases WHERE nik = ? AND village_id = ? AND kind = 'contact' AND source_case_id IS ?
          AND converted_case_id IS NULL AND archived_at IS NULL AND status <> 'completed'
      `).get(person.nik, person.villageId, sourceCaseId)) throw new ActionError("Kontak ini sudah terdaftar untuk pasien sumber tersebut.", 409);
      await db.prepare(`
        INSERT INTO care_cases (kind,name,nik,gender,phone,address,village_id,source_case_id,created_at)
        VALUES ('contact',?,?,?,?,?,?,?,?)
      `).run(person.name, person.nik, person.gender, person.phone, person.address, person.villageId, sourceCaseId, new Date().toISOString());
      return;
    }
    case "update-contact": {
      const record = await careRecord(db, id(data.caseId));
      if (record.kind !== "contact") throw new ActionError("Rekam kontak erat tidak ditemukan.", 404);
      const assessment = choice(data.assessment, assessments, "Hasil pemeriksaan");
      if (record.convertedCaseId && assessment !== "positive") throw new ActionError("Kontak ini sudah terhubung ke rekam pasien.", 409);
      await db.prepare("UPDATE care_cases SET assessment = ?, notes = COALESCE(?, notes) WHERE id = ?").run(assessment, note(data.notes), record.id);
      return;
    }
    case "convert-contact": {
      const record = await careRecord(db, id(data.caseId));
      if (record.kind !== "contact") throw new ActionError("Rekam kontak erat tidak ditemukan.", 404);
      if (!record.convertedCaseId) {
        if (record.assessment !== "positive") throw new ActionError("Catat hasil pemeriksaan positif terlebih dahulu.", 409);
        const patientId = await patientFor(db, record, record.userId);
        await db.prepare("UPDATE care_cases SET converted_case_id = ? WHERE id = ?").run(patientId, record.id);
      }
      await db.prepare("UPDATE appointments SET status = 'cancelled' WHERE case_id = ? AND date >= ? AND status = 'scheduled'")
        .run(record.id, localDay());
      return;
    }
    case "configure-treatment": {
      const record = await careRecord(db, id(data.caseId));
      canTrackMedication(record);
      if (record.status === "completed") throw new ActionError("Perawatan ini sudah selesai.", 409);
      const code = medicationCode(data.code);
      const startDate = day(data.startDate, "Tanggal mulai");
      const endDate = day(data.endDate, "Tanggal selesai");
      if (endDate < startDate || endDate > offsetDays(startDate, 730)) {
        throw new ActionError("Tanggal selesai harus pada atau setelah tanggal mulai, maksimal 730 hari.");
      }
      if (await db.prepare("SELECT 1 FROM care_cases WHERE code = ? AND id <> ?").get(code, record.id)) {
        throw new ActionError("Nomor obat sudah digunakan untuk rekam perawatan lain.", 409);
      }
      const status = record.status === "active" && !record.activatedOn && startDate > localDay() ? "pending" : record.status;
      await db.prepare(`
        UPDATE care_cases SET code = ?, start_date = ?, end_date = ?, treatment_notes = COALESCE(?, treatment_notes), status = ?
        WHERE id = ?
      `).run(code, startDate, endDate, note(data.notes), status, record.id);
      return;
    }
    case "update-treatment": {
      const record = await careRecord(db, id(data.caseId));
      canTrackMedication(record);
      const status = choice(data.status, treatmentStatuses, "Status perawatan");
      const today = localDay();
      if (status !== "pending" && (!record.startDate || !record.endDate || record.startDate > today)) {
        throw new ActionError("Atur nomor obat dan tanggal mulai perawatan terlebih dahulu.", 409);
      }
      await db.prepare(`
        UPDATE care_cases SET status = ?,
          completed_on = CASE WHEN ? = 'completed' THEN COALESCE(completed_on, ?) ELSE NULL END,
          treatment_notes = COALESCE(?, treatment_notes) WHERE id = ?
      `).run(status, status, today, note(data.notes), record.id);
      return;
    }
    case "create-appointment": {
      const record = await careRecord(db, id(data.caseId));
      canManageTreatment(record);
      const date = day(data.date, "Tanggal kontrol");
      const time = clock(data.time);
      if (date < localDay()) throw new ActionError("Jadwal baru harus pada hari ini atau setelahnya.");
      if (await db.prepare("SELECT 1 FROM appointments WHERE case_id = ? AND date = ? AND time = ? AND status = 'scheduled'").get(record.id, date, time)) {
        throw new ActionError("Jadwal kontrol tersebut sudah ada.", 409);
      }
      await db.prepare("INSERT INTO appointments (case_id,date,time,notes) VALUES (?,?,?,?)").run(record.id, date, time, note(data.notes) ?? "");
      return;
    }
    case "update-appointment": {
      const appointmentId = id(data.appointmentId);
      const appointment = await db.prepare(`
        SELECT a.case_id AS caseId,a.date,a.time,a.status,a.notes,c.converted_case_id AS convertedCaseId
        FROM appointments a JOIN care_cases c ON c.id = a.case_id
        WHERE a.id = ? AND c.archived_at IS NULL
      `).get(appointmentId);
      if (!appointment) throw new ActionError("Jadwal kontrol tidak ditemukan.", 404);
      const status = choice(data.status, appointmentStatuses, "Status kontrol");
      const date = data.date === undefined ? String(appointment.date) : day(data.date, "Tanggal kontrol");
      const time = data.time === undefined ? String(appointment.time) : clock(data.time);
      if (status === "scheduled") {
        if (appointment.convertedCaseId) throw new ActionError("Buat jadwal baru melalui rekam pasien.", 409);
        if (date < localDay() && (appointment.status !== "scheduled" || date !== appointment.date || time !== appointment.time)) {
          throw new ActionError("Jadwal baru harus pada hari ini atau setelahnya.");
        }
      }
      if (status === "scheduled" && await db.prepare(`
        SELECT 1 FROM appointments WHERE case_id = ? AND date = ? AND time = ? AND status = 'scheduled' AND id <> ?
      `).get(Number(appointment.caseId), date, time, appointmentId)) throw new ActionError("Jadwal kontrol tersebut sudah ada.", 409);
      const moved = date !== appointment.date || time !== appointment.time;
      const notes = updatedAppointmentNotes(String(appointment.notes), note(data.notes), moved);
      await db.prepare("UPDATE appointments SET status = ?, date = ?, time = ?, notes = ? WHERE id = ?")
        .run(status, date, time, notes, appointmentId);
      return;
    }
    case "record-followup": {
      const record = await careRecord(db, id(data.caseId));
      const date = day(data.date, "Tanggal yang diverifikasi");
      const notes = inputText(data.notes, "Catatan tindak lanjut", 2000);
      if (!record.startDate || !record.endDate || date >= localDay() || date < record.startDate || date > record.endDate) {
        throw new ActionError("Tanggal tindak lanjut harus merupakan hari pengobatan yang sudah lewat.");
      }
      await db.prepare("INSERT INTO followups (case_id,date,notes,recorded_at) VALUES (?,?,?,?)").run(record.id, date, notes, new Date().toISOString());
      return;
    }
    case "archive-record": {
      const kind = choice(data.kind, ["screening", "case"], "Jenis rekam");
      const recordId = id(data.id);
      const table = kind === "screening" ? "screenings" : "care_cases";
      if (!await db.prepare(`SELECT 1 FROM ${table} WHERE id = ? AND archived_at IS NULL`).get(recordId)) {
        throw new ActionError("Rekam tidak ditemukan.", 404);
      }
      await db.prepare(`UPDATE ${table} SET archived_at = ? WHERE id = ?`).run(new Date().toISOString(), recordId);
      return;
    }
    default:
      throw new ActionError("Tindakan tidak dikenal.", 404);
  }
}

export async function performAction(db: Connection, user: User | null, body: unknown, previousToken?: string): Promise<IdentityResult> {
  const data = object(body);
  const action = inputText(data.action, "Tindakan", 50);
  const auth = authenticatingActions.find((item) => item === action);
  if (auth) return await authenticate(db, auth, data, previousToken);
  if (!user) throw new ActionError("Silakan masuk terlebih dahulu.", 401);
  if (user.role === "kader") throw new ActionError("Kader hanya dapat melihat data desa yang ditugaskan.", 403);

  const codeAttempt = user.role === "resident" && action === "activate-treatment" ? `medication-code:${user.id}` : null;
  if (codeAttempt) {
    const now = Date.now();
    await db.prepare("DELETE FROM login_attempts WHERE email = ? AND expires_at <= ?").run(codeAttempt, now);
    const attempts = await db.prepare("SELECT failures FROM login_attempts WHERE email = ?").get(codeAttempt);
    if (attempts && Number(attempts.failures) >= 8) {
      throw new ActionError("Terlalu banyak percobaan nomor obat. Coba lagi dalam 15 menit.", 429);
    }
  }
  try {
    await db.transaction(async (db) => {
      if (user.role === "resident") await residentAction(db, action, data, user);
      else await staffAction(db, action, data);
    });
    if (codeAttempt) await db.prepare("DELETE FROM login_attempts WHERE email = ?").run(codeAttempt);
  } catch (error) {
    if (codeAttempt && error instanceof ActionError && error.status === 404) {
      await db.prepare(`
        INSERT INTO login_attempts (email,failures,expires_at) VALUES (?,1,?)
        ON CONFLICT(email) DO UPDATE SET failures = failures + 1
      `).run(codeAttempt, Date.now() + 15 * 60 * 1000);
    }
    throw error;
  }
  return { user };
}
