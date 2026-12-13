import { expect, test } from "@playwright/test";
import { upcomingCareReminders } from "../lib/server/reminders";
import type { Appointment } from "../lib/server/contracts";

function visit(overrides: Partial<Appointment> = {}): Appointment {
  return { id: 20, caseId: 2, courseId: 3, date: "2026-12-11", time: "10:00",
    notes: "Lokasi: Puskesmas Driyorejo", status: "scheduled", scheduleVersion: 1, scheduleChangedAt: null, ...overrides };
}

const caseWithDose = { id: 2, courseId: 3, kind: "patient" as const, converted: false,
  status: "active" as const, assessment: "negative" as const, activated: true,
  startDate: "2026-12-01", endDate: "2027-05-29", doses: [], overdueDates: [] };

test("medication reminders enter at 08.00 WIB and disappear after today’s dose", () => {
  const before = new Date("2026-12-09T00:59:59.999Z");
  const at = new Date("2026-12-09T01:00:00.000Z");
  expect(upcomingCareReminders([caseWithDose], [], before)).toEqual([]);
  expect(upcomingCareReminders([caseWithDose], [], at).map(({ id }) => id)).toEqual(["dose-2-3-2026-12-09"]);
  expect(upcomingCareReminders([{ ...caseWithDose, doses: [{ date: "2026-12-09", taken: true }] }], [], at)).toEqual([]);
  expect(upcomingCareReminders([{ ...caseWithDose, status: "restart" }], [], at)).toHaveLength(1);
  expect(upcomingCareReminders([{ ...caseWithDose, status: "pending" }], [], at)).toHaveLength(1);
});

test("an overdue reminder describes the missing record and keeps its read identity", () => {
  const now = new Date("2026-12-09T01:00:00.000Z");
  const overdue = upcomingCareReminders([{ ...caseWithDose, overdueDates: ["2026-12-08"] }], [], now)
    .find(({ kind }) => kind === "overdue");

  expect(overdue).toMatchObject({ id: "overdue-2-3-2026-12-08", date: "2026-12-08", title: "Dosis belum tercatat" });
});

test("appointment reminders open on H-3 and H-1 with separate read identities", () => {
  const ids = (iso: string) => upcomingCareReminders([caseWithDose], [visit()], new Date(iso))
    .filter(({ kind }) => kind === "appointment").map(({ id }) => id);
  expect(ids("2026-12-07T16:59:59.000Z")).toEqual([]);
  expect(ids("2026-12-07T17:00:00.000Z")).toEqual(["appointment-2-20-1-2026-12-11-10:00-h3"]);
  expect(ids("2026-12-09T17:00:00.000Z")).toEqual([
    "appointment-2-20-1-2026-12-11-10:00-h3", "appointment-2-20-1-2026-12-11-10:00-h1",
  ]);
});

test("a newly scheduled appointment posts only reminders due since booking", () => {
  const scheduledAt = "2026-12-09T18:30:00.000Z";
  const now = new Date("2026-12-09T19:00:00.000Z");
  const reminders = (date: string) => upcomingCareReminders([caseWithDose], [visit({ date, scheduleChangedAt: scheduledAt })], now)
    .filter(({ kind }) => kind === "appointment").map(({ id }) => id);

  expect(reminders("2026-12-11")).toEqual(["appointment-2-20-1-2026-12-11-10:00-h1"]);
  expect(reminders("2026-12-10")).toEqual([]);
});

test("rescheduling announces the new visit and skips reminder dates already past", () => {
  const changed = visit({ scheduleVersion: 2, scheduleChangedAt: "2026-12-09T02:00:00.000Z", notes: "Jadwal kontrol telah diubah.\nLokasi: Puskesmas Driyorejo\nLoket 2" });
  const after = (iso: string, appointment: Appointment = changed) => upcomingCareReminders([caseWithDose], [appointment], new Date(iso))
    .filter(({ kind }) => kind === "appointment");
  expect(after("2026-12-09T04:00:00.000Z")).toMatchObject([{
    id: "appointment-2-20-2-2026-12-11-10:00-changed",
    title: "Jadwal kontrol diubah",
    message: "Jumat, 11 Des 2026 · 10.00 WIB\nPuskesmas Driyorejo\nLoket 2",
  }]);
  expect(after("2026-12-09T17:00:00.000Z").map(({ id }) => id)).toEqual([
    "appointment-2-20-2-2026-12-11-10:00-changed", "appointment-2-20-2-2026-12-11-10:00-h1",
  ]);
  expect(after("2026-12-11T01:00:00.000Z", { ...changed, status: "cancelled" })).toEqual([]);
});
