import type { Connection, Database } from "./database-driver";
import { updatedAppointmentNotes } from "../appointment-notes";
import { currentQuestionnaireVersion, localDay, looksLikeDay, questions, villages } from "./calendar";
import type { PatientDiagnosis, Person, User } from "./contracts";
import { passwordHash, SESSION_DURATION, sessionHash, sessionToken, verifyPassword } from "./credentials";
import { demoEmail, demoEnabled } from "./database";
import { personFields, workspace } from "./workspace";
import {
  activateCourse, canManageTreatment, canTrackMedication, careRecord, configureCourse, deleteCase,
  finishCourse, logDose, newCourse, pauseCourse, pauseTreatment, recordDoseVerification, restartCourse, resumeTreatment,
} from "./care-actions";
import { ActionError } from "./action-validation";

export { ActionError } from "./action-validation";

type Payload = Record<string, unknown>;

const roles = ["resident", "kader", "staff"] as const;
const screeningStatuses = ["unexamined", "pending", "negative", "positive", "positive_so", "positive_ro"] as const;
const diagnoses = ["clinical", "tb_so", "tb_ro"] as const;
const assessments = ["pending", "negative", "positive"] as const;
const appointmentStatuses = ["scheduled", "attended", "missed", "cancelled"] as const;
const sideEffectStatuses = ["pending", "reviewed", "resolved"] as const;
const doseOutcomes = ["verified_taken", "confirmed_missed"] as const;
const genders: Record<string, string> = {
  "laki-laki": "Laki-laki", "laki laki": "Laki-laki", male: "Laki-laki", l: "Laki-laki",
  perempuan: "Perempuan", female: "Perempuan", p: "Perempuan", "tidak disebutkan": "Tidak disebutkan",
};
const authenticatingActions = ["login", "register", "demo", "logout"] as const;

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

function birthDate(value: unknown) {
  const date = day(value, "Tanggal lahir");
  if (date < "0001-01-01" || date > localDay()) throw new ActionError("Tanggal lahir tidak valid.");
  return date;
}

function healthValue(value: unknown, label: string) {
  if (value === null || value === undefined) return value;
  if (typeof value !== "boolean") throw new ActionError(`${label} tidak valid.`);
  return value ? 1 : 0;
}

