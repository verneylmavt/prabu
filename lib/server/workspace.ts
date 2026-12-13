import type { Database } from "./database-driver";
import { ageGroupOn, legacyQuestions, localDay, offsetDays, questions, versionTwoQuestions, villages } from "./calendar";
import type { Appointment, CareCase, CourseHistory, Followup, MedicationVideo, Person, Screening, SideEffectReport, User, Workspace } from "./contracts";
import { demoEnabled } from "./database";
import { sessionHash } from "./credentials";
import { medicationVideoEnabled } from "./medication-video";
import { recoveryEnabled } from "./recovery";
import { upcomingCareReminders } from "./reminders";

export const personFields = (table: string) =>
  `${table}.name, ${table}.nik, ${table}.gender, ${table}.phone, ${table}.address, ${table}.village_id AS villageId, ${table}.email`;

function toPerson(row: Person): Person {
  const { name, nik, gender, phone, address, villageId, email } = row;
  return { name, nik, gender, phone, address, villageId, email };
}

export async function sessionUser(db: Database, token?: string): Promise<User | null> {
  if (!token) return null;
  return (await db.prepare(`
    SELECT u.id,u.role,u.weight,u.height,u.date_of_birth AS dateOfBirth,${personFields("u")}
    FROM sessions s JOIN users u ON u.id = s.user_id
    WHERE s.token_hash = ? AND s.expires_at > ?
  `).get(sessionHash(token), Date.now()) as unknown as User | undefined) ?? null;
}

function recordScope(user: User, owner: string, village: string): [string, ...Array<string | number>] {
  switch (user.role) {
    case "resident": return [`AND ${owner} = ?`, user.id];
    case "kader": return [`AND ${village} = ?`, user.villageId];
    case "staff": return [""];
  }
}

type ScreeningRow = Pick<Screening, "id" | "submittedAt" | "notes" | "convertedCaseId" | "questionnaireVersion">
  & Person & {
    status: Exclude<Screening["status"], "positive_so" | "positive_ro">;
    positiveSubtype: "tb_so" | "tb_ro" | null;
    dateOfBirth: string | null;
    answers: string;
    details: string;
  };

type CaseRow = Pick<CareCase, "id" | "kind" | "status" | "assessment" | "notes" | "sourceCaseId" | "convertedCaseId" | "code" | "createdAt" | "diagnosis">
  & Person & { convertedAt: string | null; userId: number | null; dateOfBirth: string | null; hiv?: number | null; diabetes?: number | null };

type CourseRow = Pick<CourseHistory, "id" | "startDate" | "endDate" | "firstDoseDate" | "status">
  & { caseId: number; closedAt: string | null; activatedOn: string | null; completedDate: string | null; treatmentNotes: string;
    lossToFollowUpAt: string | null };

type VerifiedDose = { courseId: number; date: string; outcome: NonNullable<Followup["outcome"]>; notes: string; recordedAt: string };

const questionnaireQuestions = { 1: legacyQuestions, 2: versionTwoQuestions, 3: questions };
const staffAndResidentQuestionIds = new Set(["hiv", "diabetes"]);

function canSeeScreeningQuestion(id: string, role: User["role"] | undefined) {
  return role !== "kader" || !staffAndResidentQuestionIds.has(id);
}

function screeningAnswersFor<T>(raw: string, role: User["role"]): Record<string, T> {
  const stored = JSON.parse(raw) as Record<string, T>;
  if (role !== "kader") return stored;
  return Object.fromEntries(Object.entries(stored).filter(([id]) => canSeeScreeningQuestion(id, role)));
}

