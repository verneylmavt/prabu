import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { performAction } from "../lib/server/actions";
import { localDay, offsetDays, questions } from "../lib/server/calendar";
import type { User } from "../lib/server/contracts";
import { withDatabase } from "../lib/server/database";
import type { Connection } from "../lib/server/database-driver";
import { workspace } from "../lib/server/workspace";

const person = {
  role: "resident", name: "Warga Uji", nik: "9000000000001001", gender: "Perempuan", phone: "081200001001",
  address: "Dusun Uji", villageId: "kesamben-wetan", dateOfBirth: "1990-02-01", email: "resident-core@example.test",
  password: "Pengujian-PRABU-2026!",
};

function act(db: Connection, user: User | null, action: string, data: Record<string, unknown> = {}) {
  return performAction(db, user, { action, ...data });
}

async function fixture(run: (db: Connection, staff: User, resident: User) => Promise<void>) {
  const directory = mkdtempSync(join(tmpdir(), "prabu-core-"));
  const localEnvironment = { TB_DB_PATH: join(directory, "test.sqlite"), TURSO_DATABASE_URL: "", TURSO_AUTH_TOKEN: "", VERCEL: "" };
  const previousEnvironment = Object.keys(localEnvironment).map((key) => [key, process.env[key]] as const);
  Object.assign(process.env, localEnvironment);
  try {
    await withDatabase(async (db) => {
      const staff = (await act(db, null, "demo", { role: "staff" })).user!;
      const resident = (await act(db, null, "register", person)).user!;
      await run(db, staff, resident);
    });
  } finally {
    for (const [key, value] of previousEnvironment) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    rmSync(directory, { recursive: true, force: true });
  }
}

test("registration preserves date of birth and revised screening accepts optional positive details", () => fixture(async (db, _staff, resident) => {
  await expect(act(db, null, "login", { role: "kader", email: person.email, password: person.password }))
    .rejects.toMatchObject({ status: 401 });
  expect(await db.prepare("SELECT date_of_birth,self_registered FROM users WHERE id = ?").get(resident.id))
    .toMatchObject({ date_of_birth: person.dateOfBirth, self_registered: 1 });
  expect(questions).toHaveLength(16);
  const [positive] = questions;
  const answers = Object.fromEntries(questions.map(({ id }) => [id, id === positive.id]));
  await expect(act(db, resident, "submit-screening", { consent: true, answers: Object.fromEntries(Object.entries(answers).slice(1)) })).rejects.toThrow();
  expect(await db.prepare("SELECT 1 FROM screenings WHERE user_id = ?").get(resident.id)).toBeUndefined();
  await act(db, resident, "submit-screening", { consent: true, answers, details: { [positive.id]: " " } });
  await act(db, resident, "submit-screening", { consent: true, answers, details: { [positive.id]: " Sejak kemarin. " } });
  expect(await db.prepare("SELECT status,questionnaire_version,details FROM screenings WHERE user_id = ? ORDER BY id").all(resident.id))
    .toEqual([
      { status: "unexamined", questionnaire_version: 3, details: "{}" },
      { status: "unexamined", questionnaire_version: 3, details: JSON.stringify({ [positive.id]: "Sejak kemarin." }) },
    ]);
}));

