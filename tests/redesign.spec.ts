import { randomInt, randomUUID } from "node:crypto";
import { expect, test, type APIRequestContext } from "@playwright/test";
import type { Workspace } from "../lib/server/contracts";

test.use({ actionTimeout: 8_000 });

function syntheticResident(name: string) {
  const suffix = String(randomInt(1_000_000_000)).padStart(9, "0");
  return {
    name,
    nik: "0000000" + suffix,
    phone: "0800" + suffix,
    gender: "Perempuan",
    dateOfBirth: "1990-05-21",
    villageId: "kesamben-wetan",
    address: "Alamat pengujian sintetis",
    email: "redesign-" + randomUUID() + "@example.test",
    password: "PRABU-test2026!",
  };
}

async function act(request: APIRequestContext, action: string, fields: Record<string, unknown> = {}) {
  const response = await request.post("/api/workspace", { data: { action, ...fields } });
  const result = await response.json() as { data?: Workspace; error?: string };
  if (!response.ok() || !result.data) throw new Error(`${action} returned ${response.status()}: ${result.error ?? "missing workspace"}`);
  return result.data;
}

async function readWorkspace(request: APIRequestContext) {
  const response = await request.get("/api/workspace");
  await expect(response).toBeOK();
  return (await response.json() as { data: Workspace }).data;
}

test("Warga can record today's dose while keeping today's visit visible", { tag: "@cross-browser" }, async ({ page, playwright, baseURL }) => {
  const resident = syntheticResident("Warga Uji Dosis dan Kontrol");
  const { today } = await act(page.request, "register", resident);
  const staff = await playwright.request.newContext({ baseURL });
  let appointmentId: number;
  try {
    await act(staff, "demo", { role: "staff" });
    const patientWorkspace = await act(staff, "create-patient", {
      name: resident.name,
      nik: resident.nik,
      phone: resident.phone,
      gender: resident.gender,
      dateOfBirth: resident.dateOfBirth,
      villageId: resident.villageId,
      address: resident.address,
      diagnosis: "clinical",
      confirmed: true,
    });
    const patient = patientWorkspace.cases.find(({ person }) => person.nik === resident.nik);
    if (!patient?.courseId) throw new Error("Missing the new patient's treatment course");
    const course = { caseId: patient.id, courseId: patient.courseId };
    const code = "994" + resident.nik.slice(-9);
    await act(staff, "configure-treatment", { ...course, code, startDate: today });
    await act(page.request, "activate-treatment", { code, kind: "patient" });
    const booked = await act(staff, "create-appointment", {
      ...course,
      date: today,
      time: "09:00",
      notes: "Lokasi: Ruang Kontrol Uji\nKontrol sintetis hari ini",
    });
    const appointment = booked.appointments.find(({ caseId, date, time }) => caseId === patient.id && date === today && time === "09:00");
    if (!appointment) throw new Error("Same-day visit was not scheduled");
    appointmentId = appointment.id;
  } finally {
    await staff.dispose();
  }

  await page.goto("/ruang");
  const todayRegion = page.getByRole("region", { name: "Hari ini", exact: true });
  const dose = todayRegion.getByRole("region", { name: "Obat hari ini", exact: true });
  const recordDose = dose.getByRole("button", { name: "Catat minum obat", exact: true });
  const recorded = dose.getByRole("status").filter({ hasText: "Sudah dicatat hari ini" });
  const visit = todayRegion.getByRole("region", { name: "Kontrol hari ini", exact: true });
  const visitDate = visit.locator(`time[datetime="${today}T09:00"]`);
  const visitTime = visit.getByText("09.00 WIB", { exact: true });
  const visitLocation = visit.getByText("Ruang Kontrol Uji", { exact: true });
  await expect(recordDose).toBeEnabled();
  await expect(visit).toBeVisible();
  await expect(visitDate).toBeVisible();
  await expect(visitTime).toBeVisible();
  await expect(visitLocation).toBeVisible();

  await page.route("**/api/workspace", async (route) => {
    if (route.request().method() === "POST" && route.request().postDataJSON().action === "log-dose") {
      await route.fulfill({ status: 503, json: { error: "Gagal menyimpan dosis. Coba lagi." } });
    } else {
      await route.continue();
    }
  });
  await recordDose.click();
  await expect(dose.getByRole("alert")).toHaveText("Gagal menyimpan dosis. Coba lagi.");
  await expect(recorded).toHaveCount(0);
  await expect(dose.locator('button[aria-current="date"]')).toHaveAttribute("data-state", "scheduled");
  await page.unroute("**/api/workspace");

  await recordDose.click();
  await expect(recorded).toBeVisible();
  await expect(visitTime).toBeVisible();
  await page.reload();
  await expect(recorded).toBeVisible();
  await expect(recordDose).toHaveCount(0);
  await expect(visit).toBeVisible();
  await expect(visitDate).toBeVisible();
  await expect(visitTime).toBeVisible();
  await expect(visitLocation).toBeVisible();

  const workspace = await readWorkspace(page.request);
  expect(workspace.cases.find(({ person }) => person.nik === resident.nik)?.doses).toEqual([{ date: today, taken: true }]);
  expect(workspace.appointments.find(({ id }) => id === appointmentId)).toMatchObject({ date: today, time: "09:00", status: "scheduled" });
  await expect(page.getByRole("navigation", { name: "Layanan warga" })).toHaveCount(0);
  await page.getByRole("navigation", { name: "Ruang layanan" }).getByRole("link", { name: "Obat" }).click();
  const calendar = page.getByRole("region", { name: "Kalender minum obat" });
  const currentDate = calendar.locator('button[aria-current="date"]');
  await currentDate.focus();
  await page.keyboard.press("Enter");
  await expect(calendar.locator(".resident-calendar-action h3")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(calendar.getByRole("button", { name: "Batalkan tanda" })).toBeFocused();
});

test("the selected staff row stays in view on a short desktop screen", { tag: "@cross-browser" }, async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 480 });
  await act(page.request, "demo", { role: "staff" });
  await page.goto("/ruang?tab=screenings");
  const list = page.getByRole("region", { name: "Daftar rekam", exact: true });
  const last = list.getByRole("listitem").last().getByRole("button");
  await last.click();
  await expect(last).toHaveAttribute("aria-current", "true");
  await expect(last).toBeInViewport({ ratio: 0.98 });
  await page.getByRole("button", { name: "Perluas detail" }).click();
  await page.getByRole("button", { name: "Tampilkan daftar" }).click();
  await expect(last).toBeInViewport({ ratio: 0.98 });
  await page.getByRole("button", { name: "Kembali ke daftar" }).click();
  await expect(last).toBeFocused();
  await expect(last).toBeInViewport();
});