async function listScreenings(db: Database, user: User): Promise<Screening[]> {
  const [scope, ...values] = recordScope(user, "s.user_id", "u.village_id");
  const rows = await db.prepare(`
    SELECT s.id,s.status,s.positive_subtype AS positiveSubtype,s.answers,s.details,s.questionnaire_version AS questionnaireVersion,u.date_of_birth AS dateOfBirth,
      s.submitted_at AS submittedAt,s.notes,s.converted_case_id AS convertedCaseId,${personFields("u")}
    FROM screenings s JOIN users u ON u.id = s.user_id
    WHERE s.archived_at IS NULL ${scope} ORDER BY s.submitted_at DESC, s.id DESC
  `).all(...values) as unknown as ScreeningRow[];

  return rows.map(({ id, status, positiveSubtype, answers, details, questionnaireVersion, submittedAt, notes, convertedCaseId, dateOfBirth, ...person }) => ({
    id, status: status === "positive" && positiveSubtype ? (positiveSubtype === "tb_so" ? "positive_so" : "positive_ro") : status,
    submittedAt, convertedCaseId, questionnaireVersion, ageGroup: ageGroupOn(dateOfBirth, localDay(new Date(submittedAt))),
    questions: (questionnaireQuestions[questionnaireVersion] ?? legacyQuestions).filter(({ id }) => canSeeScreeningQuestion(id, user.role)),
    person: toPerson(person),
    notes: user.role === "resident" ? "" : notes,
    answers: screeningAnswersFor<boolean>(answers, user.role),
    details: screeningAnswersFor<string>(details, user.role),
  }));
}

function daysWithoutDose(start: string, end: string, logged: Set<string>) {
  const dates: string[] = [];
  for (let date = start; date <= end; date = offsetDays(date, 1)) {
    if (!logged.has(date)) dates.push(date);
  }
  return dates;
}

