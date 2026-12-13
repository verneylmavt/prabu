import { ActionError } from "./action-validation";
import { looksLikeDay, offsetDays } from "./calendar";
import type { PatientDiagnosis, Person, TreatmentStatus, User } from "./contracts";
import type { Database } from "./database-driver";
import { personFields } from "./workspace";

export type CareRecord = Person & {
  id: number;
  userId: number | null;
  kind: "patient" | "contact";
  status: Exclude<TreatmentStatus, "lost_to_follow_up">;
  diagnosis: PatientDiagnosis | null;
  assessment: string;
  code: string | null;
  sourceCaseId: number | null;
  convertedCaseId: number | null;
  convertedAt: string | null;
  createdAt: string;
  courseId: number | null;
  startDate: string | null;
  endDate: string | null;
  plannedStartDate: string | null;
  plannedEndDate: string | null;
  activatedOn: string | null;
  firstDoseOn: string | null;
  lossToFollowUpAt: string | null;
};

type DoseOutcome = "verified_taken" | "confirmed_missed";

export async function careRecord(db: Database, caseId: number): Promise<CareRecord> {
  const record = await db.prepare(`
    SELECT c.id,c.user_id AS userId,c.kind,c.diagnosis,c.assessment,c.code,c.source_case_id AS sourceCaseId,
      c.converted_case_id AS convertedCaseId,c.converted_at AS convertedAt,c.created_at AS createdAt,${personFields("c")},
      COALESCE(t.status,c.status) AS status,t.id AS courseId,t.start_date AS startDate,t.end_date AS endDate,
      t.planned_start_date AS plannedStartDate,t.planned_end_date AS plannedEndDate,
      t.activated_on AS activatedOn,t.first_dose_on AS firstDoseOn,t.loss_to_follow_up_at AS lossToFollowUpAt
    FROM care_cases c LEFT JOIN treatment_courses t ON t.case_id = c.id AND t.closed_at IS NULL
    WHERE c.id = ? AND c.archived_at IS NULL
  `).get(caseId) as unknown as CareRecord | undefined;
  if (!record) throw new ActionError("Rekam perawatan tidak ditemukan.", 404);
  return record;
}

export function canManageTreatment(record: CareRecord) {
  if (record.convertedAt || record.convertedCaseId) throw new ActionError("Kontak ini sudah terdaftar sebagai pasien.", 409);
}

export function canTrackMedication(record: CareRecord) {
  canManageTreatment(record);
  if (record.kind === "contact" && record.assessment === "positive") {
    throw new ActionError("Hubungi Puskesmas untuk tindak lanjut hasil pemeriksaan positif.", 409);
  }
}

function endOfCourse(kind: CareRecord["kind"], startDate: string) {
  const endDate = offsetDays(startDate, kind === "patient" ? 179 : 89);
  if (!looksLikeDay(endDate)) throw new ActionError("Tanggal mulai perawatan tidak valid.");
  return endDate;
}

export async function newCourse(db: Database, caseId: number, schedule?: {
  startDate: string;
  endDate: string;
  activatedOn: string | null;
  notes: string | null;
}) {
  const startDate = schedule?.startDate ?? null;
  const endDate = schedule?.endDate ?? null;
  return await db.prepare(`
    INSERT INTO treatment_courses (case_id,start_date,end_date,planned_start_date,planned_end_date,activated_on,treatment_notes,created_at)
    VALUES (?,?,?,?,?,?,?,?)
  `).run(caseId, startDate, endDate, startDate, endDate, schedule?.activatedOn ?? null,
    schedule?.notes ?? "", new Date().toISOString());
}

