import { readAppointmentNotes } from "../appointment-notes";
import { appointmentReminderKey, formatVisitDate, formatVisitTime } from "../visit-time";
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
        message: "Catat di kalender setelah minum obat.",
      });
    }
    const overdueDate = record.overdueDates.at(-1);
    if (overdueDate) {
      reminders.push({
        id: `overdue-${record.id}-${record.courseId}-${overdueDate}`, kind: "overdue", caseId: record.id, date: overdueDate,
        title: "Dosis belum tercatat",
        message: "Periksa kalender. Hubungi Puskesmas jika ada dosis terlewat atau Anda perlu bantuan.",
      });
    }
  }

  const appointmentCaseIds = new Set(cases.filter((record) => !record.converted).map((record) => record.id));
  for (const visit of appointments) {
    if (visit.status !== "scheduled" || visit.date < today || !appointmentCaseIds.has(visit.caseId)) continue;
    const { location, rescheduled, text } = readAppointmentNotes(visit.notes);
    const scheduleDay = visit.scheduleChangedAt ? localDay(new Date(visit.scheduleChangedAt)) : null;
    const schedule = [formatVisitDate(visit.date), visit.time && formatVisitTime(visit.time)].filter(Boolean).join(" · ");
    const reminder = { kind: "appointment" as const, caseId: visit.caseId, date: visit.date };
    const message = [schedule, location || "Konfirmasi lokasi dengan Puskesmas.", text].filter(Boolean).join("\n");
    const key = appointmentReminderKey(visit);
    if (rescheduled || visit.scheduleVersion > 1) {
      reminders.push({ ...reminder, id: `${key}-changed`, title: "Jadwal kontrol diubah", message });
    }
    for (const days of [3, 1]) {
      const dueDate = offsetDays(visit.date, -days);
      if (dueDate <= today && (!scheduleDay || dueDate >= scheduleDay)) {
        reminders.push({ ...reminder, id: `${key}-h${days}`, title: `Jadwal kontrol · H-${days}`, message });
      }
    }
  }

  return reminders;
}
