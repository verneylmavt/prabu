import { readAppointmentNotes } from "../appointment-notes";
import { localDay, localHour, offsetDays } from "./calendar";
import type { Appointment, CareCase, Reminder } from "./contracts";

type ReminderCase = Pick<CareCase, "id" | "courseId" | "kind" | "converted" | "status" | "assessment" | "activated" | "startDate" | "endDate" | "doses" | "overdueDates">;

export function upcomingCareReminders(cases: ReminderCase[], appointments: Appointment[], now: Date): Omit<Reminder, "read">[] {
  const today = localDay(now);
  const morningReminderAvailable = localHour(now) >= 8;
  const reminders: Omit<Reminder, "read">[] = [];

  for (const record of cases) {
    if (record.converted || record.status === "completed" || record.status === "lost_to_follow_up"
      || (record.kind === "contact" && record.assessment === "positive")) continue;
    if (morningReminderAvailable && record.activated && record.startDate && record.endDate
      && record.startDate <= today && today <= record.endDate && !record.doses.some((dose) => dose.date === today)) {
      reminders.push({
        id: `dose-${record.id}-${record.courseId}-${today}`, kind: "dose", caseId: record.id, date: today,
        title: "Pengingat minum obat",
        message: "Setelah minum obat sesuai jadwal dari Puskesmas, tandai di kalender Anda.",
      });
    }
    const overdueDate = record.overdueDates.at(-1);
    if (overdueDate) {
      reminders.push({
        id: `overdue-${record.id}-${record.courseId}-${overdueDate}`, kind: "overdue", caseId: record.id, date: overdueDate,
        title: "Ada catatan obat yang belum diisi",
        message: "Periksa kalender dan hubungi Puskesmas jika ada dosis yang terlewat atau Anda perlu bantuan.",
      });
    }
  }

  const appointmentCaseIds = new Set(cases.filter((record) => !record.converted).map((record) => record.id));
  for (const visit of appointments) {
    if (visit.status !== "scheduled" || visit.date < today || !appointmentCaseIds.has(visit.caseId)) continue;
    const { location, rescheduled, text } = readAppointmentNotes(visit.notes);
    const scheduleDay = visit.scheduleChangedAt ? localDay(new Date(visit.scheduleChangedAt)) : null;
    const schedule = `Kontrol ${displayDay(visit.date)} pukul ${visit.time} WIB${location ? " di " + location : ""}.`;
    const reminder = { kind: "appointment" as const, caseId: visit.caseId, date: visit.date };
    const key = `appointment-${visit.caseId}-${visit.id}-${visit.scheduleVersion}-${visit.date}-${visit.time}`;
    if (rescheduled || visit.scheduleVersion > 1) {
      reminders.push({ ...reminder, id: `${key}-changed`, title: "Jadwal kontrol diubah",
        message: [schedule, text].filter(Boolean).join(" ") });
    }
    for (const days of [3, 1]) {
      const dueDate = offsetDays(visit.date, -days);
      if (dueDate <= today && (!scheduleDay || dueDate >= scheduleDay)) {
        reminders.push({ ...reminder, id: `${key}-h${days}`, title: `Jadwal kontrol Anda · H-${days}`,
          message: [schedule, text].filter(Boolean).join(" ") });
      }
    }
  }

  return reminders;
}

const dateLabel = new Intl.DateTimeFormat("id-ID", { dateStyle: "long", timeZone: "UTC" });

function displayDay(date: string) {
  return dateLabel.format(new Date(`${date}T00:00:00Z`));
}