export async function configureCourse(db: Database, record: CareRecord, code: string, startDate: string, notes: string | null) {
  canTrackMedication(record);
  if (!record.courseId || record.status === "completed") throw new ActionError("Perawatan ini sudah selesai.", 409);
  if (record.firstDoseOn && startDate !== record.startDate) {
    throw new ActionError("Tanggal dosis pertama tidak dapat diubah setelah perawatan dimulai.", 409);
  }
  if (await db.prepare("SELECT 1 FROM care_cases WHERE code = ? AND id <> ?").get(code, record.id)) {
    throw new ActionError("Nomor obat sudah digunakan untuk rekam perawatan lain.", 409);
  }
  const endDate = record.firstDoseOn ? record.endDate : endOfCourse(record.kind, startDate);
  await db.prepare(`
    UPDATE treatment_courses SET start_date = ?, end_date = ?,
      planned_start_date = CASE WHEN first_dose_on IS NULL THEN ? ELSE planned_start_date END,
      planned_end_date = CASE WHEN first_dose_on IS NULL THEN ? ELSE planned_end_date END,
      treatment_notes = COALESCE(?, treatment_notes) WHERE id = ?
  `).run(startDate, endDate, startDate, endDate, notes, record.courseId);
  await db.prepare(`
    UPDATE care_cases SET code = ?, start_date = ?, end_date = ?, treatment_notes = COALESCE(?, treatment_notes) WHERE id = ?
  `).run(code, startDate, endDate, notes, record.id);
}

export async function activateCourse(db: Database, record: CareRecord, user: User, today: string) {
  canTrackMedication(record);
  if (record.status === "completed") throw new ActionError("Perawatan ini sudah selesai.", 409);
  if (record.activatedOn && record.userId === user.id) return;
  if (!record.courseId || !record.startDate || !record.endDate || today < record.startDate
      || (record.firstDoseOn && today > record.endDate)) {
    throw new ActionError("Kalender belum tersedia untuk tanggal ini. Hubungi Puskesmas.", 409);
  }
  await db.prepare("UPDATE treatment_courses SET activated_on = COALESCE(activated_on, ?) WHERE id = ?").run(today, record.courseId);
  await db.prepare("UPDATE care_cases SET user_id = ?, email = ?, activated_on = COALESCE(activated_on, ?) WHERE id = ?")
    .run(user.id, user.email, today, record.id);
}

async function verification(db: Database, courseId: number, date: string) {
  return await db.prepare("SELECT outcome FROM dose_verifications WHERE course_id = ? AND date = ?").get(courseId, date);
}

async function hasConfirmedMiss(db: Database, courseId: number) {
  return Boolean(await db.prepare("SELECT 1 FROM dose_verifications WHERE course_id = ? AND outcome = 'confirmed_missed' LIMIT 1").get(courseId));
}

async function allDosesLogged(db: Database, courseId: number, startDate: string, endDate: string) {
  if (endDate < startDate) return true;
  const row = await db.prepare(`
    SELECT COUNT(*) AS count FROM course_doses WHERE course_id = ? AND date BETWEEN ? AND ?
  `).get(courseId, startDate, endDate);
  const expected = (Date.parse(endDate) - Date.parse(startDate)) / 86_400_000 + 1;
  return Number(row?.count) === expected;
}

async function allDueDosesAccountedFor(db: Database, courseId: number, startDate: string, endDate: string) {
  if (endDate < startDate) return true;
  const row = await db.prepare(`
    SELECT COUNT(*) AS count FROM (
      SELECT date FROM course_doses WHERE course_id = ? AND date BETWEEN ? AND ?
      UNION
      SELECT date FROM dose_verifications WHERE course_id = ? AND outcome = 'verified_taken' AND date BETWEEN ? AND ?
    )
  `).get(courseId, startDate, endDate, courseId, startDate, endDate);
  return Number(row?.count) === (Date.parse(endDate) - Date.parse(startDate)) / 86_400_000 + 1;
}

async function refreshRunningCourse(db: Database, caseId: number, courseId: number, firstDate: string, endDate: string, today: string) {
  const priorDay = offsetDays(today, -1);
  const dueThrough = priorDay < endDate ? priorDay : endDate;
  const status = await hasConfirmedMiss(db, courseId) || !await allDosesLogged(db, courseId, firstDate, dueThrough)
    ? "restart"
    : "active";
  await db.prepare("UPDATE treatment_courses SET status = ? WHERE id = ?").run(status, courseId);
  await db.prepare("UPDATE care_cases SET status = ? WHERE id = ?").run(status, caseId);
}