test("Petugas can expand a record and preserve filtered list context while handling unsaved edits", { tag: "@cross-browser" }, async ({ page, playwright, baseURL }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const query = "Skrining Uji " + randomUUID().slice(0, 8);
  const firstName = query + " Satu";
  const secondName = query + " Dua";
  const storedNote = "Catatan pemeriksaan awal.";
  const updatedNote = "Perubahan keterangan pengujian.";
  const resident = await playwright.request.newContext({ baseURL });
  const screeningIds: number[] = [];
  try {
    for (const name of [firstName, secondName]) {
      const registered = await act(resident, "register", syntheticResident(name));
      const submitted = await act(resident, "submit-screening", {
        consent: true,
        answers: Object.fromEntries(registered.questions.map(({ id }, index) => [id, index === 0])),
      });
      const screening = submitted.screenings.find(({ person }) => person.name === name);
      if (!screening) throw new Error(`Missing screening for ${name}`);
      screeningIds.push(screening.id);
    }
  } finally {
    await resident.dispose();
  }
  const [firstScreening, secondScreening] = screeningIds;
  await act(page.request, "demo", { role: "staff" });
  for (const screeningId of screeningIds) {
    await act(page.request, "update-screening", { screeningId, status: "pending", notes: storedNote });
  }

  await page.goto("/ruang");
  const queue = page.getByRole("region", { name: "Perlu ditindaklanjuti", exact: true });
  const detail = page.getByRole("region", { name: "Detail rekam", exact: true });
  const expand = page.getByRole("button", { name: "Perluas detail", exact: true });
  const backToList = page.getByRole("button", { name: "Kembali ke daftar", exact: true });
  const firstHeading = detail.getByRole("heading", { name: firstName, exact: true });
  const firstQueueRow = queue.getByRole("button", { name: new RegExp(`^${firstName}`) });
  await firstQueueRow.click();
  await expect(firstHeading).toBeVisible();
  await expect(firstQueueRow).toBeVisible();
  await expect(firstQueueRow).toHaveAttribute("aria-current", "true");
  await expect.poll(async () => {
    const [queueBox, detailBox] = await Promise.all([queue.boundingBox(), detail.boundingBox()]);
    return Boolean(queueBox && detailBox && queueBox.x + queueBox.width <= detailBox.x &&
      queueBox.y < detailBox.y + detailBox.height && detailBox.y < queueBox.y + queueBox.height);
  }, { message: "The follow-up queue and record detail sit side by side on desktop" }).toBeTruthy();
  await expand.click();
  await expect(queue).toBeHidden();
  await expect(firstHeading).toBeVisible();
  await page.getByRole("button", { name: "Tampilkan antrean", exact: true }).click();
  await expect(firstQueueRow).toBeVisible();
  await backToList.click();
  await expect(detail).toBeHidden();
  await expect(firstQueueRow).toBeFocused();

  const navigation = page.getByRole("navigation", { name: "Ruang layanan", exact: true });
  await navigation.getByRole("link", { name: "Skrining", exact: true }).click();
  const list = page.getByRole("region", { name: "Daftar rekam", exact: true });
  const search = list.getByRole("searchbox", { name: "Cari data", exact: true });
  await search.fill(query);
  const firstRow = list.getByRole("button", { name: new RegExp(`^${firstName}`) });
  const secondRow = list.getByRole("button", { name: new RegExp(`^${secondName}`) });
  const listRows = list.getByRole("listitem");
  await expect(listRows).toHaveCount(2);
  await expect(secondRow).toBeVisible();
  await firstRow.click();
  await expect(firstHeading).toBeVisible();
  await expect(firstRow).toHaveAttribute("aria-current", "true");
  await expect(search).toHaveValue(query);
  await expect(secondRow).toBeVisible();
  await expect.poll(async () => {
    const [listBox, answersBox, resultsBox] = await Promise.all([
      list.boundingBox(), detail.locator(".staff-review-primary").boundingBox(), detail.locator(".staff-review-results").boundingBox(),
    ]);
    return Boolean(listBox && answersBox && resultsBox && listBox.x + listBox.width <= answersBox.x &&
      answersBox.x + answersBox.width <= resultsBox.x && Math.abs(answersBox.y - resultsBox.y) < 2);
  }, { message: "The list, screening answers, and examination results occupy separate desktop columns" }).toBeTruthy();
  await expand.click();
  await expect(search).toBeHidden();
  await page.getByRole("button", { name: "Tampilkan daftar", exact: true }).click();
  await expect(search).toHaveValue(query);
  await expect(listRows).toHaveCount(2);
  await expect(secondRow).toBeVisible();

  const notes = detail.getByLabel("Keterangan", { exact: true });
  const warning = page.getByRole("dialog", { name: "Perubahan belum tersimpan", exact: true });
  const keepEditing = warning.getByRole("button", { name: "Lanjutkan mengedit", exact: true });
  const discard = warning.getByRole("button", { name: "Buang perubahan", exact: true });
  await expect(notes).toHaveValue(storedNote);
  await notes.fill(updatedNote);
  await expand.click();
  await notes.focus();
  await page.keyboard.press("Escape");
  await expect(expand).toBeVisible();
  await expect(notes).toBeFocused();
  await expect(notes).toBeInViewport();
  await expect(notes).toHaveValue(updatedNote);
  await secondRow.click();
  await expect(warning).toBeVisible();
  await keepEditing.click();
  await expect(warning).toBeHidden();
  await expect(firstHeading).toBeVisible();
  await expect(notes).toHaveValue(updatedNote);

  // A second form on the same record can also remove the draft.
  await detail.getByText("Arsipkan skrining", { exact: true }).click();
  await detail.getByRole("button", { name: "Ya, arsipkan", exact: true }).click();
  await expect(warning).toBeVisible();
  await keepEditing.click();
  await expect(notes).toHaveValue(updatedNote);
  await expect(firstRow).toBeVisible();

  const save = detail.getByRole("button", { name: "Simpan hasil", exact: true });
  const failure = "Layanan pengujian sementara tidak tersedia.";
  await page.route("**/api/workspace", async (route) => {
    const request = route.request();
    if (request.method() === "POST" && request.postDataJSON().action === "update-screening") {
      await route.fulfill({ status: 503, json: { error: failure } });
      return;
    }
    await route.continue();
  });
  await save.click();
  await expect(detail.getByRole("alert").filter({ hasText: failure })).toBeVisible();
  await expect(notes).toHaveValue(updatedNote);
  await backToList.click();
  await expect(warning).toBeVisible();
  await discard.click();
  await expect(detail).toBeHidden();
  await expect(search).toHaveValue(query);
  await expect(listRows).toHaveCount(2);
  await expect(secondRow).toBeVisible();
  await page.unroute("**/api/workspace");

  await firstRow.click();
  await expect(notes).toHaveValue(storedNote);
  await notes.fill(updatedNote);
  await save.click();
  await expect(detail.getByRole("status").filter({ hasText: "Hasil pemeriksaan tersimpan." })).toBeVisible();
  await secondRow.click();
  await expect(warning).toBeHidden();
  await expect(detail.getByRole("heading", { name: secondName, exact: true })).toBeVisible();
  await expect(search).toHaveValue(query);

  const workspace = await readWorkspace(page.request);
  expect(workspace.screenings.find(({ id }) => id === firstScreening)?.notes).toBe(updatedNote);
  expect(workspace.screenings.find(({ id }) => id === secondScreening)?.notes).toBe(storedNote);
});
