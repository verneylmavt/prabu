import type { Database } from "./database-driver";
import { readAppointmentNotes } from "../appointment-notes";
import { localDay, offsetDays, questions, villages } from "./calendar";
import type { Appointment, CareCase, Followup, Person, Reminder, Screening, User, Workspace } from "./contracts";
import { demoEnabled } from "./database";
import { sessionHash } from "./credentials";

export const personFields = (table: string) =>
  `${table}.name, ${table}.nik, ${table}.gender, ${table}.phone, ${table}.address, ${table}.village_id AS villageId, ${table}.email`;

function toPerson(row: Person): Person {
  const { name, nik, gender, phone, address, villageId, email } = row;
  return { name, nik, gender, phone, address, villageId, email };
}

export async function sessionUser(db: Database, token?: string): Promise<User | null> {
  if (!token) return null;
  return (await db.prepare(`
    SELECT u.id,u.role,u.weight,u.height,${personFields("u")}
    FROM sessions s JOIN users u ON u.id = s.user_id
    WHERE s.token_hash = ? AND s.expires_at > ?
  `).get(sessionHash(token), Date.now()) as unknown as User | undefined) ?? null;
}

function recordScope(user: User, owner: string, village: string): [string, ...Array<string | number>] {
  switch (user.role) {
    case "resident":
      return [`AND ${owner} = ?`, user.id];
    case "kader":
      return [`AND ${village} = ?`, user.villageId];
    case "staff":
      return [""];
  }
}

type ScreeningRow = Omit<Screening, "person" | "answers"> & Person & { answers: string };
type CaseRow = Omit<CareCase, "person" | "hasCode" | "activated" | "doses" | "overdueDates" | "followups"> & Person & {
  activatedOn: string | null;
};

async function listScreenings(db: Database, user: User) {
  const [scope, ...values] = recordScope(user, "s.user_id", "u.village_id");
  const rows = await db.prepare(`
    SELECT s.id,s.status,s.answers,s.submitted_at AS submittedAt,s.notes,s.converted_case_id AS convertedCaseId,${personFields("u")}
    FROM screenings s JOIN users u ON u.id = s.user_id
    WHERE s.archived_at IS NULL ${scope} ORDER BY s.submitted_at DESC, s.id DESC
  `).all(...values) as unknown as ScreeningRow[];

  return rows.map(({ id, status, answers, submittedAt, notes, convertedCaseId, ...person }): Screening => ({
    id, status, submittedAt, convertedCaseId,
    person: toPerson(person),
    notes: user.role === "resident" ? "" : notes,
    answers: JSON.parse(answers) as Screening["answers"],
  }));
}

async function listCases(db: Database, user: User, today: string) {
  const [scope, ...values] = recordScope(user, "c.user_id", "c.village_id");
  const rows = await db.prepare(`
    SELECT c.id,c.kind,c.status,c.assessment,c.notes,c.source_case_id AS sourceCaseId,c.converted_case_id AS convertedCaseId,c.code,
      c.start_date AS startDate,c.end_date AS endDate,c.treatment_notes AS treatmentNotes,c.activated_on AS activatedOn,
      c.created_at AS createdAt,c.completed_on AS completedDate,${personFields("c")}
    FROM care_cases c WHERE c.archived_at IS NULL ${scope} ORDER BY c.created_at DESC, c.id DESC
  `).all(...values) as unknown as CaseRow[];
  const accessibleIds = new Set(rows.map(({ id }) => id));

  const doses = await db.prepare(`
    SELECT d.case_id AS caseId,d.date FROM doses d JOIN care_cases c ON c.id = d.case_id
    WHERE c.archived_at IS NULL ${scope} ORDER BY d.date
  `).all(...values) as unknown as { caseId: number; date: string }[];
  const followups = user.role === "resident" ? [] : await db.prepare(`
    SELECT f.case_id AS caseId,f.date,f.notes,f.recorded_at AS recordedAt FROM followups f JOIN care_cases c ON c.id = f.case_id
    WHERE c.archived_at IS NULL ${scope} ORDER BY f.recorded_at DESC, f.id DESC
  `).all(...values) as unknown as (Followup & { caseId: number })[];
  const dosesByCase = Map.groupBy(doses, (dose) => dose.caseId);
  const followupsByCase = Map.groupBy(followups, (followup) => followup.caseId);

  return rows.map(({ id, kind, status, assessment, code, sourceCaseId, convertedCaseId, startDate, endDate, notes, treatmentNotes, activatedOn, createdAt, completedDate, ...person }): CareCase => {
    const caseDoses = (dosesByCase.get(id) ?? []).map(({ date }) => ({ date, taken: true }));
    const loggedDays = new Set(caseDoses.map(({ date }) => date));
    const overdueDates: string[] = [];
    const preventiveCarePaused = kind === "contact" && assessment === "positive";
    if (activatedOn && startDate && endDate && !convertedCaseId && !preventiveCarePaused && (status === "active" || status === "restart")) {
      const firstTrackedDay = startDate > activatedOn ? startDate : activatedOn;
      for (let date = firstTrackedDay; date < today && date <= endDate; date = offsetDays(date, 1)) {
        if (!loggedDays.has(date)) overdueDates.push(date);
      }
    }
    return {
      id, kind, status, assessment, convertedCaseId, startDate, endDate, treatmentNotes, overdueDates, createdAt, completedDate,
      activated: activatedOn !== null,
      code: user.role === "staff" ? code : null,
      hasCode: code !== null,
      doses: caseDoses,
      followups: (followupsByCase.get(id) ?? []).map(({ date, notes, recordedAt }) => ({ date, notes, recordedAt })),
      notes: user.role === "resident" ? "" : notes,
      person: toPerson(person),
      sourceCaseId: user.role === "staff" || (user.role === "kader" && sourceCaseId && accessibleIds.has(sourceCaseId)) ? sourceCaseId : null,
    };
  });
}