export async function pauseCourse(db: Database, record: CareRecord, today: string) {
  if (record.courseId && record.firstDoseOn && record.endDate && record.status !== "completed") {
    await refreshRunningCourse(db, record.id, record.courseId, record.firstDoseOn, record.endDate, today);
  }
}

export async function pauseTreatment(db: Database, record: CareRecord) {
  if (record.kind !== "patient" || !record.courseId || !record.firstDoseOn || !record.endDate || record.status === "completed") {
    throw new ActionError("Hanya pengobatan pasien yang sudah berjalan dapat ditandai Loss to follow up.", 409);
  }
  if (!record.lossToFollowUpAt) {
    await db.prepare("UPDATE treatment_courses SET loss_to_follow_up_at = ? WHERE id = ?")
      .run(new Date().toISOString(), record.courseId);
  }
}

export async function resumeTreatment(db: Database, record: CareRecord, today: string) {
  const { courseId, firstDoseOn, endDate } = record;
  if (record.kind !== "patient" || !courseId || !firstDoseOn || !endDate || !record.lossToFollowUpAt || record.status === "completed") {
    throw new ActionError("Pengobatan pasien ini tidak berstatus Loss to follow up.", 409);
  }
  if (await hasConfirmedMiss(db, courseId)) {
    throw new ActionError("Pengobatan baru diperlukan karena ada dosis yang dikonfirmasi terlewat.", 409);
  }
  const dueThrough = today <= endDate ? offsetDays(today, -1) : endDate;
  if (!await allDueDosesAccountedFor(db, courseId, firstDoseOn, dueThrough)) {
    throw new ActionError("Verifikasi semua dosis yang belum tercatat sebelum melanjutkan pengobatan.", 409);
  }
  await db.prepare("UPDATE treatment_courses SET loss_to_follow_up_at = NULL WHERE id = ?").run(courseId);
  await refreshRunningCourse(db, record.id, courseId, firstDoseOn, endDate, today);
}

async function hasCourseActivity(db: Database, courseId: number) {
  return Boolean(await db.prepare(`
    SELECT 1 FROM course_doses WHERE course_id = ?
    UNION ALL SELECT 1 FROM dose_verifications WHERE course_id = ?
    UNION ALL SELECT 1 FROM followups WHERE course_id = ?
    UNION ALL SELECT 1 FROM side_effect_reports WHERE course_id = ?
    UNION ALL SELECT 1 FROM medication_videos WHERE course_id = ?
    LIMIT 1
  `).get(courseId, courseId, courseId, courseId, courseId));
}