function patientProfile(data: Payload) {
  return {
    dateOfBirth: data.dateOfBirth === undefined ? undefined
      : data.dateOfBirth === null || data.dateOfBirth === "" ? null : birthDate(data.dateOfBirth),
    hiv: healthValue(data.hiv, "Status HIV"),
    diabetes: healthValue(data.diabetes, "Status diabetes"),
  };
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

function personIdentity(data: Payload) {
  const nik = inputText(data.nik, "NIK", 16);
  if (!/^\d{16}$/.test(nik)) throw new ActionError("NIK harus berisi 16 angka.");
  const enteredPhone = inputText(data.phone, "Nomor telepon", 30).replace(/[\s().-]/g, "");
  if (!/^\+?\d{8,16}$/.test(enteredPhone)) throw new ActionError("Nomor telepon harus berisi 8 sampai 16 angka.");
  const phone = enteredPhone.replace(/^(?:\+62|62)(?=8)/, "0");
  const villageId = inputText(data.villageId, "Desa", 40);
  if (!villages.some((village) => village.id === villageId)) throw new ActionError("Pilih desa yang tersedia.");
  return { nik, phone, villageId };
}

function personDetails(data: Payload) {
  const name = inputText(data.name, "Nama lengkap", 100);
  const genderValue = inputText(data.gender, "Jenis kelamin", 30).toLowerCase();
  const gender = Object.hasOwn(genders, genderValue) ? genders[genderValue] : undefined;
  if (!gender) throw new ActionError("Jenis kelamin tidak valid.");
  const address = inputText(data.address, "Alamat", 250);
  return { name, gender, address, ...personIdentity(data) };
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
  return await db.prepare(`SELECT u.id,u.role,u.weight,u.height,u.date_of_birth AS dateOfBirth,${personFields("u")} FROM users u WHERE id = ?`)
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
  const role = data.role === undefined ? undefined : choice(data.role, roles, "Peran");
  if (action === "register") {
    if (role && role !== "resident") throw new ActionError("Pendaftaran hanya tersedia untuk Warga.", 403);
    const password = passwordText(data.password, 8);
    const person = personDetails(data);
    const dateOfBirth = birthDate(data.dateOfBirth);
    const weight = measurement(data.weight, "Berat badan", 1, 450);
    const height = measurement(data.height, "Tinggi badan", 30, 260);

    return db.transaction(async (db) => {
      if (await db.prepare("SELECT 1 FROM users WHERE email = ? OR (role = 'resident' AND nik = ?)").get(email, person.nik)) {
        throw new ActionError("Email atau NIK sudah terdaftar.", 409);
      }
      const newUser = await db.prepare(`
        INSERT INTO users (role,name,nik,gender,phone,address,village_id,email,password_hash,weight,height,date_of_birth,self_registered)
        VALUES ('resident',?,?,?,?,?,?,?,?,?,?,?,1)
      `).run(person.name, person.nik, person.gender, person.phone, person.address, person.villageId, email, passwordHash(password), weight, height, dateOfBirth);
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

  const account = await db.prepare("SELECT id,role,password_hash AS passwordHash FROM users WHERE email = ?").get(email);
  const dummyHash = "ad1c1c053fe42a1e3901a82260ae5346:" + "00".repeat(64);
  const passwordMatches = verifyPassword(data.password, account ? String(account.passwordHash) : dummyHash);
  if (!account || !passwordMatches) {
    await db.prepare(`
      INSERT INTO login_attempts (email,failures,expires_at) VALUES (?,1,?)
      ON CONFLICT(email) DO UPDATE SET failures = failures + 1
    `).run(email, now + 15 * 60 * 1000);
    throw new ActionError("Email atau kata sandi salah.", 401);
  }
  if (role && account.role !== role) throw new ActionError("Email atau kata sandi salah.", 401);

  const userId = Number(account.id);
  return db.transaction(async (db) => {
    const current = await db.prepare("SELECT role,password_hash AS passwordHash FROM users WHERE id = ?").get(userId);
    if (!current || current.passwordHash !== account.passwordHash || current.role !== account.role) {
      throw new ActionError("Email atau kata sandi salah.", 401);
    }
    await db.prepare("DELETE FROM login_attempts WHERE email = ?").run(email);
    return { user: await publicUser(db, userId), token: await startSession(db, userId, previousToken) };
  });
}

async function residentAction(db: Database, action: string, data: Payload, user: User) {
  switch (action) {
    case "submit-screening": {
      if (data.consent !== true) throw new ActionError("Berikan persetujuan sebelum mengirim skrining.");
      const answers = object(data.answers);
      if (Object.keys(answers).length !== questions.length || questions.some(({ id }) => typeof answers[id] !== "boolean")) {
        throw new ActionError("Jawab semua pertanyaan sebelum mengirim skrining.");
      }
      const submittedDetails = data.details === undefined ? {} : object(data.details);
      const details: Record<string, string> = {};
      for (const { id } of questions) {
        const detail = submittedDetails[id];
        if (!answers[id] || detail === undefined) continue;
        if (typeof detail !== "string" || detail.trim().length > 1000) {
          throw new ActionError("Keterangan jawaban Ya maksimal 1.000 karakter.");
        }
        if (detail.trim()) details[id] = detail.trim();
      }
      await db.prepare("INSERT INTO screenings (user_id,answers,details,questionnaire_version,submitted_at) VALUES (?,?,?,?,?)")
        .run(user.id, JSON.stringify(answers), JSON.stringify(details), currentQuestionnaireVersion, new Date().toISOString());
      return;
    }
    case "activate-treatment": {
      const code = medicationCode(data.code);
      const row = await db.prepare(`
        SELECT id FROM care_cases WHERE code = ? AND archived_at IS NULL
          AND (user_id = ? OR (kind = 'patient' AND user_id IS NULL AND nik = ? AND phone = ? AND village_id = ?))
      `).get(code, user.id, user.nik, user.phone, user.villageId);
      if (!row) throw new ActionError("Nomor obat tidak cocok dengan rekam Anda.", 404);
      const record = await careRecord(db, Number(row.id));
      if ((data.caseId !== undefined && id(data.caseId) !== record.id) || (data.kind !== undefined && data.kind !== record.kind)) {
        throw new ActionError("Nomor obat tidak cocok dengan jenis perawatan yang dipilih.", 404);
      }
      await activateCourse(db, record, user, localDay());
      return;
    }
    case "log-dose": {
      const record = await caseCourse(db, data, user.id);
      const date = day(data.date, "Tanggal");
      if (typeof data.taken !== "boolean") throw new ActionError("Status minum obat tidak valid.");
      await logDose(db, record, date, data.taken, localDay());
      return;
    }
    case "create-side-effect": {
      const record = await caseCourse(db, data, user.id);
      canTrackMedication(record);
      const onsetDate = day(data.onsetDate, "Tanggal mulai gejala");
      const symptoms = inputText(data.symptoms, "Gejala yang dirasakan", 2000);
      if (!record.courseId || !record.firstDoseOn || record.status === "completed") {
        throw new ActionError("Laporan hanya tersedia selama perawatan berjalan.", 409);
      }
      if (onsetDate < record.firstDoseOn || onsetDate > localDay()) {
        throw new ActionError("Pilih tanggal mulai gejala sejak dosis pertama hingga hari ini.");
      }
      await db.prepare("INSERT INTO side_effect_reports (case_id,course_id,onset_date,symptoms,submitted_at) VALUES (?,?,?,?,?)")
        .run(record.id, record.courseId, onsetDate, symptoms, new Date().toISOString());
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
    SELECT id,user_id AS userId,phone,village_id AS villageId,diagnosis FROM care_cases
    WHERE kind = 'patient' AND nik = ? AND archived_at IS NULL
    ORDER BY (village_id = ?) DESC, id DESC LIMIT 1
  `).get(person.nik, person.villageId);
}

async function matchingResident(db: Database, person: Pick<Person, "nik" | "phone" | "villageId">) {
  return await db.prepare(`
    SELECT id,email FROM users WHERE role = 'resident' AND nik = ? AND phone = ? AND village_id = ?
  `).get(person.nik, person.phone, person.villageId);
}

async function patientFor(
  db: Database, person: Person, userId: number | null, diagnosis: PatientDiagnosis, profile?: ReturnType<typeof patientProfile>,
) {
  const current = await existingPatient(db, person);
  if (current) {
    if (current.villageId !== person.villageId || current.phone !== person.phone || (userId && current.userId && current.userId !== userId)) {
      throw new ActionError("Cocokkan identitas dengan rekam pasien yang sudah ada sebelum menghubungkan.", 409);
    }
    if (diagnosis !== "clinical" && (current.diagnosis === "tb_so" || current.diagnosis === "tb_ro") && current.diagnosis !== diagnosis) {
      throw new ActionError("Diagnosis terkonfirmasi berbeda dari rekam pasien yang sudah ada.", 409);
    }
    if (userId && current.userId === null) {
      await db.prepare("UPDATE care_cases SET user_id = ?, email = ? WHERE id = ?").run(userId, person.email, Number(current.id));
    }
    return Number(current.id);
  }
  const linkedUser = userId && profile?.dateOfBirth === undefined
    ? await db.prepare("SELECT date_of_birth AS dateOfBirth FROM users WHERE id = ?").get(userId)
    : undefined;
  const dateOfBirth = profile?.dateOfBirth === undefined && typeof linkedUser?.dateOfBirth === "string"
    ? linkedUser.dateOfBirth : profile?.dateOfBirth ?? null;
  const result = await db.prepare(`
    INSERT INTO care_cases (
      user_id,kind,name,nik,gender,phone,address,village_id,email,assessment,diagnosis,date_of_birth,hiv,diabetes,created_at
    ) VALUES (?,'patient',?,?,?,?,?,?,?,'positive',?,?,?,?,?)
  `).run(userId, person.name, person.nik, person.gender, person.phone, person.address, person.villageId, person.email,
    diagnosis, dateOfBirth, profile?.hiv ?? null, profile?.diabetes ?? null, new Date().toISOString());
  const caseId = Number(result.lastInsertRowid);
  await newCourse(db, caseId);
  return caseId;
}

async function validateContactSource(db: Database, sourceCaseId: number | null, person: Pick<Person, "nik" | "villageId">) {
  if (sourceCaseId === null) return;
  const source = await careRecord(db, sourceCaseId);
  if (source.kind !== "patient" || source.nik === person.nik || source.villageId !== person.villageId) {
    throw new ActionError("Pilih pasien sumber yang berbeda dari kontak dan berada di desa yang sama.");
  }
}

async function checkDuplicateContact(
  db: Database, person: Pick<Person, "nik" | "villageId">, sourceCaseId: number | null, caseId: number | null = null,
) {
  if (await db.prepare(`
    SELECT 1 FROM care_cases WHERE nik = ? AND village_id = ? AND kind = 'contact' AND source_case_id IS ?
      AND converted_at IS NULL AND archived_at IS NULL AND status <> 'completed' AND id IS NOT ?
  `).get(person.nik, person.villageId, sourceCaseId, caseId)) {
    throw new ActionError("Kontak ini sudah terdaftar untuk pasien sumber tersebut.", 409);
  }
}

async function contactRecord(db: Database, caseId: number) {
  const record = await careRecord(db, caseId);
  if (record.kind !== "contact") throw new ActionError("Rekam kontak erat tidak ditemukan.", 404);
  return record;
}

async function caseCourse(db: Database, data: Payload, ownerId?: number) {
  const record = await careRecord(db, id(data.caseId));
  if (ownerId !== undefined && record.userId !== ownerId) throw new ActionError("Rekam perawatan tidak ditemukan.", 404);
  checkCaseReference(data, record.id, record.createdAt);
  if (data.courseId !== undefined && id(data.courseId) !== record.courseId) {
    throw new ActionError("Perawatan telah berubah. Muat ulang halaman untuk melanjutkan.", 409);
  }
  return record;
}

function checkCaseReference(data: Payload, caseId: number, createdAt: string) {
  if ((data.caseId !== undefined && id(data.caseId) !== caseId)
      || (data.caseCreatedAt !== undefined && data.caseCreatedAt !== createdAt)) {
    throw new ActionError("Rekam perawatan telah berubah. Muat ulang halaman untuk melanjutkan.", 409);
  }
}

type ScreeningRecord = Person & {
  userId: number;
  status: "unexamined" | "pending" | "negative" | "positive";
  positiveSubtype: "tb_so" | "tb_ro" | null;
  convertedCaseId: number | null;
};

async function screeningRecord(db: Database, screeningId: number) {
  const record = await db.prepare(`
    SELECT s.user_id AS userId,s.status,s.positive_subtype AS positiveSubtype,s.converted_case_id AS convertedCaseId,${personFields("u")}
    FROM screenings s JOIN users u ON s.user_id = u.id WHERE s.id = ? AND s.archived_at IS NULL
  `).get(screeningId) as unknown as ScreeningRecord | undefined;
  if (!record) throw new ActionError("Skrining tidak ditemukan.", 404);
  return record;
}

async function patientRecord(db: Database, caseId: number) {
  const record = await careRecord(db, caseId);
  if (record.kind !== "patient") throw new ActionError("Rekam pasien tidak ditemukan.", 404);
  return record;
}

async function staffAction(db: Database, action: string, data: Payload, user: User) {
  switch (action) {
    case "update-screening": {
      const screeningId = id(data.screeningId);
      const record = await screeningRecord(db, screeningId);
      const result = choice(data.status, screeningStatuses, "Status skrining");
      const subtype = result === "positive_so" ? "tb_so" : result === "positive_ro" ? "tb_ro" : null;
      const status = subtype ? "positive" : result;
      if (result === "positive" && (record.status !== "positive" || record.positiveSubtype)) {
        throw new ActionError("Pilih hasil Positif TB-SO atau Positif TB-RO.");
      }
      if (record.convertedCaseId && record.status === "positive" && status !== "positive") {
        throw new ActionError("Skrining ini sudah terhubung ke rekam pasien.", 409);
      }
      await db.prepare("UPDATE screenings SET status = ?, positive_subtype = ?, notes = COALESCE(?, notes) WHERE id = ?")
        .run(status, subtype, note(data.notes), screeningId);
      return;
    }
    case "convert-screening": {
      const screeningId = id(data.screeningId);
      const record = await screeningRecord(db, screeningId);
      if (record.convertedCaseId) return;
      const clinical = (record.status === "unexamined" || record.status === "pending") && data.diagnosis === "clinical";
      const diagnosis = record.status === "positive" ? record.positiveSubtype : clinical ? "clinical" : null;
      if (!diagnosis) throw new ActionError("Konfirmasikan diagnosis klinis atau catat hasil Positif TB-SO atau Positif TB-RO.", 409);
      const caseId = await patientFor(db, record, record.userId, diagnosis);
      await db.prepare("UPDATE screenings SET converted_case_id = ? WHERE id = ?").run(caseId, screeningId);
      return;
    }
    case "create-patient": {
      if (data.confirmed !== true) throw new ActionError("Konfirmasikan hasil pemeriksaan pasien terlebih dahulu.");
      const diagnosis = choice(data.diagnosis, diagnoses, "Diagnosis");
      const person = personDetails(data);
      if (await existingPatient(db, person)) throw new ActionError("Pasien sudah memiliki rekam perawatan.", 409);
      const account = await matchingResident(db, person);
      await patientFor(db, { ...person, email: account ? String(account.email) : "" }, account ? Number(account.id) : null, diagnosis, patientProfile(data));
      return;
    }
    case "confirm-patient-diagnosis": {
      const record = await patientRecord(db, id(data.caseId));
      checkCaseReference(data, record.id, record.createdAt);
      const diagnosis = choice(data.diagnosis, diagnoses, "Diagnosis");
      if (data.screeningId !== undefined) {
        const screening = await screeningRecord(db, id(data.screeningId));
        if (screening.convertedCaseId !== record.id || screening.status !== "positive" || screening.positiveSubtype !== diagnosis) {
          throw new ActionError("Pilih skrining terhubung dengan hasil konfirmasi yang sama.", 409);
        }
      } else if (record.diagnosis === "clinical" && diagnosis !== "clinical" && await db.prepare(
        "SELECT 1 FROM screenings WHERE converted_case_id = ? AND archived_at IS NULL LIMIT 1",
      ).get(record.id)) {
        throw new ActionError("Catat hasil positif dan pilih skrining terhubung terlebih dahulu.", 409);
      }
      if (record.diagnosis === diagnosis) return;
      if (record.diagnosis && record.diagnosis !== "clinical" && data.screeningId === undefined) {
        throw new ActionError("Catat hasil positif yang sesuai pada skrining terhubung sebelum memperbarui diagnosis.", 409);
      }
      await db.prepare("UPDATE care_cases SET diagnosis = ? WHERE id = ?").run(diagnosis, record.id);
      return;
    }
    case "update-patient-profile": {
      const record = await patientRecord(db, id(data.caseId));
      checkCaseReference(data, record.id, record.createdAt);
      const { dateOfBirth, hiv, diabetes } = patientProfile(data);
      await db.prepare(`
        UPDATE care_cases SET date_of_birth = CASE WHEN ? THEN ? ELSE date_of_birth END,
          hiv = CASE WHEN ? THEN ? ELSE hiv END, diabetes = CASE WHEN ? THEN ? ELSE diabetes END
        WHERE id = ?
      `).run(Number(dateOfBirth !== undefined), dateOfBirth ?? null, Number(hiv !== undefined), hiv ?? null,
        Number(diabetes !== undefined), diabetes ?? null, record.id);
      return;
    }
    case "create-contact": {
      const person = personDetails(data);
      const sourceCaseId = data.sourceCaseId == null ? null : id(data.sourceCaseId);
      await validateContactSource(db, sourceCaseId, person);
      await checkDuplicateContact(db, person, sourceCaseId);
      const result = await db.prepare(`
        INSERT INTO care_cases (kind,name,nik,gender,phone,address,village_id,source_case_id,created_at)
        VALUES ('contact',?,?,?,?,?,?,?,?)
      `).run(person.name, person.nik, person.gender, person.phone, person.address, person.villageId, sourceCaseId, new Date().toISOString());
      await newCourse(db, Number(result.lastInsertRowid));
      return;
    }
    case "correct-contact": {
      const record = await contactRecord(db, id(data.caseId));
      if (record.userId) throw new ActionError("Identitas kontak sudah terhubung ke akun Warga.", 409);
      const person = personIdentity(data);
      await validateContactSource(db, record.sourceCaseId, person);
      await checkDuplicateContact(db, person, record.sourceCaseId, record.id);
      await db.prepare("UPDATE care_cases SET nik = ?, phone = ?, village_id = ? WHERE id = ?")
        .run(person.nik, person.phone, person.villageId, record.id);
      return;
    }
    case "link-contact": {
      const record = await contactRecord(db, id(data.caseId));
      const account = await matchingResident(db, record);
      if (!account) throw new ActionError("NIK, nomor telepon, dan desa harus cocok dengan akun Warga.", 409);
      const userId = Number(account.id);
      const email = String(account.email);
      if (record.userId !== userId) {
        if (record.userId !== null) throw new ActionError("Kontak ini sudah terhubung ke akun Warga.", 409);
        await db.prepare("UPDATE care_cases SET user_id = ?, email = ? WHERE id = ?").run(userId, email, record.id);
      }
      if (record.convertedCaseId !== null) {
        await db.prepare(`
          UPDATE care_cases SET user_id = ?, email = ?
          WHERE id = ? AND kind = 'patient' AND archived_at IS NULL AND user_id IS NULL
            AND nik = ? AND phone = ? AND village_id = ?
        `).run(userId, email, record.convertedCaseId, record.nik, record.phone, record.villageId);
      }
      return;
    }
    case "link-contact-source": {
      const record = await contactRecord(db, id(data.caseId));
      const sourceCaseId = data.sourceCaseId === null ? null : id(data.sourceCaseId);
      await validateContactSource(db, sourceCaseId, record);
      await checkDuplicateContact(db, record, sourceCaseId, record.id);
      await db.prepare("UPDATE care_cases SET source_case_id = ? WHERE id = ?").run(sourceCaseId, record.id);
      return;
    }
    case "update-contact": {
      const record = await contactRecord(db, id(data.caseId));
      const assessment = choice(data.assessment, assessments, "Hasil pemeriksaan");
      if (assessment !== "positive") canManageTreatment(record);
      if (assessment === "positive" && record.assessment !== "positive") await pauseCourse(db, record, localDay());
      await db.prepare("UPDATE care_cases SET assessment = ?, notes = COALESCE(?, notes) WHERE id = ?").run(assessment, note(data.notes), record.id);
      return;
    }
    case "convert-contact": {
      const record = await contactRecord(db, id(data.caseId));
      if (record.convertedCaseId) return;
      canManageTreatment(record);
      if (record.assessment !== "positive") throw new ActionError("Catat hasil pemeriksaan positif terlebih dahulu.", 409);
      const diagnosis = choice(data.diagnosis, diagnoses, "Diagnosis");
      const patientId = await patientFor(db, record, record.userId, diagnosis);
      const now = new Date().toISOString();
      await db.prepare("UPDATE care_cases SET converted_case_id = ?, converted_at = COALESCE(converted_at, ?) WHERE id = ?")
        .run(patientId, now, record.id);
      await db.prepare("UPDATE treatment_courses SET closed_at = ? WHERE case_id = ? AND closed_at IS NULL")
        .run(now, record.id);
      await db.prepare("UPDATE appointments SET status = 'cancelled' WHERE case_id = ? AND date >= ? AND status = 'scheduled'")
        .run(record.id, localDay());
      return;
    }
    case "configure-treatment": {
      const record = await caseCourse(db, data);
      await configureCourse(db, record, medicationCode(data.code), day(data.startDate, "Tanggal mulai"), note(data.notes));
      return;
    }
    case "update-treatment": {
      const record = await caseCourse(db, data);
      choice(data.status, ["completed"], "Status perawatan");
      await finishCourse(db, record, localDay(), note(data.notes));
      return;
    }
    case "pause-treatment": {
      await pauseTreatment(db, await caseCourse(db, data));
      return;
    }
    case "resume-treatment": {
      await resumeTreatment(db, await caseCourse(db, data), localDay());
      return;
    }
    case "restart-treatment": {
      const record = await caseCourse(db, data);
      await restartCourse(db, record, day(data.startDate, "Tanggal mulai"), localDay(), note(data.notes));
      return;
    }
    case "create-appointment": {
      const record = await caseCourse(db, data);
      canManageTreatment(record);
      if (!record.courseId) throw new ActionError("Perawatan ini tidak memiliki jadwal aktif.", 409);
      const date = day(data.date, "Tanggal kontrol");
      const time = clock(data.time);
      const scheduledAt = new Date();
      if (date < localDay(scheduledAt)) throw new ActionError("Jadwal baru harus pada hari ini atau setelahnya.");
      if (await db.prepare("SELECT 1 FROM appointments WHERE course_id = ? AND date = ? AND time = ? AND status = 'scheduled'")
        .get(record.courseId, date, time)) {
        throw new ActionError("Jadwal kontrol tersebut sudah ada.", 409);
      }
      await db.prepare("INSERT INTO appointments (case_id,course_id,date,time,notes,schedule_changed_at) VALUES (?,?,?,?,?,?)")
        .run(record.id, record.courseId, date, time, note(data.notes) ?? "", scheduledAt.toISOString());
      return;
    }
    case "update-appointment": {
      const appointmentId = id(data.appointmentId);
      const appointment = await db.prepare(`
        SELECT a.course_id AS courseId,a.case_id AS caseId,c.created_at AS caseCreatedAt,
          a.schedule_version AS scheduleVersion,a.date,a.time,a.status,a.notes,t.closed_at AS closedAt
        FROM appointments a JOIN care_cases c ON c.id = a.case_id
        JOIN treatment_courses t ON t.id = a.course_id AND t.case_id = c.id
        WHERE a.id = ? AND c.archived_at IS NULL
      `).get(appointmentId);
      if (!appointment) throw new ActionError("Jadwal kontrol tidak ditemukan.", 404);
      checkCaseReference(data, Number(appointment.caseId), String(appointment.caseCreatedAt));
      if (data.scheduleVersion !== undefined && id(data.scheduleVersion) !== appointment.scheduleVersion) {
        throw new ActionError("Jadwal kontrol telah berubah. Muat ulang halaman untuk melanjutkan.", 409);
      }
      if (appointment.closedAt) throw new ActionError("Riwayat jadwal kontrol hanya dapat dilihat.", 409);
      const status = choice(data.status, appointmentStatuses, "Status kontrol");
      const date = data.date === undefined ? String(appointment.date) : day(data.date, "Tanggal kontrol");
      const time = data.time === undefined ? String(appointment.time) : clock(data.time);
      if (status === "scheduled") {
        if (date < localDay() && (appointment.status !== "scheduled" || date !== appointment.date || time !== appointment.time)) {
          throw new ActionError("Jadwal baru harus pada hari ini atau setelahnya.");
        }
      }
      if (status === "scheduled" && await db.prepare(`
        SELECT 1 FROM appointments WHERE course_id = ? AND date = ? AND time = ? AND status = 'scheduled' AND id <> ?
      `).get(Number(appointment.courseId), date, time, appointmentId)) throw new ActionError("Jadwal kontrol tersebut sudah ada.", 409);
      const moved = date !== appointment.date || time !== appointment.time;
      const notes = updatedAppointmentNotes(String(appointment.notes), note(data.notes), moved);
      const changedAt = moved || (status === "scheduled" && appointment.status !== "scheduled") ? new Date().toISOString() : null;
      await db.prepare(`
        UPDATE appointments SET status = ?, date = ?, time = ?, notes = ?,
          schedule_version = schedule_version + ?, schedule_changed_at = COALESCE(?, schedule_changed_at)
        WHERE id = ?
      `).run(status, date, time, notes, changedAt ? 1 : 0, changedAt, appointmentId);
      return;
    }
    case "record-followup": {
      const record = await caseCourse(db, data);
      const date = day(data.date, "Tanggal yang diverifikasi");
      const notes = inputText(data.notes, "Catatan tindak lanjut", 2000);
      const outcome = choice(data.outcome, doseOutcomes, "Hasil tindak lanjut");
      await recordDoseVerification(db, record, date, outcome, notes, user.id, localDay());
      return;
    }
    case "review-side-effect": {
      const reportId = id(data.reportId);
      const status = choice(data.status, sideEffectStatuses, "Status laporan");
      const report = await db.prepare(`
        SELECT r.case_id AS caseId,r.submitted_at AS submittedAt,c.created_at AS caseCreatedAt
        FROM side_effect_reports r JOIN care_cases c ON c.id = r.case_id WHERE r.id = ? AND c.archived_at IS NULL
      `).get(reportId);
      if (!report) throw new ActionError("Laporan efek samping tidak ditemukan.", 404);
      checkCaseReference(data, Number(report.caseId), String(report.caseCreatedAt));
      if (data.submittedAt !== undefined && data.submittedAt !== report.submittedAt) {
        throw new ActionError("Laporan efek samping telah berubah. Muat ulang halaman untuk melanjutkan.", 409);
      }
      await db.prepare(`
        UPDATE side_effect_reports SET status = ?, notes = COALESCE(?, notes), reviewed_at = ?, reviewed_by = ? WHERE id = ?
      `).run(status, note(data.notes), new Date().toISOString(), user.id, reportId);
      return;
    }
    case "delete-case": {
      const record = await careRecord(db, id(data.caseId));
      if (data.createdAt !== undefined && data.createdAt !== record.createdAt) {
        throw new ActionError("Rekam perawatan telah berubah. Muat ulang halaman untuk melanjutkan.", 409);
      }
      await deleteCase(db, record.id);
      return;
    }
    case "archive-record": {
      choice(data.kind, ["screening"], "Jenis rekam");
      const recordId = id(data.id);
      if (!await db.prepare("SELECT 1 FROM screenings WHERE id = ? AND archived_at IS NULL").get(recordId)) {
        throw new ActionError("Rekam tidak ditemukan.", 404);
      }
      await db.prepare("UPDATE screenings SET archived_at = ? WHERE id = ?").run(new Date().toISOString(), recordId);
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
      else await staffAction(db, action, data, user);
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