async function listAppointments(db: Database, user: User): Promise<Appointment[]> {
  const [scope, ...values] = recordScope(user, "c.user_id", "c.village_id");
  return await db.prepare(`
    SELECT a.id,a.case_id AS caseId,a.date,a.time,a.notes,a.status
    FROM appointments a JOIN care_cases c ON c.id = a.case_id
    WHERE c.archived_at IS NULL ${scope} ORDER BY a.date,a.time,a.id
  `).all(...values) as unknown as Appointment[];
}

async function listReminders(db: Database, user: User, cases: CareCase[], appointments: Appointment[], today: string): Promise<Reminder[]> {
  if (user.role !== "resident") return [];

  const read = new Set((await db.prepare("SELECT reminder_id FROM read_reminders WHERE user_id = ?").all(user.id)).map((row) => row.reminder_id));
  const reminders: Omit<Reminder, "read">[] = [];
  const runnableCases = cases.filter((record) => !record.convertedCaseId && record.status !== "completed"
    && (record.kind !== "contact" || record.assessment !== "positive"));
  for (const record of runnableCases) {
    if (record.activated && record.status === "active" && record.startDate && record.endDate
      && record.startDate <= today && today <= record.endDate && !record.doses.some((dose) => dose.date === today)) {
      reminders.push({
        id: `dose-${record.id}-${today}`, kind: "dose", caseId: record.id, date: today,
        title: "Pengingat minum obat",
        message: "Setelah minum obat sesuai jadwal dari Puskesmas, tandai di kalender Anda.",
      });
    }
    const overdueDate = record.overdueDates.at(-1);
    if (overdueDate) {
      reminders.push({
        id: `overdue-${record.id}-${overdueDate}`, kind: "overdue", caseId: record.id, date: overdueDate,
        title: "Ada catatan obat yang belum diisi",
        message: "Periksa kalender dan hubungi Puskesmas jika ada dosis yang terlewat atau Anda perlu bantuan.",
      });
    }
  }
  const appointmentCaseIds = new Set(cases.filter((record) => !record.convertedCaseId).map((record) => record.id));
  for (const appointment of appointments) {
    if (appointment.status === "scheduled" && appointment.date >= today && appointment.date <= offsetDays(today, 7) && appointmentCaseIds.has(appointment.caseId)) {
      const { location, rescheduled, text } = readAppointmentNotes(appointment.notes);
      const schedule = `Kontrol pukul ${appointment.time} WIB${location ? " di " + location : ""}.`;
      reminders.push({
        id: `appointment-${appointment.id}-${appointment.date}-${appointment.time}`,
        kind: "appointment", caseId: appointment.caseId, date: appointment.date,
        title: "Jadwal kontrol Anda",
        message: [rescheduled ? "Jadwal kontrol telah diubah." : "", schedule, text].filter(Boolean).join(" "),
      });
    }
  }
  return reminders.map((reminder) => ({ ...reminder, read: read.has(reminder.id) }));
}

export async function workspace(db: Database, user: User | null): Promise<Workspace> {
  const today = localDay();
  const cases = user ? await listCases(db, user, today) : [];
  const appointments = user ? await listAppointments(db, user) : [];
  return {
    user, today, cases, appointments, villages, questions, demoEnabled,
    screenings: user ? await listScreenings(db, user) : [],
    reminders: user ? await listReminders(db, user, cases, appointments, today) : [],
  };
}