export async function logDose(db: Database, record: CareRecord, date: string, taken: boolean, today: string) {
  canTrackMedication(record);
  if (record.lossToFollowUpAt) throw new ActionError("Hubungi Puskesmas untuk melanjutkan dan mencatat dosis.", 409);
  const { id: caseId, courseId, startDate, endDate, firstDoseOn } = record;
  if (!courseId || !record.activatedOn || !startDate || !endDate || record.status === "completed") {
    throw new ActionError("Kalender obat belum aktif atau perawatan sudah selesai.", 409);
  }
  if (date < startDate || date > today || (firstDoseOn && date > endDate)) {
    throw new ActionError("Tanggal di luar hari perawatan yang bisa dicatat.");
  }
  if (date !== today) {
    if (!taken || !firstDoseOn) throw new ActionError("Hanya dosis hari ini yang dapat diubah.", 409);
    if (await db.prepare("SELECT 1 FROM course_doses WHERE course_id = ? AND date = ?").get(courseId, date)) return;
    if ((await verification(db, courseId, date))?.outcome !== "verified_taken") {
      throw new ActionError("Petugas perlu memverifikasi dosis pada tanggal ini terlebih dahulu.", 409);
    }
  }
  if (!firstDoseOn && !taken) return;

  const actualStart = firstDoseOn ?? date;
  const actualEnd = firstDoseOn ? endDate : endOfCourse(record.kind, date);
  if (!firstDoseOn) {
    await db.prepare(`
      UPDATE treatment_courses SET planned_start_date = ?, planned_end_date = ?, first_dose_on = ?, start_date = ?, end_date = ?
      WHERE id = ?
    `).run(startDate, endDate, actualStart, actualStart, actualEnd, courseId);
    await db.prepare("UPDATE care_cases SET start_date = ?, end_date = ? WHERE id = ?").run(actualStart, actualEnd, caseId);
  }
  if (taken) {
    await db.prepare("INSERT OR IGNORE INTO course_doses (course_id,date) VALUES (?,?)").run(courseId, date);
    await db.prepare("INSERT OR IGNORE INTO doses (case_id,date,course_id) VALUES (?,?,?)").run(caseId, date, courseId);
  } else {
    await db.prepare("DELETE FROM course_doses WHERE course_id = ? AND date = ?").run(courseId, date);
    await db.prepare("DELETE FROM doses WHERE case_id = ? AND date = ? AND (course_id IS NULL OR course_id = ?)")
      .run(caseId, date, courseId);
    if (date === firstDoseOn && !await hasCourseActivity(db, courseId)) {
      const plannedStartDate = record.plannedStartDate ?? startDate;
      const plannedEndDate = record.plannedEndDate ?? endDate;
      await db.prepare(`
        UPDATE treatment_courses SET status = 'pending', first_dose_on = NULL, start_date = ?, end_date = ?,
          planned_start_date = ?, planned_end_date = ? WHERE id = ?
      `).run(plannedStartDate, plannedEndDate, plannedStartDate, plannedEndDate, courseId);
      await db.prepare("UPDATE care_cases SET status = 'pending', start_date = ?, end_date = ? WHERE id = ?")
        .run(plannedStartDate, plannedEndDate, caseId);
      return;
    }
  }
  await refreshRunningCourse(db, caseId, courseId, actualStart, actualEnd, today);
}

export async function recordDoseVerification(
  db: Database, record: CareRecord, date: string, outcome: DoseOutcome, notes: string, staffId: number, today: string,
) {
  canTrackMedication(record);
  const { courseId, firstDoseOn, endDate } = record;
  if (!courseId || !firstDoseOn || !endDate || date >= today || date < firstDoseOn || date > endDate) {
    throw new ActionError("Tanggal tindak lanjut harus merupakan hari pengobatan yang sudah lewat.");
  }
  if (record.status === "completed") throw new ActionError("Perawatan ini sudah selesai.", 409);
  if ((await verification(db, courseId, date))?.outcome === "confirmed_missed" && outcome === "verified_taken") {
    throw new ActionError("Dosis yang tercatat terlewat memerlukan pengobatan baru.", 409);
  }
  if (await db.prepare("SELECT 1 FROM course_doses WHERE course_id = ? AND date = ?").get(courseId, date)) {
    throw new ActionError("Dosis ini sudah tercatat di kalender.", 409);
  }
  const now = new Date().toISOString();
  await db.prepare(`
    INSERT INTO dose_verifications (course_id,date,outcome,notes,verified_at,verified_by) VALUES (?,?,?,?,?,?)
    ON CONFLICT(course_id,date) DO UPDATE SET outcome = excluded.outcome, notes = excluded.notes,
      verified_at = excluded.verified_at, verified_by = excluded.verified_by
  `).run(courseId, date, outcome, notes, now, staffId);
  await db.prepare("INSERT INTO followups (case_id,course_id,date,notes,recorded_at) VALUES (?,?,?,?,?)")
    .run(record.id, courseId, date, notes, now);
  await refreshRunningCourse(db, record.id, courseId, firstDoseOn, endDate, today);
}