test("Staff links matching contacts, reuses a confirmed patient on conversion, and detaches deleted links", () => fixture(async (db, staff, resident) => {
  const today = localDay();
  await act(db, staff, "create-contact", { ...person, phone: "081200001002" });
  const contact = Number((await db.prepare("SELECT id FROM care_cases WHERE nik = ? AND kind = 'contact'").get(person.nik))?.id);
  await expect(act(db, staff, "link-contact", { caseId: contact })).rejects.toMatchObject({ status: 409 });
  await act(db, staff, "correct-contact", { ...person, caseId: contact, nik: "9000000000001003" });
  await expect(act(db, staff, "link-contact", { caseId: contact })).rejects.toMatchObject({ status: 409 });
  await act(db, staff, "correct-contact", { ...person, caseId: contact, villageId: "driyorejo" });
  await expect(act(db, staff, "link-contact", { caseId: contact })).rejects.toMatchObject({ status: 409 });
  await act(db, staff, "correct-contact", { ...person, caseId: contact });
  await act(db, staff, "link-contact", { caseId: contact });
  await act(db, staff, "link-contact", { caseId: contact });
  expect(await db.prepare("SELECT user_id FROM care_cases WHERE id = ?").get(contact)).toMatchObject({ user_id: resident.id });
  await act(db, staff, "configure-treatment", { caseId: contact, code: "900018001", startDate: today });
  await act(db, resident, "activate-treatment", { caseId: contact, kind: "contact", code: "900018001" });
  await act(db, resident, "log-dose", { caseId: contact, date: today, taken: true });
  await act(db, staff, "create-patient", { ...person, confirmed: true, diagnosis: "tb_so" });
  await expect(act(db, staff, "create-patient", { ...person, confirmed: true, diagnosis: "tb_so" })).rejects.toMatchObject({ status: 409 });
  await expect(act(db, staff, "create-patient", { ...person, villageId: "driyorejo", confirmed: true, diagnosis: "tb_so" })).rejects.toMatchObject({ status: 409 });
  await act(db, staff, "update-contact", { caseId: contact, assessment: "positive" });
  await act(db, staff, "convert-contact", { caseId: contact, diagnosis: "tb_so" });
  const patient = Number((await db.prepare("SELECT converted_case_id FROM care_cases WHERE id = ?").get(contact))?.converted_case_id);
  expect(await db.prepare("SELECT user_id FROM care_cases WHERE id = ?").get(patient)).toMatchObject({ user_id: resident.id });
  await act(db, resident, "submit-screening", { consent: true, answers: Object.fromEntries(questions.map(({ id }) => [id, false])) });
  const screeningId = Number((await db.prepare("SELECT id FROM screenings WHERE user_id = ?").get(resident.id))?.id);
  await act(db, staff, "update-screening", { screeningId, status: "positive_so", notes: "Tindak lanjut uji." });
  await act(db, staff, "convert-screening", { screeningId });
  await act(db, staff, "create-contact", {
    ...person, nik: "9000000000001002", phone: "081200001002", sourceCaseId: patient,
  });
  const household = Number((await db.prepare("SELECT id FROM care_cases WHERE source_case_id = ?").get(patient))?.id);
  const courseId = Number((await db.prepare("SELECT id FROM treatment_courses WHERE case_id = ?").get(patient))?.id);
  await expect(act(db, staff, "configure-treatment", { caseId: patient, code: "900018001", startDate: today }))
    .rejects.toMatchObject({ status: 409 });
  await act(db, staff, "configure-treatment", { caseId: patient, code: "900018003", startDate: today });
  await act(db, resident, "activate-treatment", { caseId: patient, kind: "patient", code: "900018003" });
  await act(db, resident, "log-dose", { caseId: patient, date: today, taken: true });
  await act(db, staff, "create-appointment", { caseId: patient, date: offsetDays(today, 3), time: "10:00" });
  await act(db, resident, "create-side-effect", { caseId: patient, courseId, onsetDate: today, symptoms: "Pusing." });
  const reportId = Number((await db.prepare("SELECT id FROM side_effect_reports WHERE case_id = ?").get(patient))?.id);
  await act(db, staff, "review-side-effect", { reportId, status: "reviewed", notes: "Catatan internal." });
  const report = (await workspace(db, resident)).cases.find(({ id }) => id === patient)?.sideEffects[0];
  expect(report).toMatchObject({ symptoms: "Pusing.", status: "reviewed", notes: "" });
  await db.prepare("INSERT INTO followups (case_id,course_id,date,notes,recorded_at) VALUES (?,?,?,?,?)")
    .run(patient, courseId, today, "Catatan uji", new Date().toISOString());
  await db.prepare(`
    INSERT INTO medication_videos (id,case_id,course_id,date,object_key,content_type,byte_size,created_at,uploaded_at)
    VALUES ('test-file',?,?,?,'test-case/video','video/mp4',32,?,?)
  `).run(patient, courseId, today, new Date().toISOString(), new Date().toISOString());
  await db.prepare("INSERT INTO read_reminders (user_id,reminder_id) VALUES (?,?)").run(resident.id, `dose-${patient}-${courseId}-${today}`);
  await expect(act(db, staff, "delete-case", { caseId: patient, createdAt: "stale" })).rejects.toMatchObject({ status: 409 });
  await act(db, staff, "delete-case", { caseId: patient });
  for (const table of ["treatment_courses", "appointments", "side_effect_reports", "medication_videos", "followups", "doses"]) {
    expect(await db.prepare(`SELECT 1 FROM ${table} WHERE case_id = ?`).get(patient)).toBeUndefined();
  }
  expect(await db.prepare("SELECT 1 FROM course_doses WHERE course_id = ?").get(courseId)).toBeUndefined();
  expect(await db.prepare("SELECT byte_size FROM pending_video_deletions WHERE object_key = 'test-case/video'").get())
    .toMatchObject({ byte_size: 32 });
  expect(await db.prepare("SELECT 1 FROM read_reminders WHERE user_id = ?").get(resident.id)).toBeUndefined();
  expect(await db.prepare("SELECT status, notes, converted_case_id FROM screenings WHERE id = ?").get(screeningId))
    .toMatchObject({ status: "positive", notes: "Tindak lanjut uji.", converted_case_id: null });
  expect(await db.prepare("SELECT source_case_id FROM care_cases WHERE id = ?").get(household)).toMatchObject({ source_case_id: null });
  expect(await db.prepare("SELECT 1 FROM users WHERE id = ?").get(resident.id)).toBeDefined();
  expect(await db.prepare("SELECT converted_case_id,converted_at FROM care_cases WHERE id = ?").get(contact))
    .toMatchObject({ converted_case_id: null, converted_at: expect.any(String) });
  expect(await db.prepare("SELECT closed_at FROM treatment_courses WHERE case_id = ?").get(contact))
    .toMatchObject({ closed_at: expect.any(String) });
  await expect(act(db, resident, "log-dose", { caseId: contact, date: today, taken: true })).rejects.toMatchObject({ status: 409 });
  await expect(act(db, staff, "convert-contact", { caseId: contact })).rejects.toMatchObject({ status: 409 });
  expect(await db.prepare("SELECT 1 FROM care_cases WHERE nik = ? AND kind = 'patient'").get(person.nik)).toBeUndefined();
}));

