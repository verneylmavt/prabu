import { expect, test } from "@playwright/test";
import type { CareCase, User, Workspace } from "../lib/server/contracts";

const today = "2027-01-04";
const readyDate = "2026-12-31";
const pendingDate = "2027-01-01";
const missedDate = "2027-01-02";
const person: User = {
  id: 900, name: "Warga Contoh", nik: "", phone: "", gender: "", address: "", email: "",
  villageId: "driyorejo", weight: null, height: null, dateOfBirth: null, role: "resident",
};

function course(id: number, kind: CareCase["kind"], createdAt: string): CareCase {
  return {
    id, person, kind, courseId: id * 10, createdAt, assessment: "negative", diagnosis: null, ageGroup: null,
    status: "active", startDate: "2026-12-30", firstDoseDate: null, endDate: "2027-03-29", completedDate: null,
    activated: true, hasCode: true, converted: false, linked: true, readyToComplete: false, code: null,
    sourceCaseId: null, convertedCaseId: null, notes: "", treatmentNotes: "", overdueDates: [], missedDates: [],
    allowedBackfillDates: [], doses: [], followups: [], courseHistory: [], sideEffects: [], videos: [],
  };
}

for (const { theme, width } of [{ theme: "light", width: 320 }, { theme: "dark", width: 1280 }]) {
  test(`Warga opens the exact course and date from the seven-day record in ${theme} mode`, { tag: "@cross-browser" }, async ({ page }) => {
    const contact: CareCase = {
      ...course(91, "contact", "2026-12-27T00:00:00Z"), status: "restart", firstDoseDate: "2026-12-30",
      doses: [{ date: "2026-12-30", taken: true }, { date: "2027-01-03", taken: true }],
      allowedBackfillDates: [readyDate], missedDates: [missedDate], overdueDates: [readyDate, pendingDate, missedDate],
    };
    const workspace: Workspace = {
      user: person, today, cases: [course(90, "patient", "2026-12-27T00:00:00Z"), contact, course(92, "contact", "2026-12-28T00:00:00Z")],
      appointments: [{ id: 801, caseId: contact.id, courseId: contact.courseId, date: today, time: "09:00", status: "scheduled",
        scheduleVersion: 1, scheduleChangedAt: null, notes: "Lokasi: Poli Uji" }],
      villages: [], screenings: [], questions: [], reminders: [], demoEnabled: false, recoveryEnabled: false, videoEnabled: false,
    };
    const writes: unknown[] = [];
    await page.setViewportSize({ width, height: 850 });
    await page.addInitScript((value) => localStorage.setItem("prabu-theme", value), theme);
    await page.route("**/api/workspace", async (route) => {
      if (route.request().method() === "POST") {
        const payload = route.request().postDataJSON();
        writes.push(payload);
        if (payload.action === "log-dose" && payload.caseId === contact.id && payload.courseId === contact.courseId && payload.date === readyDate && payload.taken) {
          contact.doses.push({ date: readyDate, taken: true });
          contact.allowedBackfillDates = [];
          contact.overdueDates = contact.overdueDates.filter((date) => date !== readyDate);
        }
      }
      await route.fulfill({ json: { data: workspace } });
    });

    await page.goto("/ruang");
    await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
    const doses = page.getByRole("region", { name: "Obat hari ini · Terapi pencegahan TB · Periode 1", exact: true });
    const week = doses.getByRole("list", { name: "7 hari terakhir" });
    const statuses = doses.getByRole("list", { name: "Status dosis sebelumnya" });
    const days = week.getByRole("button");
    await expect(days).toHaveCount(7);
    for (const day of await days.all()) {
      const box = await day.boundingBox();
      expect(box?.width).toBeGreaterThanOrEqual(44);
      expect(box?.height).toBeGreaterThanOrEqual(44);
    }
    await expect(week.getByRole("button", { name: /29 Desember 2026.*Di luar periode/ })).toBeVisible();
    await expect(week.getByRole("button", { name: /30 Desember 2026.*Sudah diminum/ })).toBeVisible();
    await expect(statuses.getByRole("button")).toHaveCount(3);
    await expect(statuses.getByRole("button", { name: /Dosis terlewat/ })).toHaveCount(1);
    const otherContact = page.getByRole("region", { name: "Obat hari ini · Terapi pencegahan TB · Periode 2", exact: true });
    await expect(otherContact.getByRole("button", { name: /31 Desember 2026.*Dosis belum tercatat/ })).toBeVisible();
    await expect(otherContact.getByRole("list", { name: "Status dosis sebelumnya" })).toHaveCount(0);
    await expect(page.getByRole("region", { name: "Kontrol hari ini" }).getByText("09.00 WIB", { exact: true })).toBeVisible();
    await expect(page.getByRole("region", { name: "Kontrol hari ini" }).getByText("Poli Uji", { exact: true })).toBeVisible();

    const calendar = page.getByRole("region", { name: "Kalender minum obat" });
    const patient = page.getByRole("region", { name: "Obat hari ini · Terapi OAT", exact: true });
    await patient.getByRole("button", { name: /31 Desember 2026/ }).click();
    await expect(page).toHaveURL(/\/ruang\?tab=treatment$/);
    await expect(calendar.locator(".resident-calendar-action h3")).toHaveText(/31 Desember 2026/);
    await expect(calendar.getByRole("button", { name: "Tandai sudah minum", exact: true })).toHaveCount(0);
    await page.getByRole("button", { name: "Kembali ke Beranda" }).click();

    await statuses.getByRole("button", { name: /Siap dicatat/ }).click();
    await expect(page).toHaveURL(/tab=contacts/);
    const period = page.getByRole("combobox", { name: /^Periode pengobatan/ });
    await expect(period).toHaveValue(String(contact.id));
    await expect(calendar.getByRole("heading", { name: "Desember 2026", exact: true })).toBeVisible();
    await expect(calendar.locator(".resident-calendar-action h3")).toHaveText(/31 Desember 2026/);
    await expect(calendar.getByText("Dosis terverifikasi. Siap dicatat.", { exact: true })).toBeVisible();
    await page.goBack();
    await expect(week).toBeVisible();
    await page.goForward();
    await expect(period).toHaveValue(String(contact.id));
    await expect(calendar.locator(".resident-calendar-action h3")).toHaveText(/31 Desember 2026/);
    await page.reload();
    await expect(period).toHaveValue(String(contact.id));
    await expect(calendar.locator(".resident-calendar-action h3")).toHaveText(/31 Desember 2026/);
    expect(writes).toEqual([]);

    await calendar.getByRole("button", { name: "Tandai sudah minum", exact: true }).click();
    await expect(calendar.getByText("Catatan minum obat disimpan.", { exact: true })).toBeVisible();
    expect(writes).toEqual([{ action: "log-dose", caseId: contact.id, courseId: contact.courseId, date: readyDate, taken: true }]);
    await page.getByRole("button", { name: "Kembali ke Beranda" }).click();
    await expect(week.getByRole("button", { name: /31 Desember 2026.*Sudah diminum/ })).toBeVisible();
    await expect(statuses.getByRole("button", { name: /Siap dicatat/ })).toHaveCount(0);

    await week.getByRole("button", { name: /1 Januari 2027.*Menunggu verifikasi petugas/ }).click();
    await expect(calendar.locator(".resident-calendar-action h3")).toHaveText(/1 Januari 2027/);
    await expect(calendar.getByText("Menunggu verifikasi petugas.", { exact: true })).toBeVisible();
    await expect(calendar.getByRole("button", { name: "Tandai sudah minum", exact: true })).toHaveCount(0);
    await page.getByRole("button", { name: "Kembali ke Beranda" }).click();
    await expect(week).toBeVisible();
    await page.getByRole("link", { name: "Kontak erat", exact: true }).click();
    await expect(period).toHaveValue("92");
    await expect(calendar.locator(".resident-calendar-action h3")).toHaveText(/4 Januari 2027/);
    expect(writes).toHaveLength(1);
  });
}