export async function finishCourse(db: Database, record: CareRecord, today: string, notes: string | null) {
  canTrackMedication(record);
  if (record.status === "completed") return;
  if (record.lossToFollowUpAt) throw new ActionError("Lanjutkan pengobatan sebelum menandai perawatan Tuntas.", 409);
  const { courseId, firstDoseOn, endDate } = record;
  if (!courseId || !firstDoseOn || !endDate || today < endDate || await hasConfirmedMiss(db, courseId)
      || !await allDosesLogged(db, courseId, firstDoseOn, endDate)) {
    throw new ActionError("Catat semua dosis terjadwal sebelum menandai perawatan Tuntas.", 409);
  }
  await db.prepare(`
    UPDATE treatment_courses SET status = 'completed', completed_on = ?, treatment_notes = COALESCE(?, treatment_notes)
    WHERE id = ?
  `).run(today, notes, courseId);
  await db.prepare(`
    UPDATE care_cases SET status = 'completed', completed_on = ?, treatment_notes = COALESCE(?, treatment_notes) WHERE id = ?
  `).run(today, notes, record.id);
}

export async function restartCourse(db: Database, record: CareRecord, startDate: string, today: string, notes: string | null) {
  canTrackMedication(record);
  if (!record.courseId || !record.code || !await hasConfirmedMiss(db, record.courseId)) {
    throw new ActionError("Konfirmasikan dosis yang terlewat sebelum memulai pengobatan baru.", 409);
  }
  if (startDate < today) throw new ActionError("Jadwal baru harus pada hari ini atau setelahnya.");
  const endDate = endOfCourse(record.kind, startDate);
  await db.prepare("UPDATE treatment_courses SET status = 'restart', closed_at = ? WHERE id = ?")
    .run(new Date().toISOString(), record.courseId);
  await db.prepare("UPDATE appointments SET status = 'cancelled' WHERE course_id = ? AND date >= ? AND status = 'scheduled'")
    .run(record.courseId, today);
  await newCourse(db, record.id, { startDate, endDate, activatedOn: record.activatedOn, notes });
  await db.prepare(`
    UPDATE care_cases SET status = 'pending', start_date = ?, end_date = ?, completed_on = NULL, treatment_notes = ? WHERE id = ?
  `).run(startDate, endDate, notes ?? "", record.id);
}

export async function deleteCase(db: Database, caseId: number) {
  const now = new Date().toISOString();
  await db.prepare(`
    INSERT OR IGNORE INTO pending_video_deletions (object_key,queued_at,byte_size,not_before)
    SELECT object_key, ?, byte_size,
      CASE WHEN uploaded_at IS NULL THEN strftime('%Y-%m-%dT%H:%M:%fZ', created_at, '+10 minutes') END
    FROM medication_videos WHERE case_id = ?
  `).run(now, caseId);
  await db.prepare(`
    DELETE FROM read_reminders WHERE reminder_id LIKE ? OR reminder_id LIKE ? OR reminder_id LIKE ?
  `).run(`dose-${caseId}-%`, `overdue-${caseId}-%`, `appointment-${caseId}-%`);
  await db.prepare("UPDATE screenings SET converted_case_id = NULL WHERE converted_case_id = ?").run(caseId);
  await db.prepare("UPDATE care_cases SET source_case_id = NULL WHERE source_case_id = ?").run(caseId);
  await db.prepare(`
    UPDATE care_cases SET converted_case_id = NULL, converted_at = COALESCE(converted_at, ?) WHERE converted_case_id = ?
  `).run(now, caseId);
  await db.prepare("DELETE FROM appointments WHERE case_id = ?").run(caseId);
  await db.prepare("DELETE FROM followups WHERE case_id = ?").run(caseId);
  await db.prepare("DELETE FROM side_effect_reports WHERE case_id = ?").run(caseId);
  await db.prepare("DELETE FROM medication_videos WHERE case_id = ?").run(caseId);
  await db.prepare("DELETE FROM doses WHERE case_id = ?").run(caseId);
  await db.prepare("DELETE FROM course_doses WHERE course_id IN (SELECT id FROM treatment_courses WHERE case_id = ?)").run(caseId);
  await db.prepare("DELETE FROM dose_verifications WHERE course_id IN (SELECT id FROM treatment_courses WHERE case_id = ?)").run(caseId);
  await db.prepare("DELETE FROM treatment_courses WHERE case_id = ?").run(caseId);
  await db.prepare("DELETE FROM care_cases WHERE id = ?").run(caseId);
}