test("late doses require an exact-date verification and a confirmed miss requires a new course", () => fixture(async (db, staff, resident) => {
  const today = localDay();
  const started = offsetDays(today, -3);
  const firstMissing = offsetDays(today, -2);
  const secondMissing = offsetDays(today, -1);
  await act(db, staff, "create-patient", { ...person, confirmed: true, diagnosis: "tb_so" });
  const caseId = Number((await db.prepare("SELECT id FROM care_cases WHERE nik = ? AND kind = 'patient'").get(person.nik))?.id);
  await act(db, staff, "configure-treatment", { caseId, code: "900018002", startDate: offsetDays(today, -1) });
  await act(db, resident, "activate-treatment", { caseId, kind: "patient", code: "900018002" });
  await act(db, resident, "log-dose", { caseId, date: today, taken: true });
  const course = await db.prepare("SELECT id,first_dose_on,start_date,end_date FROM treatment_courses WHERE case_id = ?").get(caseId);
  expect(course).toMatchObject({ first_dose_on: today, start_date: today, end_date: offsetDays(today, 179) });
  const courseId = Number(course?.id);
  await db.prepare("UPDATE treatment_courses SET first_dose_on = ?, start_date = ?, end_date = ? WHERE id = ?")
    .run(started, started, offsetDays(started, 179), courseId);
  await db.prepare("INSERT INTO course_doses (course_id,date) VALUES (?,?)").run(courseId, started);
  await expect(act(db, resident, "log-dose", { caseId, date: firstMissing, taken: true })).rejects.toMatchObject({ status: 409 });
  await act(db, staff, "record-followup", { caseId, date: firstMissing, notes: "Tervalidasi.", outcome: "verified_taken" });
  await expect(act(db, resident, "log-dose", { caseId, date: secondMissing, taken: true })).rejects.toMatchObject({ status: 409 });
  await act(db, resident, "log-dose", { caseId, date: firstMissing, taken: true });
  await act(db, staff, "pause-treatment", { caseId, courseId });
  await act(db, staff, "record-followup", { caseId, date: secondMissing, notes: "Tidak diminum.", outcome: "confirmed_missed" });
  await expect(act(db, staff, "resume-treatment", { caseId, courseId })).rejects.toMatchObject({ status: 409 });
  await expect(act(db, staff, "record-followup", { caseId, date: secondMissing, notes: "Koreksi.", outcome: "verified_taken" }))
    .rejects.toMatchObject({ status: 409 });
  await expect(act(db, staff, "update-treatment", { caseId, status: "completed" })).rejects.toMatchObject({ status: 409 });
  await act(db, staff, "create-appointment", { caseId, date: offsetDays(today, 1), time: "10:00" });
  await act(db, staff, "restart-treatment", { caseId, startDate: today });
  expect(await db.prepare("SELECT status,closed_at FROM treatment_courses WHERE id = ?").get(courseId))
    .toMatchObject({ status: "restart", closed_at: expect.any(String) });
  expect(await db.prepare("SELECT course_id,status FROM appointments WHERE case_id = ?").get(caseId))
    .toMatchObject({ course_id: courseId, status: "cancelled" });
  expect(await db.prepare("SELECT loss_to_follow_up_at FROM treatment_courses WHERE case_id = ? AND closed_at IS NULL").get(caseId))
    .toMatchObject({ loss_to_follow_up_at: null });
  await expect(act(db, resident, "log-dose", { caseId, courseId, date: today, taken: true })).rejects.toMatchObject({ status: 409 });
  await act(db, resident, "log-dose", { caseId, date: today, taken: true });
  expect(await db.prepare("SELECT count(*) AS total FROM course_doses WHERE date = ? AND course_id IN (SELECT id FROM treatment_courses WHERE case_id = ?)")
    .get(today, caseId)).toMatchObject({ total: 2 });
}));