async function listCare(db: Database, user: User, today: string, videoEnabled: boolean): Promise<{ cases: CareCase[]; appointments: Appointment[] }> {
  const [scope, ...values] = recordScope(user, "c.user_id", "c.village_id");
  const visible = `c.archived_at IS NULL ${scope}`;
  const caseHealthFields = user.role === "staff" ? "c.hiv,c.diabetes," : "";
  const rows = await db.prepare(`
    SELECT c.id,c.kind,c.status,c.assessment,c.notes,c.source_case_id AS sourceCaseId,
      c.converted_case_id AS convertedCaseId,c.converted_at AS convertedAt,c.user_id AS userId,
      c.code,c.created_at AS createdAt,c.diagnosis,COALESCE(c.date_of_birth,u.date_of_birth) AS dateOfBirth,${caseHealthFields}${personFields("c")}
    FROM care_cases c LEFT JOIN users u ON u.id = c.user_id
    WHERE ${visible} ORDER BY c.created_at DESC,c.id DESC
  `).all(...values) as unknown as CaseRow[];
  if (!rows.length) return { cases: [], appointments: [] };

  const courses = await db.prepare(`
    SELECT t.id,t.case_id AS caseId,t.start_date AS startDate,t.end_date AS endDate,t.activated_on AS activatedOn,
      t.first_dose_on AS firstDoseDate,t.completed_on AS completedDate,t.closed_at AS closedAt,t.status,t.treatment_notes AS treatmentNotes,
      t.loss_to_follow_up_at AS lossToFollowUpAt
    FROM treatment_courses t JOIN care_cases c ON c.id = t.case_id
    WHERE ${visible} ORDER BY t.id DESC
  `).all(...values) as unknown as CourseRow[];
  const doses = await db.prepare(`
    SELECT d.course_id AS courseId,d.date FROM course_doses d
    JOIN treatment_courses t ON t.id = d.course_id JOIN care_cases c ON c.id = t.case_id
    WHERE ${visible} ORDER BY d.date
  `).all(...values) as unknown as { courseId: number; date: string }[];
  const verifications = await db.prepare(`
    SELECT v.course_id AS courseId,v.date,v.outcome,v.notes,v.verified_at AS recordedAt FROM dose_verifications v
    JOIN treatment_courses t ON t.id = v.course_id JOIN care_cases c ON c.id = t.case_id
    WHERE ${visible} ORDER BY v.verified_at DESC,v.date DESC
  `).all(...values) as unknown as VerifiedDose[];
  const legacyFollowups = user.role === "resident" ? [] : await db.prepare(`
    SELECT f.case_id AS caseId,f.course_id AS courseId,f.date,f.notes,f.recorded_at AS recordedAt
    FROM followups f JOIN care_cases c ON c.id = f.case_id
    WHERE ${visible} ORDER BY f.recorded_at DESC,f.id DESC
  `).all(...values) as unknown as (Followup & { caseId: number; courseId: number | null })[];
  const appointments = await db.prepare(`
    SELECT a.id,a.case_id AS caseId,a.course_id AS courseId,a.date,a.time,a.notes,a.status,
      a.schedule_version AS scheduleVersion,a.schedule_changed_at AS scheduleChangedAt
    FROM appointments a JOIN care_cases c ON c.id = a.case_id
    WHERE ${visible} ORDER BY a.date,a.time,a.id
  `).all(...values) as unknown as Appointment[];
  const videos = videoEnabled ? await db.prepare(`
    SELECT v.id,v.date,v.course_id AS courseId
    FROM medication_videos v JOIN care_cases c ON c.id = v.case_id
    WHERE v.uploaded_at IS NOT NULL AND ${visible} ORDER BY v.date
  `).all(...values) as unknown as (Pick<MedicationVideo, "id" | "date"> & { courseId: number })[] : [];
  const reports = await db.prepare(`
    SELECT r.id,r.case_id AS caseId,r.onset_date AS onsetDate,r.symptoms,r.status,r.notes,r.submitted_at AS submittedAt
    FROM side_effect_reports r JOIN care_cases c ON c.id = r.case_id
    WHERE ${visible} ORDER BY r.submitted_at DESC,r.id DESC
  `).all(...values) as unknown as (SideEffectReport & { caseId: number })[];

  const accessibleIds = new Set(rows.map(({ id }) => id));
  const coursesByCase = Map.groupBy(courses, (course) => course.caseId);
  const dosesByCourse = Map.groupBy(doses, (dose) => dose.courseId);
  const verificationByCourse = Map.groupBy(verifications, (item) => item.courseId);
  const legacyByCase = Map.groupBy(legacyFollowups, (item) => item.caseId);
  const appointmentsByCourse = Map.groupBy(appointments, (visit) => visit.courseId);
  const videosByCourse = Map.groupBy(videos, (video) => video.courseId);
  const reportsByCase = Map.groupBy(reports, (report) => report.caseId);
  const activeCourseIds = new Set(courses.filter((course) => !course.closedAt).map(({ id }) => id));

  const courseDoses = (courseId: number) => (dosesByCourse.get(courseId) ?? []).map(({ date }) => ({ date, taken: true }));
  const courseVideos = (courseId: number): MedicationVideo[] => (videosByCourse.get(courseId) ?? []).map(({ id, date }) => ({
    id: user.role === "kader" ? "" : id, date, status: "uploaded", canPlay: user.role !== "kader",
  }));
  const missedOn = (courseId: number) => (verificationByCourse.get(courseId) ?? [])
    .filter(({ outcome }) => outcome === "confirmed_missed").map(({ date }) => date);

  return {
    appointments: appointments.filter((visit) => visit.courseId === null || activeCourseIds.has(visit.courseId)),
    cases: rows.map((row): CareCase => {
      const caseCourses = coursesByCase.get(row.id) ?? [];
      const current = caseCourses.find((course) => !course.closedAt);
      const converted = row.convertedAt !== null || row.convertedCaseId !== null;
      const { startDate = null, endDate = null, firstDoseDate = null, completedDate = null } = current ?? {};
      const caseDoses = current ? courseDoses(current.id) : [];
      const logged = new Set(caseDoses.map(({ date }) => date));
      const verified = current ? verificationByCourse.get(current.id) ?? [] : [];
      const missedDates = current ? missedOn(current.id) : [];
      const storedStatus = current?.status ?? row.status;
      const contactPaused = row.kind === "contact" && row.assessment === "positive";
      const lostToFollowUp = row.kind === "patient" && current?.lossToFollowUpAt != null;
      const tracking = firstDoseDate && endDate && !converted && !contactPaused && storedStatus !== "completed";
      const overdueDates = tracking && (!lostToFollowUp || user.role === "staff")
        ? daysWithoutDose(firstDoseDate, today <= endDate ? offsetDays(today, -1) : endDate, logged)
        : [];
      const status = lostToFollowUp ? "lost_to_follow_up"
        : tracking && (overdueDates.length > 0 || missedDates.length > 0) ? "restart" : storedStatus;
      const readyToComplete = Boolean(tracking && !lostToFollowUp && today >= endDate && !missedDates.length
        && !daysWithoutDose(firstDoseDate, endDate, logged).length);
      const allowedBackfillDates = converted || contactPaused || lostToFollowUp || status === "completed" ? [] : verified
        .filter(({ outcome, date }) => outcome === "verified_taken" && !logged.has(date)).map(({ date }) => date);
      const staffFollowups = verified.map(({ date, notes, recordedAt, outcome }) => ({ date, notes, recordedAt, outcome }));
      const oldNotes = (legacyByCase.get(row.id) ?? []).filter((note) =>
        (note.courseId === current?.id || note.courseId === null) && !verified.some(({ date }) => date === note.date));
      const courseHistory = caseCourses.flatMap((course): CourseHistory[] => {
        if (!course.closedAt) return [];
        return [{
          id: course.id, startDate: course.startDate, endDate: course.endDate, firstDoseDate: course.firstDoseDate,
          status: course.status, closedAt: course.closedAt, treatmentNotes: course.treatmentNotes, doses: courseDoses(course.id),
          appointments: appointmentsByCourse.get(course.id) ?? [],
          videos: courseVideos(course.id), missedDates: missedOn(course.id),
        }];
      });
      return {
        id: row.id, kind: row.kind, status, assessment: row.assessment, diagnosis: row.diagnosis, ageGroup: ageGroupOn(row.dateOfBirth, today),
        ...(user.role === "staff" ? { dateOfBirth: row.dateOfBirth,
          health: { hiv: row.hiv == null ? null : row.hiv === 1, diabetes: row.diabetes == null ? null : row.diabetes === 1 } } : {}),
        convertedCaseId: row.convertedCaseId, converted, linked: row.userId !== null,
        courseId: current?.id ?? null, firstDoseDate, readyToComplete, allowedBackfillDates, missedDates, courseHistory,
        startDate, endDate, completedDate, createdAt: row.createdAt,
        notes: user.role === "resident" ? "" : row.notes,
        treatmentNotes: current?.treatmentNotes ?? "", activated: Boolean(current?.activatedOn),
        code: user.role === "staff" ? row.code : null, hasCode: row.code !== null,
        doses: caseDoses, overdueDates,
        followups: user.role === "resident" ? [] : [...staffFollowups, ...oldNotes.map(({ date, notes, recordedAt }) => ({ date, notes, recordedAt }))],
        person: toPerson(row),
        sourceCaseId: user.role === "staff" || (user.role === "kader" && row.sourceCaseId && accessibleIds.has(row.sourceCaseId)) ? row.sourceCaseId : null,
        videos: current ? courseVideos(current.id) : [],
        sideEffects: (reportsByCase.get(row.id) ?? []).map(({ id, onsetDate, symptoms, status, notes, submittedAt }) => ({
          id, status, submittedAt, onsetDate: user.role === "kader" ? null : onsetDate,
          symptoms: user.role === "kader" ? null : symptoms, notes: user.role === "staff" ? notes : "",
        })),
      };
    }),
  };
}

export async function workspace(db: Database, user: User | null, now = new Date()): Promise<Workspace> {
  const today = localDay(now);
  const videoEnabled = medicationVideoEnabled();
  const { cases, appointments } = user ? await listCare(db, user, today, videoEnabled) : { cases: [], appointments: [] };
  const reminders = user?.role === "resident" ? upcomingCareReminders(cases, appointments, now) : [];
  const read = reminders.length && user
    ? new Set((await db.prepare("SELECT reminder_id FROM read_reminders WHERE user_id = ?").all(user.id)).map((row) => row.reminder_id))
    : new Set();
  return {
    user, today, cases, appointments, villages, questions: questions.filter(({ id }) => canSeeScreeningQuestion(id, user?.role)),
    demoEnabled, videoEnabled, recoveryEnabled: recoveryEnabled(),
    screenings: user ? await listScreenings(db, user) : [],
    reminders: reminders.map((reminder) => ({ ...reminder, read: read.has(reminder.id) })),
  };
}
