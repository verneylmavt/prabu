import type { Appointment } from "./server/contracts";

const dateLabel = new Intl.DateTimeFormat("id-ID", {
  weekday: "long", day: "numeric", month: "short", year: "numeric", timeZone: "UTC",
});

export function appointmentReminderKey(visit: Appointment) {
  return `appointment-${visit.caseId}-${visit.id}-${visit.scheduleVersion}-${visit.date}-${visit.time}`;
}

export function formatVisitDate(date: string) {
  return dateLabel.format(new Date(`${date}T00:00:00Z`));
}

/** Format the stored HH:MM appointment time without changing its value. */
export function formatVisitTime(time: string) {
  return time.slice(0, 5).replace(":", ".") + " WIB";
}