test("TPT is ready for Staff completion after all 90 scheduled doses are logged", () => fixture(async (db, staff, resident) => {
  const today = localDay();
  await act(db, staff, "create-contact", person);
  const caseId = Number((await db.prepare("SELECT id FROM care_cases WHERE nik = ? AND kind = 'contact'").get(person.nik))?.id);
  await act(db, staff, "link-contact", { caseId });
  await act(db, staff, "configure-treatment", { caseId, code: "900018004", startDate: today });
  await act(db, resident, "activate-treatment", { caseId, kind: "contact", code: "900018004" });
  const readCourse = async () => (await workspace(db, staff)).cases.find(({ id }) => id === caseId)!;
  const pending = await readCourse();
  expect(pending).toMatchObject({ status: "pending", activated: true, firstDoseDate: null, endDate: offsetDays(today, 89) });
  const courseId = pending.courseId!;
  await act(db, resident, "log-dose", { caseId, courseId, date: today, taken: true });
  expect(await readCourse()).toMatchObject({ status: "active", firstDoseDate: today });
  const first = offsetDays(today, -89);
  const late = offsetDays(today, -1);
  await db.prepare("UPDATE treatment_courses SET first_dose_on = ?, start_date = ?, end_date = ? WHERE id = ?").run(first, first, today, courseId);
  const addDose = db.prepare("INSERT INTO course_doses (course_id,date) VALUES (?,?)");
  for (let day = first; day < late; day = offsetDays(day, 1)) await addDose.run(courseId, day);
  expect(await readCourse()).toMatchObject({ status: "restart", readyToComplete: false, overdueDates: [late] });
  await expect(act(db, staff, "update-treatment", { caseId, status: "completed" })).rejects.toMatchObject({ status: 409 });
  await act(db, staff, "record-followup", { caseId, date: late, outcome: "verified_taken", notes: "Dikonfirmasi." });
  expect(await readCourse()).toMatchObject({ status: "restart", readyToComplete: false, allowedBackfillDates: [late] });
  await act(db, resident, "log-dose", { caseId, courseId, date: late, taken: true });
  expect(await readCourse()).toMatchObject({ status: "active", readyToComplete: true, allowedBackfillDates: [] });
  await expect(act(db, resident, "update-treatment", { caseId, status: "completed" })).rejects.toMatchObject({ status: 403 });
  await act(db, staff, "update-treatment", { caseId, status: "completed" });
  expect(await readCourse()).toMatchObject({ status: "completed", completedDate: today });
  await expect(act(db, resident, "log-dose", { caseId, date: today, taken: false })).rejects.toMatchObject({ status: 409 });
}));

test("stale care forms cannot update a replacement record after Hapus", () => fixture(async (db, staff, resident) => {
  const today = localDay();
  const visitDate = offsetDays(today, 1);
  const code = "900018005";
  async function enrollAndReport() {
    await act(db, staff, "create-patient", { ...person, confirmed: true, diagnosis: "clinical" });
    const record = (await workspace(db, staff)).cases.find(({ person: candidate }) => candidate.nik === person.nik)!;
    const { id: caseId } = record;
    await act(db, staff, "configure-treatment", { caseId, code, startDate: today });
    await act(db, resident, "activate-treatment", { caseId, kind: "patient", code });
    await act(db, resident, "log-dose", { caseId, date: today, taken: true });
    await act(db, resident, "create-side-effect", { caseId, onsetDate: today, symptoms: "Pusing." });
    await act(db, staff, "create-appointment", { caseId, date: visitDate, time: "10:00" });
    const staffView = await workspace(db, staff);
    return {
      record: staffView.cases.find(({ id }) => id === caseId)!,
      visit: staffView.appointments.find(({ caseId: owner }) => owner === caseId)!,
    };
  }
  const old = await enrollAndReport();
  const caseId = old.record.id;
  const caseCreatedAt = "2020-01-01T00:00:00.000Z";
  await db.prepare("UPDATE care_cases SET created_at = ? WHERE id = ?").run(caseCreatedAt, caseId);
  await act(db, staff, "delete-case", { caseId, createdAt: caseCreatedAt });

  const replacement = await enrollAndReport();
  expect(replacement.record.id).toBe(caseId);
  expect(replacement.record.courseId).toBe(old.record.courseId);
  expect(replacement.visit.id).toBe(old.visit.id);
  expect(replacement.record.sideEffects[0].id).toBe(old.record.sideEffects[0].id);
  await expect(act(db, staff, "update-appointment", {
    caseId, caseCreatedAt, appointmentId: old.visit.id, scheduleVersion: old.visit.scheduleVersion, status: "cancelled",
  })).rejects.toMatchObject({ status: 409 });
  await expect(act(db, staff, "review-side-effect", {
    caseId, caseCreatedAt, reportId: old.record.sideEffects[0].id, submittedAt: old.record.sideEffects[0].submittedAt,
    status: "resolved",
  })).rejects.toMatchObject({ status: 409 });
  await expect(act(db, staff, "update-patient-profile", {
    caseId, caseCreatedAt, hiv: true, diabetes: false,
  })).rejects.toMatchObject({ status: 409 });
  await expect(act(db, staff, "confirm-patient-diagnosis", {
    caseId, caseCreatedAt, diagnosis: "tb_ro",
  })).rejects.toMatchObject({ status: 409 });
  const courseId = old.record.courseId;
  await expect(act(db, staff, "pause-treatment", { caseId, caseCreatedAt, courseId })).rejects.toMatchObject({ status: 409 });
  await act(db, staff, "pause-treatment", { caseId, caseCreatedAt: replacement.record.createdAt, courseId });
  await expect(act(db, staff, "resume-treatment", { caseId, caseCreatedAt, courseId })).rejects.toMatchObject({ status: 409 });
  const current = await workspace(db, staff);
  expect(current.appointments.find(({ id }) => id === replacement.visit.id)?.status).toBe("scheduled");
  const patient = current.cases.find(({ id }) => id === caseId);
  expect(patient?.sideEffects[0].status).toBe("pending");
  expect(patient).toMatchObject({ diagnosis: "clinical", status: "lost_to_follow_up", health: { hiv: null, diabetes: null } });
}));

for (const { kind, lastDoseOffset } of [{ kind: "patient", lastDoseOffset: 179 }, { kind: "contact", lastDoseOffset: 89 }] as const) {
  test(`${kind} starts on the first logged dose and switches to Mengulang at 00.00 WIB`, () => fixture(async (db, staff, resident) => {
    const today = localDay();
    const plannedStart = offsetDays(today, -2);
    const code = "900018006";
    await act(db, staff, `create-${kind}`, { ...person, confirmed: true, diagnosis: "tb_so" });
    const caseId = (await workspace(db, staff)).cases.find(({ person: owner }) => owner.nik === person.nik)!.id;
    if (kind === "contact") await act(db, staff, "link-contact", { caseId });
    await act(db, staff, "configure-treatment", { caseId, code, startDate: plannedStart });
    await act(db, resident, "activate-treatment", { caseId, kind, code });
    const read = async (now?: Date) => (await workspace(db, resident, now)).cases.find(({ id }) => id === caseId);
    const midnightAfterFirstDose = new Date(`${offsetDays(today, 1)}T00:00:00+07:00`);
    expect(await read()).toMatchObject({ status: "pending", firstDoseDate: null });
    await act(db, resident, "log-dose", { caseId, date: today, taken: true });
    expect(await read()).toMatchObject({ status: "active", firstDoseDate: today, endDate: offsetDays(today, lastDoseOffset) });
    await act(db, resident, "log-dose", { caseId, date: today, taken: false });
    expect(await read(midnightAfterFirstDose)).toMatchObject({
      status: "pending", firstDoseDate: null, startDate: plannedStart, endDate: offsetDays(plannedStart, lastDoseOffset),
      activated: true, doses: [], overdueDates: [],
    });

    await act(db, resident, "log-dose", { caseId, date: today, taken: true });
    expect(await read(midnightAfterFirstDose)).toMatchObject({ status: "active", overdueDates: [] });
    const midnightAfterMiss = new Date(`${offsetDays(today, 2)}T00:00:00+07:00`);
    expect(await read(new Date(midnightAfterMiss.getTime() - 1))).toMatchObject({ status: "active", overdueDates: [] });
    expect(await read(midnightAfterMiss)).toMatchObject({ status: "restart", overdueDates: [offsetDays(today, 1)] });
  }));
}

test("conversion archives the TPT status that applied when the positive result paused tracking", () => fixture(async (db, staff, resident) => {
  const today = localDay();
  const firstDose = offsetDays(today, -2);
  const code = "900018007";
  await act(db, staff, "create-contact", person);
  const contact = (await workspace(db, staff)).cases.find(({ person: owner }) => owner.nik === person.nik)!;
  const caseId = contact.id;
  await act(db, staff, "link-contact", { caseId });
  await act(db, staff, "configure-treatment", { caseId, code, startDate: today });
  await act(db, resident, "activate-treatment", { caseId, kind: "contact", code });
  await act(db, resident, "log-dose", { caseId, date: today, taken: true });
  await db.prepare("UPDATE treatment_courses SET first_dose_on = ?, start_date = ? WHERE id = ?").run(firstDose, firstDose, contact.courseId);
  await db.prepare("INSERT INTO course_doses (course_id,date) VALUES (?,?)").run(contact.courseId, firstDose);
  const read = async () => (await workspace(db, staff)).cases.find(({ id }) => id === caseId);
  expect(await read()).toMatchObject({ status: "restart", overdueDates: [offsetDays(today, -1)] });
  await act(db, staff, "update-contact", { caseId, assessment: "positive" });
  await act(db, staff, "convert-contact", { caseId, diagnosis: "tb_so" });
  expect(await read()).toMatchObject({ converted: true, courseHistory: [{ status: "restart", firstDoseDate: firstDose }] });
}));

test("clearing the first dose preserves schedules written by the rollback version", () => fixture(async (db, staff, resident) => {
  const today = localDay();
  const plannedStart = offsetDays(today, -2);
  const plannedEnd = offsetDays(plannedStart, 179);
  const code = "900018008";
  await act(db, staff, "create-patient", { ...person, confirmed: true, diagnosis: "tb_so" });
  const record = (await workspace(db, staff)).cases.find(({ person: owner }) => owner.nik === person.nik)!;
  const caseId = record.id;
  const courseId = record.courseId;
  await act(db, staff, "configure-treatment", { caseId, code, startDate: plannedStart });
  await act(db, resident, "activate-treatment", { caseId, kind: "patient", code });
  const clearSavedPlan = db.prepare("UPDATE treatment_courses SET planned_start_date = NULL, planned_end_date = NULL WHERE id = ?");
  const read = async () => (await workspace(db, resident)).cases.find(({ id }) => id === caseId);
  await clearSavedPlan.run(courseId);
  await act(db, resident, "log-dose", { caseId, date: today, taken: true });
  await act(db, resident, "log-dose", { caseId, date: today, taken: false });
  expect(await read()).toMatchObject({ status: "pending", startDate: plannedStart, endDate: plannedEnd });

  const revisedStart = offsetDays(today, -1);
  const revisedEnd = offsetDays(revisedStart, 179);
  await db.prepare("UPDATE treatment_courses SET start_date = ?, end_date = ? WHERE id = ?").run(revisedStart, revisedEnd, courseId);
  await act(db, resident, "log-dose", { caseId, date: today, taken: true });
  await act(db, resident, "log-dose", { caseId, date: today, taken: false });
  expect(await read()).toMatchObject({ status: "pending", startDate: revisedStart, endDate: revisedEnd });

  await act(db, resident, "log-dose", { caseId, date: today, taken: true });
  await clearSavedPlan.run(courseId);
  await act(db, resident, "log-dose", { caseId, date: today, taken: false });
  expect(await read()).toMatchObject({ status: "pending", startDate: today, endDate: offsetDays(today, 179), activated: true });
  await act(db, resident, "log-dose", { caseId, date: today, taken: true });
  expect(await read()).toMatchObject({ status: "active", firstDoseDate: today });
}));

test("clinical enrollment, typed screening results, and patient profile stay separate", () => fixture(async (db, staff, resident) => {
  const answers = Object.fromEntries(questions.map(({ id }) => [id, false]));
  await act(db, resident, "submit-screening", { consent: true, answers });
  const screeningId = Number((await db.prepare("SELECT id FROM screenings WHERE user_id = ?").get(resident.id))?.id);
  await act(db, staff, "update-screening", { screeningId, status: "pending" });
  await expect(act(db, staff, "convert-screening", { screeningId })).rejects.toMatchObject({ status: 409 });
  await act(db, staff, "convert-screening", { screeningId, diagnosis: "clinical" });
  const patient = await db.prepare("SELECT id,diagnosis,date_of_birth FROM care_cases WHERE user_id = ?").get(resident.id);
  expect(patient).toMatchObject({ diagnosis: "clinical", date_of_birth: person.dateOfBirth });
  const caseId = Number(patient?.id);
  expect(await db.prepare("SELECT status FROM screenings WHERE id = ?").get(screeningId)).toMatchObject({ status: "pending" });
  const today = localDay();
  await act(db, staff, "configure-treatment", { caseId, code: "900018009", startDate: today });
  const schedule = db.prepare("SELECT id,start_date,end_date,first_dose_on FROM treatment_courses WHERE case_id = ?");
  const beforeDiagnosis = await schedule.get(caseId);

  await expect(act(db, staff, "confirm-patient-diagnosis", { caseId, screeningId, diagnosis: "tb_ro" })).rejects.toMatchObject({ status: 409 });
  await expect(act(db, staff, "confirm-patient-diagnosis", { caseId, diagnosis: "tb_ro" })).rejects.toMatchObject({ status: 409 });
  await act(db, staff, "update-screening", { screeningId, status: "positive_ro" });
  expect(await db.prepare("SELECT diagnosis FROM care_cases WHERE id = ?").get(caseId)).toMatchObject({ diagnosis: "clinical" });
  await expect(act(db, staff, "confirm-patient-diagnosis", { caseId, screeningId, diagnosis: "tb_so" })).rejects.toMatchObject({ status: 409 });
  await act(db, resident, "submit-screening", { consent: true, answers });
  const unrelatedScreening = Number((await db.prepare("SELECT MAX(id) AS id FROM screenings WHERE user_id = ?").get(resident.id))?.id);
  await act(db, staff, "update-screening", { screeningId: unrelatedScreening, status: "positive_ro" });
  await expect(act(db, staff, "confirm-patient-diagnosis", { caseId, screeningId: unrelatedScreening, diagnosis: "tb_ro" }))
    .rejects.toMatchObject({ status: 409 });
  await expect(act(db, resident, "confirm-patient-diagnosis", { caseId, screeningId, diagnosis: "tb_ro" })).rejects.toMatchObject({ status: 403 });
  await act(db, staff, "confirm-patient-diagnosis", { caseId, screeningId, diagnosis: "tb_ro" });
  expect(await schedule.get(caseId)).toEqual(beforeDiagnosis);
  expect(await db.prepare("SELECT status,positive_subtype,converted_case_id FROM screenings WHERE id = ?").get(screeningId))
    .toMatchObject({ status: "positive", positive_subtype: "tb_ro", converted_case_id: caseId });

  await act(db, staff, "update-screening", { screeningId, status: "positive_so" });
  expect(await db.prepare("SELECT diagnosis FROM care_cases WHERE id = ?").get(caseId)).toMatchObject({ diagnosis: "tb_ro" });
  await expect(act(db, staff, "confirm-patient-diagnosis", { caseId, diagnosis: "tb_so" })).rejects.toMatchObject({ status: 409 });
  await act(db, staff, "update-screening", { screeningId: unrelatedScreening, status: "positive_so" });
  await expect(act(db, staff, "confirm-patient-diagnosis", { caseId, screeningId: unrelatedScreening, diagnosis: "tb_so" }))
    .rejects.toMatchObject({ status: 409 });
  await act(db, staff, "confirm-patient-diagnosis", { caseId, screeningId, diagnosis: "tb_so" });
  expect(await schedule.get(caseId)).toEqual(beforeDiagnosis);

  await act(db, staff, "update-patient-profile", { caseId, hiv: false, diabetes: true });
  await act(db, staff, "update-patient-profile", { caseId, dateOfBirth: null, diabetes: null });
  expect(await db.prepare("SELECT diagnosis,date_of_birth,hiv,diabetes FROM care_cases WHERE id = ?").get(caseId))
    .toMatchObject({ diagnosis: "tb_so", date_of_birth: null, hiv: 0, diabetes: null });
}));

test("an older writer's negative result prevents enrollment from a stale subtype", () => fixture(async (db, staff, resident) => {
  const answers = Object.fromEntries(questions.map(({ id }) => [id, false]));
  await act(db, resident, "submit-screening", { consent: true, answers });
  const screeningId = Number((await db.prepare("SELECT id FROM screenings WHERE user_id = ?").get(resident.id))?.id);
  await act(db, staff, "update-screening", { screeningId, status: "positive_ro" });
  await db.prepare("UPDATE screenings SET status = 'negative' WHERE id = ?").run(screeningId);
  await expect(act(db, staff, "convert-screening", { screeningId })).rejects.toMatchObject({ status: 409 });
  await expect(act(db, staff, "convert-screening", { screeningId, diagnosis: "clinical" })).rejects.toMatchObject({ status: 409 });
  expect(await db.prepare("SELECT id FROM care_cases WHERE user_id = ?").get(resident.id)).toBeUndefined();
}));

test("resuming a paused OAT course requires verification of every elapsed unrecorded dose", () => fixture(async (db, staff, resident) => {
  const today = localDay();
  const first = offsetDays(today, -3);
  const missed = [offsetDays(today, -2), offsetDays(today, -1)];
  const code = "900018010";
  await act(db, staff, "create-patient", { ...person, confirmed: true, diagnosis: "tb_so" });
  const care = (await workspace(db, staff)).cases.find(({ person: owner }) => owner.nik === person.nik)!;
  const { id: caseId, courseId } = care;
  await expect(act(db, staff, "pause-treatment", { caseId, courseId })).rejects.toMatchObject({ status: 409 });
  await act(db, staff, "configure-treatment", { caseId, code, startDate: today });
  await act(db, resident, "activate-treatment", { caseId, kind: "patient", code });
  await db.prepare("UPDATE treatment_courses SET first_dose_on = ?, end_date = NULL, status = 'active' WHERE id = ?").run(first, courseId);
  await expect(act(db, staff, "pause-treatment", { caseId, courseId })).rejects.toMatchObject({ status: 409 });
  await db.prepare("UPDATE treatment_courses SET first_dose_on = ?, start_date = ?, end_date = ?, status = 'active' WHERE id = ?")
    .run(first, first, offsetDays(first, 179), courseId);
  await db.prepare("INSERT INTO course_doses (course_id,date) VALUES (?,?)").run(courseId, first);
  await act(db, staff, "create-appointment", { caseId, date: offsetDays(today, 1), time: "09:00" });
  await expect(act(db, resident, "pause-treatment", { caseId, courseId })).rejects.toMatchObject({ status: 403 });
  await act(db, staff, "pause-treatment", { caseId, courseId });
  const atMorning = new Date(today + "T08:00:00+07:00");
  const paused = await workspace(db, resident, atMorning);
  expect(paused.cases.find(({ id }) => id === caseId)).toMatchObject({ status: "lost_to_follow_up", courseId, firstDoseDate: first });
  expect(paused.reminders.filter((reminder) => reminder.caseId === caseId).map(({ kind }) => kind)).toEqual(["appointment"]);
  await expect(act(db, resident, "log-dose", { caseId, courseId, date: today, taken: true })).rejects.toMatchObject({ status: 409 });
  await act(db, staff, "record-followup", { caseId, courseId, date: missed[0], notes: "Dikonfirmasi.", outcome: "verified_taken" });
  await expect(act(db, resident, "log-dose", { caseId, courseId, date: missed[0], taken: true })).rejects.toMatchObject({ status: 409 });
  await expect(act(db, staff, "resume-treatment", { caseId, courseId })).rejects.toMatchObject({ status: 409 });
  await act(db, staff, "record-followup", { caseId, courseId, date: missed[1], notes: "Dikonfirmasi.", outcome: "verified_taken" });
  await act(db, staff, "resume-treatment", { caseId, courseId });
  const resumed = (await workspace(db, resident)).cases.find(({ id }) => id === caseId);
  expect(resumed).toMatchObject({ status: "restart", courseId, firstDoseDate: first });
  expect(resumed?.allowedBackfillDates.toSorted()).toEqual(missed);
  for (const date of missed) await act(db, resident, "log-dose", { caseId, courseId, date, taken: true });
  expect((await workspace(db, resident)).cases.find(({ id }) => id === caseId))
    .toMatchObject({ status: "active", courseId, firstDoseDate: first, overdueDates: [] });
  await db.prepare("UPDATE treatment_courses SET status = 'completed', completed_on = ? WHERE id = ?").run(today, courseId);
  await expect(act(db, staff, "pause-treatment", { caseId, courseId })).rejects.toMatchObject({ status: 409 });
}));
