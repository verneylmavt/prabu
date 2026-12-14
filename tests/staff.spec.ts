import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { Workspace } from "../lib/server/contracts";
import { offsetDays } from "../lib/server/calendar";

test.use({ actionTimeout: 8_000 });

async function signIn(page: Page, role: "Kader" | "Petugas") {
  await page.goto("/masuk");
  await page.getByRole("button", { name: role === "Kader" ? "Kader Desa" : "Petugas PKM", exact: true }).click();
  await expect(page.getByRole("heading", {
    name: role === "Kader" ? "Dasbor kader" : "Dasbor Puskesmas",
    exact: true,
  })).toBeVisible();
}

async function mutate(request: APIRequestContext, data: Record<string, unknown>): Promise<Workspace> {
  const response = await request.post("/api/workspace", { data });
  const result = await response.json();
  expect(response.ok(), result.error ?? "Workspace action should succeed").toBeTruthy();
  return result.data as Workspace;
}

test("staff sees the follow-up queue first and labeled navigation across the desktop header", async ({ page }) => {
  await signIn(page, "Petugas");
  const queue = page.getByRole("region", { name: "Perlu ditindaklanjuti" });
  await expect(queue.getByRole("button", { name: /Tri Mulyani.*Terduga TB/ })).toHaveCount(1);
  await expect(queue.getByRole("button", { name: /Aditya Pratama.*Menunggu hasil/ })).toHaveCount(1);
  const activity = page.getByRole("complementary", { name: "Aktivitas dan jadwal" });
  const totals = page.getByRole("group", { name: "Ringkasan data" });
  const nav = page.getByRole("navigation", { name: "Ruang layanan" });
  for (const width of [320, 390, 768, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    await expect(queue.getByRole("heading")).toBeInViewport();
    const [queueBox, totalsBox, activityBox, navBox] = await Promise.all(
      [queue, totals, activity, nav].map((element) => element.boundingBox()),
    );
    if (!queueBox || !activityBox || !navBox || !totalsBox) throw new Error("Missing staff dashboard section");
    expect(queueBox.y).toBeLessThan(totalsBox.y);
    if (width === 1280) {
      expect(navBox.y + navBox.height).toBeLessThan(queueBox.y);
      await expect(page.getByRole("banner").getByRole("navigation", { name: "Ruang layanan" })).toBeVisible();
      expect(queueBox.width).toBeGreaterThan(activityBox.width);
      expect(queueBox.x + queueBox.width).toBeLessThan(activityBox.x);
    } else {
      expect(activityBox.y).toBeGreaterThan(queueBox.y + queueBox.height);
      expect(navBox.y + navBox.height).toBeCloseTo(800, 0);
    }
  }
  const patients = nav.getByRole("link", { name: "Pasien" });
  await patients.focus();
  await page.keyboard.press("Enter");
  await expect(patients).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("heading", { name: "Pasien TB", exact: true })).toBeVisible();
});

test("Kader can switch between answers and read-only results beside the village list", { tag: "@cross-browser" }, async ({ page }) => {
  await page.setViewportSize({ width: 936, height: 850 });
  await signIn(page, "Kader");
  await page.getByRole("link", { name: "Skrining", exact: true }).click();
  const list = page.getByRole("region", { name: "Daftar rekam" });
  const row = list.getByRole("button", { name: /^Tri Mulyani/ });
  await row.click();

  const answers = page.getByRole("tab", { name: "Jawaban", exact: true });
  const results = page.getByRole("tab", { name: "Hasil pemeriksaan", exact: true });
  const resultsHeading = page.getByRole("heading", { name: "Hasil pemeriksaan", exact: true });
  await expect(row).toBeVisible();
  await expect(answers).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("heading", { name: "Jawaban skrining", exact: true })).toBeVisible();
  await expect(resultsHeading).toBeHidden();
  await answers.focus();
  await page.keyboard.press("ArrowRight");
  await expect(results).toBeFocused();
  await expect(resultsHeading).toBeVisible();
  await expect(page.getByRole("button", { name: "Simpan hasil", exact: true })).toHaveCount(0);

  await page.getByRole("button", { name: "Perluas detail", exact: true }).click();
  await expect(list).toBeHidden();
  await expect(page.getByRole("heading", { name: "Jawaban skrining", exact: true })).toBeVisible();
  await expect(resultsHeading).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(list).toBeVisible();
  await expect(results).toHaveAttribute("aria-selected", "true");

  const recordHeading = page.getByRole("heading", { name: "Tri Mulyani", exact: true });
  for (const width of [1280, 390]) {
    await results.focus();
    await page.setViewportSize({ width, height: 850 });
    await expect(results).toBeHidden();
    await expect(recordHeading).toBeFocused();
    await page.setViewportSize({ width: 936, height: 850 });
    await expect(results).toHaveAttribute("aria-selected", "true");
  }
});

test("kader sees only the assigned village, read-only screening, and side-effect status", { tag: "@cross-browser" }, async ({ page, request }) => {
  const resident = await mutate(request, { action: "demo", role: "resident" });
  const symptoms = "Gejala fiktif untuk menguji privasi kader.";
  const patient = resident.cases.find((record) => record.kind === "patient");
  if (!patient) throw new Error("Missing seeded resident case");
  await mutate(request, { action: "create-side-effect", caseId: patient.id, onsetDate: resident.today, symptoms });
  await signIn(page, "Kader");
  await expect(page.getByText("Kesambenwetan", { exact: true })).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Filter desa" })).toHaveCount(0);
  await page.getByRole("link", { name: "Skrining", exact: true }).click();
  const filter = page.getByRole("button", { name: "Filter", exact: true });
  await expect(filter).toHaveAttribute("aria-expanded", "false");
  await filter.click();
  await expect(page.getByRole("combobox", { name: "Kelompok usia", exact: true })).toBeVisible();
  await expect(page.getByRole("combobox", { name: "HIV", exact: true })).toHaveCount(0);
  await expect(page.getByRole("combobox", { name: "Diabetes", exact: true })).toHaveCount(0);
  await filter.click();

  const ownVillageRecord = page.getByRole("button", { name: /Tri Mulyani/ });
  await expect(ownVillageRecord).toBeVisible();
  await expect(page.getByRole("button", { name: /Rina Lestari/ })).toHaveCount(0);
  await ownVillageRecord.click();

  await expect(page.getByRole("heading", { name: "Tri Mulyani" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Telepon" })).toHaveAttribute("href", "tel:080000000002");
  const answers = page.getByRole("heading", { name: "Jawaban skrining" }).locator("..");
  await expect(answers.getByRole("listitem")).toHaveCount(6);
  await expect(answers.getByText("Apakah Anda mengalami batuk yang berlangsung lama?", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Simpan hasil" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Tambah pasien", exact: true })).toHaveCount(0);

  const workspaceResult = await page.request.get("/api/workspace");
  const { data } = await workspaceResult.json() as { data: Workspace };
  expect(data.screenings.every(({ person }) => person.villageId === "kesamben-wetan")).toBeTruthy();
  const screening = data.screenings.find(({ person }) => person.name === "Tri Mulyani");
  if (!screening) throw new Error("Missing seeded screening for Tri Mulyani");
  const facts = page.locator(".staff-biodata");
  const disclosure = facts.locator("summary");
  await expect(disclosure).toContainText("Kesambenwetan");
  await expect(disclosure).toContainText(`NIK •••• ${screening.person.nik.slice(-4)}`);
  await expect(facts.getByText(screening.person.nik, { exact: true })).toBeHidden();
  await disclosure.focus();
  await page.keyboard.press("Enter");
  await expect(facts.getByText(screening.person.nik, { exact: true })).toBeVisible();
  await expect(facts.getByText("Kelompok usia", { exact: true })).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(facts.getByText(screening.person.nik, { exact: true })).toBeHidden();
  const rejected = await page.request.post("/api/workspace", { data: {
    action: "update-screening", screeningId: screening.id, status: "positive_so",
  } });
  expect(rejected.status()).toBe(403);

  await page.getByRole("link", { name: "Pasien", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Pasien TB", exact: true })).toBeVisible();
  await expect(filter).toHaveAttribute("aria-expanded", "false");
  await filter.click();
  await expect(page.getByRole("combobox", { name: "Kelompok usia", exact: true })).toBeVisible();
  await expect(page.getByRole("combobox", { name: "HIV", exact: true })).toHaveCount(0);
  expect(data.cases.every((record) => !Object.hasOwn(record, "health") && !Object.hasOwn(record, "dateOfBirth"))).toBeTruthy();
  await page.getByRole("button", { name: /Dewi Anggraini/ }).click();
  const calendar = page.getByRole("region", { name: "Kalender minum obat" });
  await expect(calendar).toBeVisible();
  await calendar.getByRole("button", { name: "Bulan sebelumnya" }).click();
  await expect(calendar.getByRole("button", { name: "Tandai sudah minum" })).toHaveCount(0);
  const pendingReports = data.cases.find(({ id }) => id === patient.id)?.sideEffects.filter(({ status }) => status === "pending") ?? [];
  expect(pendingReports.length).toBeGreaterThan(0);
  const statuses = page.getByRole("region", { name: "Detail rekam" }).getByText("Menunggu tindak lanjut", { exact: true });
  await expect(statuses).toHaveCount(pendingReports.length);
  await expect(statuses.first()).toBeVisible();
  await expect(page.getByText(symptoms, { exact: true })).toHaveCount(0);
  await expect(page.getByText("Tindak lanjuti laporan", { exact: true })).toHaveCount(0);
});

test("staff can switch villages, and village scope survives navigation", async ({ page }) => {
  await signIn(page, "Petugas");
  const village = page.getByRole("combobox", { name: "Filter desa" });
  await expect(village).toHaveValue("");
  await village.selectOption("randegansari");
  await page.getByRole("link", { name: "Skrining", exact: true }).click();
  await expect(village).toHaveValue("randegansari");
  const rina = page.getByRole("button", { name: /Rina Lestari/ });
  const result = page.getByRole("combobox", { name: "Status pemeriksaan", exact: true });
  await expect(rina).toBeVisible();
  await page.getByRole("button", { name: "Filter", exact: true }).click();
  await result.selectOption({ label: "Belum diklasifikasikan" });
  await expect(rina).toContainText("Positif");
  await result.selectOption({ label: "Positif TB-SO" });
  await expect(rina).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Tri Mulyani/ })).toHaveCount(0);
  await village.selectOption("kesamben-wetan");
  await expect(page.getByRole("button", { name: /Tri Mulyani/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /Rina Lestari/ })).toHaveCount(0);
  await page.getByLabel("Cari data").fill("tidak ada warga dengan nama ini");
  await expect(page.getByText("Tidak ada hasil", { exact: true })).toBeVisible();
});

test("contact filters and compact biodata work in the staff split view", { tag: "@cross-browser" }, async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await signIn(page, "Petugas");
  await page.getByRole("link", { name: "Kontak erat", exact: true }).click();
  const list = page.getByRole("region", { name: "Daftar rekam", exact: true });
  const search = list.getByRole("searchbox", { name: "Cari data", exact: true });
  const filter = list.getByRole("button", { name: "Filter", exact: true });
  await expect(filter).toHaveAttribute("aria-expanded", "false");
  await search.fill("Budi Santoso");
  const row = list.getByRole("button", { name: /^Budi Santoso/ });
  await row.click();
  await expect(row).toHaveAttribute("aria-current", "true");
  await expect(filter).toHaveAttribute("aria-expanded", "false");
  await filter.focus();
  await page.keyboard.press("Enter");
  await expect(filter).toBeFocused();
  const status = list.getByRole("combobox", { name: "Status", exact: true });
  await status.selectOption("assessmentNegative");
  await expect(list.getByRole("combobox", { name: "Kelompok usia", exact: true })).toHaveCount(0);
  await filter.click();
  await expect(list.getByRole("group", { name: "Filter aktif", exact: true })).toHaveText("Negatif");
  await expect(search).toHaveValue("Budi Santoso");
  await expect(row).toHaveAttribute("aria-current", "true");
  const response = await page.request.get("/api/workspace");
  const { data } = await response.json() as { data: Workspace };
  const contact = data.cases.find(({ kind, person }) => kind === "contact" && person.name === "Budi Santoso");
  if (!contact) throw new Error("Missing seeded contact for Budi Santoso");
  const facts = page.locator(".staff-biodata");
  await expect(facts.locator("summary")).toContainText(`Kesambenwetan · NIK •••• ${contact.person.nik.slice(-4)}`);
  await expect(facts.getByText(contact.person.nik, { exact: true })).toBeHidden();
  await facts.getByText("Biodata", { exact: true }).click();
  await expect(facts.getByText(contact.person.nik, { exact: true })).toBeVisible();
  await expect(facts.getByText("Kelompok usia", { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Kembali ke daftar", exact: true }).click();
  await expect(row).toBeFocused();
  await expect(filter).toHaveAttribute("aria-expanded", "false");
  await expect(list.getByRole("group", { name: "Filter aktif", exact: true })).toHaveText("Negatif");
});

test("staff calendar fits all seven columns inside its card on narrow screens", { tag: "@cross-browser" }, async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await signIn(page, "Petugas");
  await page.getByRole("link", { name: "Pasien", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Pasien TB", exact: true })).toBeVisible();
  await page.getByRole("button", { name: /^Dewi Anggraini/ }).click();

  const calendar = page.getByRole("region", { name: "Kalender minum obat" });
  await calendar.scrollIntoViewIfNeeded();
  await expect(calendar.getByText("Min", { exact: true })).toBeInViewport({ ratio: 1 });
  for (const width of [320, 360, 374, 375, 380, 390]) {
    await page.setViewportSize({ width, height: 800 });
    const layout = await calendar.evaluate((card) => {
      const bounds = card.getBoundingClientRect();
      const days = Array.from(card.querySelectorAll(".resident-day"), (day) => day.getBoundingClientRect());
      return {
        visible: bounds.left >= 0 && bounds.right <= window.innerWidth,
        count: days.length,
        contained: days.every((day) => day.left >= bounds.left && day.right <= bounds.right),
        smallest: Math.min(...days.map((day) => Math.min(day.width, day.height))),
      };
    });
    expect(layout.visible).toBe(true);
    expect(layout.count).toBeGreaterThan(27);
    expect(layout.contained, `Calendar buttons at ${width}px`).toBe(true);
    expect(layout.smallest).toBeGreaterThanOrEqual(44);
  }
});

test("the mobile staff navigation leaves the focused screening action visible", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, "Petugas");
  await page.getByRole("link", { name: "Skrining", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Skrining mandiri", exact: true })).toBeVisible();
  await page.getByRole("button", { name: /^Tri Mulyani/ }).click();

  const save = page.getByRole("button", { name: "Simpan hasil", exact: true });
  const nav = page.getByRole("navigation", { name: "Ruang layanan" });
  const remainingSpace = async () => {
    const [saveBox, navBox] = await Promise.all([save.boundingBox(), nav.boundingBox()]);
    if (!saveBox || !navBox) throw new Error("Missing screening save button or staff navigation");
    return navBox.y - saveBox.y - saveBox.height;
  };

  await page.getByLabel("Keterangan", { exact: true }).focus();
  await page.evaluate((offset) => window.scrollBy(0, offset), -42 - await remainingSpace());
  await expect.poll(remainingSpace).toBeLessThan(0);
  await page.keyboard.press("Tab");
  await expect(save).toBeFocused();
  await expect.poll(remainingSpace).toBeGreaterThanOrEqual(0);
});

test("staff enrolls a clinical patient while pending, confirms a later subtype, and converts a contact", async ({ page, playwright, request }) => {
  test.setTimeout(75_000);
  const unique = String(Date.now());
  const short = unique.slice(-8);
  const name = "Pasien Uji " + short;
  const contactName = "Kontak Uji " + short;
  const code = "8" + unique;
  const villageId = "driyorejo";
  const detail = "Keterangan gejala sintetis untuk pengujian.";
  const resident = await mutate(request, {
    action: "register", name, nik: "971" + unique, phone: "081" + unique.slice(-10), email: "staff-qa-" + unique + "@example.test",
    password: "Uji-Puskesmas-2026!", gender: "Perempuan", address: "Alamat sintetis untuk pengujian", villageId, dateOfBirth: "1989-04-05",
  });
  await mutate(request, {
    action: "submit-screening", consent: true,
    answers: Object.fromEntries(resident.questions.map(({ id }, index) => [id, index === 0 || id === "hiv"])),
    details: { [resident.questions[0].id]: detail },
  });

  await signIn(page, "Petugas");
  await page.getByRole("combobox", { name: "Filter desa" }).selectOption(villageId);
  await page.getByRole("link", { name: "Skrining", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Skrining mandiri", exact: true })).toBeVisible();
  const filter = page.getByRole("button", { name: "Filter", exact: true });
  await filter.click();
  const screeningRow = page.getByRole("button", { name: new RegExp("^" + name) });
  const resultFilter = page.getByRole("combobox", { name: "Status pemeriksaan", exact: true });
  const hivFilter = page.getByRole("combobox", { name: "HIV", exact: true });
  const diabetesFilter = page.getByRole("combobox", { name: "Diabetes", exact: true });
  for (const label of ["Terduga TB", "Menunggu hasil", "Negatif", "Positif TB-SO", "Positif TB-RO", "Belum diklasifikasikan"]) {
    await expect(resultFilter.getByRole("option", { name: label, exact: true })).toHaveCount(1);
  }
  await resultFilter.selectOption("pending");
  await expect(screeningRow).toHaveCount(0);
  await resultFilter.selectOption("unexamined");
  await hivFilter.selectOption("no");
  await expect(screeningRow).toHaveCount(0);
  await hivFilter.selectOption("yes");
  await diabetesFilter.selectOption("no");
  await page.getByRole("combobox", { name: "Kelompok usia", exact: true }).selectOption("adult");
  await expect(screeningRow).toContainText("Dewasa");
  await filter.click();
  const activeFilters = page.getByRole("group", { name: "Filter aktif", exact: true });
  await expect(activeFilters.getByText("HIV: Ya", { exact: true })).toBeVisible();
  await expect(activeFilters.getByText("Diabetes: Tidak", { exact: true })).toBeVisible();
  await screeningRow.click();
  const answers = page.getByRole("heading", { name: "Jawaban skrining" }).locator("..");
  await expect(answers.getByRole("listitem")).toHaveCount(16);
  await expect(answers.getByText(detail, { exact: true })).toBeVisible();
  const screeningStatus = page.getByRole("combobox", { name: "Status pemeriksaan", exact: true });
  await expect(screeningStatus).toHaveValue("unexamined");
  await screeningStatus.selectOption("pending");
  await expect(page.getByText("Tes sudah dilakukan. Hasil masih ditunggu.", { exact: true })).toBeVisible();
  await page.getByLabel("Keterangan", { exact: true }).fill("Sampel pemeriksaan sintetis sudah diterima.");
  await page.getByRole("button", { name: "Simpan hasil", exact: true }).click();
  await expect(page.getByText("Menunggu hasil", { exact: true }).filter({ visible: true })).toBeVisible();
  await page.getByRole("checkbox", { name: "Diagnosis klinis TB sudah dikonfirmasi oleh petugas." }).check();
  await page.getByRole("button", { name: "Tambah pasien", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Terapi OAT", exact: true })).toBeVisible();
  await expect(page.getByText("Terdiagnosis klinis", { exact: true })).toBeVisible();

  await page.getByText("Skrining terkait", { exact: true }).click();
  await expect(page.getByText("Jawaban Warga · HIV Ya · Diabetes Tidak", { exact: true })).toBeVisible();
  await expect(page.getByRole("combobox", { name: "HIV", exact: true })).toHaveValue("unknown");
  await page.getByRole("combobox", { name: "HIV", exact: true }).selectOption("no");
  await page.getByRole("combobox", { name: "Diabetes", exact: true }).selectOption("yes");
  await page.getByRole("button", { name: "Simpan profil pasien", exact: true }).click();
  await expect(page.getByText("Profil pasien tersimpan.", { exact: true })).toBeVisible();

  const expectedEnd = offsetDays(resident.today, 179);
  await page.getByLabel("Nomor Obat", { exact: true }).fill(code);
  await page.getByLabel("Tanggal mulai", { exact: true }).fill(resident.today);
  await page.getByRole("button", { name: "Simpan pengobatan", exact: true }).click();
  await expect(page.getByText("Ubah pengaturan pengobatan", { exact: true })).toBeVisible();
  const activated = await mutate(request, { action: "activate-treatment", code, kind: "patient" });
  const patient = activated.cases.find((record) => record.kind === "patient");
  if (!patient) throw new Error("Missing enrolled patient");
  expect(patient).toMatchObject({ activated: true, status: "pending", endDate: expectedEnd, diagnosis: "clinical" });
  await mutate(request, { action: "log-dose", caseId: patient?.id, date: resident.today, taken: true });
  await page.getByRole("button", { name: "Muat ulang data", exact: true }).click();
  await expect(page.getByText("On treatment", { exact: true }).first()).toBeVisible();
  await page.getByText("Loss to follow up", { exact: true }).click();
  await page.getByRole("checkbox", { name: "Saya sudah meninjau rekam pengobatan ini." }).check();
  await page.getByRole("button", { name: "Tandai Loss to follow up", exact: true }).click();
  await expect(page.getByText("Loss to follow up", { exact: true }).first()).toBeVisible();
  const blockedDose = await request.post("/api/workspace", { data: {
    action: "log-dose", caseId: patient.id, courseId: patient.courseId, date: resident.today, taken: false,
  } });
  expect(blockedDose.status()).toBe(409);
  await page.getByRole("button", { name: "Lanjutkan pengobatan", exact: true }).click();
  await expect(page.getByText("On treatment", { exact: true }).first()).toBeVisible();

  const symptoms = "Mual ringan dalam skenario sintetis.";
  const internalNote = "Tindak lanjut fiktif oleh petugas penguji.";
  await mutate(request, { action: "create-side-effect", caseId: patient?.id, onsetDate: resident.today, symptoms });
  await page.getByRole("button", { name: "Muat ulang data", exact: true }).click();
  await expect(page.getByText(symptoms, { exact: true })).toBeVisible();
  await page.getByText("Tindak lanjuti laporan", { exact: true }).click();
  await page.getByLabel("Status laporan", { exact: true }).selectOption("reviewed");
  await page.getByLabel("Catatan internal", { exact: true }).fill(internalNote);
  await page.getByRole("button", { name: "Simpan tindak lanjut", exact: true }).click();
  await expect(page.getByText("Tindak lanjut laporan tersimpan.", { exact: true })).toBeVisible();
  const residentReview = await request.get("/api/workspace");
  const { data: residentState } = await residentReview.json() as { data: Workspace };
  expect(residentState.cases.find(({ id }) => id === patient?.id)?.sideEffects[0]).toMatchObject({ status: "reviewed", notes: "" });

  await page.getByText("Tambah jadwal kontrol", { exact: true }).click();
  await page.getByLabel("Tanggal kontrol", { exact: true }).fill(resident.today);
  await page.getByLabel("Jam kontrol", { exact: true }).fill("14:35");
  await page.getByLabel("Lokasi kontrol (opsional)", { exact: true }).fill("Gedung A");
  await page.getByRole("button", { name: "Simpan jadwal", exact: true }).click();
  const appointment = page.getByRole("listitem").filter({ hasText: "14.35 WIB" });
  await expect(appointment).toBeVisible();
  await appointment.getByText("Ubah jadwal atau kehadiran", { exact: true }).click();
  await appointment.getByLabel("Jam kontrol", { exact: true }).fill("15:05");
  await appointment.getByLabel("Catatan kontrol", { exact: true }).fill("Ruang konsultasi dua.");
  await expect(appointment.getByLabel("Lokasi kontrol (opsional)", { exact: true })).toHaveValue("Gedung A");
  await appointment.getByLabel("Lokasi kontrol (opsional)", { exact: true }).fill("Gedung B");
  await appointment.getByRole("button", { name: "Simpan perubahan", exact: true }).click();
  const moved = page.getByRole("listitem").filter({ hasText: "15.05 WIB" });
  await expect(moved.getByText("Dijadwalkan ulang", { exact: true })).toBeVisible();
  await moved.getByText("Ubah jadwal atau kehadiran", { exact: true }).click();
  await expect(moved.getByLabel("Lokasi kontrol (opsional)", { exact: true })).toHaveValue("Gedung B");
  await expect(moved.getByLabel("Catatan kontrol", { exact: true })).toHaveValue("Ruang konsultasi dua.");
  await moved.getByLabel("Catatan kontrol", { exact: true }).fill("Ruang konsultasi tiga.");
  await moved.getByRole("button", { name: "Simpan perubahan", exact: true }).click();
  await expect(moved.getByText("Ruang konsultasi tiga.", { exact: true }).filter({ visible: true })).toBeVisible();
  await expect(moved.getByText("Gedung B", { exact: true })).toBeVisible();
  await expect(moved.getByText("Dijadwalkan ulang", { exact: true })).toBeVisible();
  await moved.getByText("Ubah jadwal atau kehadiran", { exact: true }).click();
  await moved.getByRole("combobox", { name: "Status kehadiran", exact: true }).selectOption("attended");
  await moved.getByRole("button", { name: "Simpan perubahan", exact: true }).click();
  await expect(moved.getByText("Hadir", { exact: true }).filter({ visible: true })).toBeVisible();

  await page.getByRole("link", { name: "Skrining", exact: true }).click();
  // The screening changed status while the original list kept its filters.
  await filter.click();
  await expect(resultFilter).toHaveValue("unexamined");
  await expect(screeningRow).toHaveCount(0);
  await resultFilter.selectOption("");
  await filter.click();
  await screeningRow.click();
  await screeningStatus.selectOption("positive_ro");
  await page.getByLabel("Keterangan", { exact: true }).fill("Hasil contoh dikonfirmasi oleh petugas uji.");
  await page.getByRole("button", { name: "Simpan hasil", exact: true }).click();
  await expect(page.getByText("Positif TB-RO", { exact: true }).filter({ visible: true })).toBeVisible();
  const beforeConfirmation = await page.request.get("/api/workspace");
  const { data: before } = await beforeConfirmation.json() as { data: Workspace };
  expect(before.cases.find(({ id }) => id === patient.id)).toMatchObject({ courseId: patient.courseId, diagnosis: "clinical" });
  await page.getByRole("checkbox", { name: "Terapkan diagnosis TB-RO pada rekam pasien yang terhubung." }).check();
  await page.getByRole("button", { name: "Konfirmasi diagnosis pasien", exact: true }).click();
  await expect(page.getByRole("button", { name: "Konfirmasi diagnosis pasien", exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Lihat data pasien", exact: true }).click();
  await expect(page.getByText("TB-RO", { exact: true })).toBeVisible();
  await expect(moved.getByText("Hadir", { exact: true }).filter({ visible: true })).toBeVisible();
  const afterConfirmation = await page.request.get("/api/workspace");
  const { data: after } = await afterConfirmation.json() as { data: Workspace };
  expect(after.cases.find(({ id }) => id === patient.id)).toMatchObject({
    courseId: patient.courseId, diagnosis: "tb_ro", doses: [{ date: resident.today, taken: true }], health: { hiv: false, diabetes: true },
  });

  await page.getByRole("link", { name: "Skrining", exact: true }).click();
  await screeningRow.click();
  await screeningStatus.selectOption("positive_so");
  await page.getByRole("button", { name: "Simpan hasil", exact: true }).click();
  const confirmCorrection = page.getByRole("checkbox", { name: "Terapkan diagnosis TB-SO pada rekam pasien yang terhubung." });
  await expect(confirmCorrection).not.toBeChecked();
  await page.getByRole("button", { name: "Lihat data pasien", exact: true }).click();
  await expect(page.getByText("TB-RO", { exact: true })).toBeVisible();
  await confirmCorrection.check();
  await page.getByRole("button", { name: "Konfirmasi diagnosis pasien", exact: true }).click();
  await expect(page.getByText("TB-SO", { exact: true })).toBeVisible();
  await expect(moved.getByText("Hadir", { exact: true }).filter({ visible: true })).toBeVisible();
  const corrected = await page.request.get("/api/workspace");
  const { data: finalWorkspace } = await corrected.json() as { data: Workspace };
  expect(finalWorkspace.cases.find(({ id }) => id === patient.id)).toMatchObject({
    courseId: patient.courseId, diagnosis: "tb_so", doses: [{ date: resident.today, taken: true }], health: { hiv: false, diabetes: true },
  });

  await page.getByRole("button", { name: "Tambah kontak erat", exact: true }).click();
  await expect(page.getByLabel("Pasien terkait", { exact: true })).toHaveValue(name);
  await page.getByLabel("Nama lengkap", { exact: true }).fill(contactName);
  await page.getByLabel("NIK", { exact: true }).fill("972" + unique);
  await page.getByLabel("Nomor telepon", { exact: true }).fill("082" + unique.slice(-10));
  await page.getByRole("combobox", { name: "Jenis kelamin", exact: true }).selectOption("Laki-laki");
  await page.getByLabel("Alamat", { exact: true }).fill("Alamat kontak sintetis");
  await page.getByRole("button", { name: "Simpan kontak erat", exact: true }).click();
  await expect(page.getByRole("heading", { name: contactName, exact: true })).toBeVisible();
  await expect(page.getByText("Pasien sumber", { exact: true }).first()).toBeVisible();
  await page.getByRole("button", { name: "Lihat pasien sumber", exact: true }).click();
  const relatedContact = page.getByRole("button", { name: contactName, exact: true });
  const viewport = page.viewportSize();
  await page.setViewportSize({ width: 320, height: 800 });
  await expect(relatedContact).toBeVisible();
  expect((await relatedContact.boundingBox())?.width).toBeGreaterThan(120);
  await relatedContact.click();
  await expect(page.getByRole("heading", { name: contactName, exact: true })).toBeVisible();
  if (viewport) await page.setViewportSize(viewport);

  const contactRequest = await playwright.request.newContext({ baseURL: new URL(page.url()).origin });
  try {
    const correctPhone = "085" + unique.slice(-10);
    const registered = await mutate(contactRequest, {
      action: "register", name: contactName, nik: "972" + unique, phone: correctPhone, email: "contact-qa-" + unique + "@example.test",
      password: "Uji-Puskesmas-2026!", gender: "Laki-laki", address: "Alamat kontak sintetis", villageId, dateOfBirth: "1996-11-02",
    });
    expect(registered.cases).toHaveLength(0);
    const linkAccount = page.getByRole("button", { name: "Tautkan akun Warga", exact: true });
    await linkAccount.click();
    await expect(page.getByRole("alert").filter({ hasText: "NIK, nomor telepon, dan desa harus cocok dengan akun Warga." })).toBeVisible();
    await page.getByText("Koreksi data untuk penautan", { exact: true }).click();
    await page.getByLabel("Nomor telepon kontak", { exact: true }).fill(correctPhone);
    await page.getByRole("button", { name: "Simpan koreksi", exact: true }).click();
    await page.locator(".staff-biodata summary").click();
    await expect(page.locator(".staff-biodata").getByText(correctPhone, { exact: true })).toBeVisible();
    await linkAccount.click();
    await expect(page.getByText("Terhubung", { exact: true })).toBeVisible();

    const assessmentStatus = page.getByRole("combobox", { name: "Status pemeriksaan", exact: true });
    await assessmentStatus.selectOption("negative");
    await page.getByRole("button", { name: "Simpan pemeriksaan", exact: true }).click();
    await expect(page.getByText("Pemeriksaan negatif", { exact: true })).toBeVisible();
    await expect(page.getByText("TPT Belum mulai", { exact: true })).toBeVisible();
    const tptCode = "6" + unique;
    await page.getByLabel("Nomor Obat", { exact: true }).fill(tptCode);
    await page.getByLabel("Tanggal mulai", { exact: true }).fill(resident.today);
    await page.getByRole("button", { name: "Simpan pengobatan", exact: true }).click();
    await expect(page.getByText("Ubah pengaturan pengobatan", { exact: true })).toBeVisible();
    const contactWorkspace = await mutate(contactRequest, { action: "activate-treatment", code: tptCode, kind: "contact" });
    const contact = contactWorkspace.cases.find((record) => record.kind === "contact");
    expect(contact).toMatchObject({ linked: true, assessment: "negative", endDate: offsetDays(resident.today, 89) });
    await mutate(contactRequest, { action: "log-dose", caseId: contact?.id, date: resident.today, taken: true });
    await page.getByRole("button", { name: "Muat ulang data", exact: true }).click();
    await expect(page.getByText("TPT On treatment", { exact: true })).toBeVisible();

    await page.getByText("Tambah jadwal kontrol", { exact: true }).click();
    await page.getByLabel("Tanggal kontrol", { exact: true }).fill(offsetDays(resident.today, 2));
    await page.getByLabel("Jam kontrol", { exact: true }).fill("08:45");
    await page.getByRole("button", { name: "Simpan jadwal", exact: true }).click();
    const preventiveAppointment = page.getByRole("listitem").filter({ hasText: "08.45 WIB" });
    await expect(preventiveAppointment.getByText("Terjadwal", { exact: true }).filter({ visible: true })).toBeVisible();

    await assessmentStatus.selectOption("positive");
    await page.getByRole("button", { name: "Simpan pemeriksaan", exact: true }).click();
    await expect(page.getByText("Pemeriksaan kontak erat tersimpan.", { exact: true })).toBeVisible();
    await page.getByRole("combobox", { name: "Diagnosis pasien", exact: true }).selectOption("tb_so");
    await page.getByRole("button", { name: "Tambah pasien", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Terapi OAT", exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { name: contactName, exact: true })).toBeVisible();

    const contactLink = page.getByRole("link", { name: "Kontak erat", exact: true });
    await contactLink.click();
    const contactRow = page.getByRole("button", { name: new RegExp(contactName) });
    await contactRow.click();
    const contactDetail = page.getByRole("region", { name: "Detail rekam", exact: true });
    await expect(contactDetail.getByText("Pemeriksaan positif", { exact: true })).toBeVisible();
    await expect(contactDetail.getByText("TPT ditutup", { exact: true })).toBeVisible();
    const history = page.getByRole("heading", { name: "Riwayat pengobatan" }).locator("..");
    await history.locator("details > summary").first().click();
    await expect(preventiveAppointment.getByText("Dibatalkan", { exact: true })).toBeVisible();
    await expect(page.getByText("Tambah jadwal kontrol", { exact: true })).toHaveCount(0);
    await expect(preventiveAppointment.getByText("Ubah jadwal atau kehadiran", { exact: true })).toHaveCount(0);

    await page.getByRole("button", { name: "Lihat data pasien", exact: true }).click();
    await page.getByText("Hapus pasien", { exact: true }).click();
    await page.getByRole("checkbox", { name: "Saya mengonfirmasi penghapusan permanen." }).check();
    await page.getByRole("button", { name: "Hapus permanen", exact: true }).click();
    await expect(page.getByText("Rekam perawatan telah dihapus.", { exact: true })).toBeVisible();
    await contactLink.click();
    await contactRow.click();
    await expect(contactDetail.getByText("TPT ditutup", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Lihat data pasien", exact: true })).toHaveCount(0);
  } finally {
    await contactRequest.dispose();
  }
});


test("staff filters care records by creation, first dose, and overlapping treatment dates", async ({ page }) => {
  await signIn(page, "Petugas");
  const response = await page.request.get("/api/workspace");
  const { data } = await response.json() as { data: Workspace };
  await page.getByRole("link", { name: "Pasien", exact: true }).click();
  const patient = page.getByRole("button", { name: /^Dewi Anggraini/ });
  const from = page.getByLabel("Dari tanggal", { exact: true });
  const to = page.getByLabel("Sampai tanggal", { exact: true });
  const basis = page.getByRole("combobox", { name: "Dasar periode", exact: true });
  const filter = page.getByRole("button", { name: "Filter", exact: true });
  await filter.click();
  await from.fill(data.today);
  await to.fill(data.today);
  await expect(patient).toBeVisible();
  await basis.selectOption("firstDose");
  await expect(patient).toHaveCount(0);
  await from.fill(offsetDays(data.today, -6));
  await to.fill(offsetDays(data.today, -6));
  await expect(patient).toBeVisible();
  await to.fill(offsetDays(data.today, -4));
  await from.fill(offsetDays(data.today, -5));
  await expect(patient).toHaveCount(0);
  await basis.selectOption("active");
  await expect(patient).toBeVisible();
  await basis.selectOption("created");
  await expect(patient).toHaveCount(0);

  await page.getByRole("link", { name: "Kontak erat", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Kontak erat", exact: true })).toBeVisible();
  await filter.click();
  await basis.selectOption("firstDose");
  await from.fill(offsetDays(data.today, -6));
  await to.fill(offsetDays(data.today, -6));
  const contact = page.getByRole("button", { name: /^Budi Santoso/ });
  await expect(contact).toBeVisible();
  await expect(contact).toContainText("Pemeriksaan negatif");
  await expect(contact).toContainText("TPT On treatment");

  await page.getByRole("link", { name: "Skrining", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Skrining mandiri", exact: true })).toBeVisible();
  await filter.click();
  await expect(basis).toHaveCount(0);
  await from.fill(offsetDays(data.today, 1));
  await expect(page.getByRole("button", { name: /^Tri Mulyani/ })).toHaveCount(0);
  await from.fill(data.today);
  await to.fill(data.today);
  await expect(page.getByRole("button", { name: /^Tri Mulyani/ })).toBeVisible();
});

test("staff verifies paused doses and starts a new course when a dose was missed", async ({ page }) => {
  await signIn(page, "Petugas");
  await page.getByRole("link", { name: "Pasien", exact: true }).click();
  const patientRow = page.getByRole("button", { name: /^Dewi Anggraini/ });
  const treatmentFilter = page.getByRole("combobox", { name: "Status pengobatan", exact: true });
  await page.getByRole("button", { name: "Filter", exact: true }).click();
  await page.getByRole("combobox", { name: "Status pasien", exact: true }).selectOption({ label: "Belum diklasifikasikan" });
  await treatmentFilter.selectOption({ label: "Mengulang" });
  await expect(patientRow).toContainText("Belum diklasifikasikan");
  await expect(patientRow).toContainText("Perlu verifikasi");
  await treatmentFilter.selectOption({ label: "Perlu verifikasi" });
  await expect(patientRow).toContainText("Mengulang");
  await patientRow.click();
  await expect(page.getByRole("heading", { name: "Dewi Anggraini", exact: true })).toBeVisible();
  const response = await page.request.get("/api/workspace");
  const { data } = await response.json() as { data: Workspace };
  const patient = data.cases.find((record) => record.kind === "patient" && record.person.name === "Dewi Anggraini");
  expect(patient?.firstDoseDate).toBeTruthy();
  const recordDetail = page.getByRole("region", { name: "Detail rekam", exact: true });
  await expect(recordDetail.getByText("Mengulang", { exact: true }).first()).toBeVisible();
  await expect(page.getByText(/tanggal tanpa catatan/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Tandai Tuntas" })).toHaveCount(0);
  await recordDetail.getByText("Loss to follow up", { exact: true }).click();
  await page.getByRole("checkbox", { name: "Saya sudah meninjau rekam pengobatan ini." }).check();
  await page.getByRole("button", { name: "Tandai Loss to follow up", exact: true }).click();
  await expect(recordDetail.getByText("Loss to follow up", { exact: true }).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Lanjutkan pengobatan", exact: true })).toHaveCount(0);
  const note = "Catatan sintetis hasil konfirmasi telepon.";
  await page.getByLabel("Hasil verifikasi", { exact: true }).selectOption("confirmed_missed");
  await page.getByLabel("Catatan tindak lanjut", { exact: true }).fill(note);
  await page.getByRole("button", { name: "Simpan verifikasi dosis", exact: true }).click();
  await expect(page.getByText(note, { exact: true })).toBeVisible();
  await expect(recordDetail.getByText("Loss to follow up", { exact: true }).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Lanjutkan pengobatan", exact: true })).toHaveCount(0);
  await page.getByText("Atur pengobatan ulang", { exact: true }).click();
  await page.getByLabel("Tanggal mulai pengobatan baru", { exact: true }).fill(data.today);
  await page.getByRole("button", { name: "Mulai pengobatan baru", exact: true }).click();
  await expect(recordDetail.getByText("Belum mulai", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("0 dari 180", { exact: true })).toBeVisible();
  const history = page.getByRole("heading", { name: "Riwayat pengobatan" }).locator("..");
  await history.locator("details > summary").first().click();
  await expect(history.getByRole("heading", { name: "Dosis terlewat terkonfirmasi", exact: true })).toBeVisible();
  await expect(history.getByText("Lihat tanggal dosis tercatat", { exact: true })).toBeVisible();
  await expect(history.getByRole("heading", { name: "Riwayat kontrol", exact: true })).toBeVisible();
});


test("staff confirms direct enrollment, rejects duplicate patients, and permanently deletes a care record", async ({ page }) => {
  const unique = String(Date.now());
  const name = "Pendaftaran Uji " + unique.slice(-8);
  await signIn(page, "Petugas");
  await page.getByRole("link", { name: "Pasien", exact: true }).click();
  await page.getByRole("button", { name: "Tambah pasien", exact: true }).click();
  const fillBiodata = async () => {
    await page.getByLabel("Nama lengkap", { exact: true }).fill(name);
    await page.getByLabel("NIK", { exact: true }).fill("973" + unique);
    await page.getByLabel("Nomor telepon", { exact: true }).fill("083" + unique.slice(-10));
    await page.getByRole("combobox", { name: "Jenis kelamin", exact: true }).selectOption("Tidak disebutkan");
    await page.getByLabel("Alamat", { exact: true }).fill("Alamat pendaftaran sintetis");
    await page.getByRole("combobox", { name: "Diagnosis pasien", exact: true }).selectOption("tb_so");
  };
  await fillBiodata();

  const confirmation = page.getByRole("checkbox", { name: "Diagnosis TB pasien sudah dikonfirmasi oleh tenaga kesehatan." });
  const submit = page.getByRole("button", { name: "Simpan pasien", exact: true });
  await submit.click();
  await expect(confirmation).not.toBeChecked();
  await expect(page.getByRole("heading", { name: "Tambah pasien", exact: true })).toBeVisible();

  await confirmation.check();
  await submit.click();
  await expect(page.getByRole("heading", { name, exact: true })).toBeVisible();
  await expect(page.getByText("Pasien berhasil ditambahkan.", { exact: true })).toBeVisible();
  const biodata = page.locator(".staff-biodata summary");
  await expect(biodata).toContainText("Belum diketahui");
  await expect(page.getByLabel("Tanggal lahir", { exact: true })).toHaveValue("");
  await page.getByLabel("Tanggal lahir", { exact: true }).fill("1994-11-03");
  await page.getByRole("button", { name: "Simpan profil pasien", exact: true }).click();
  await expect(biodata).toContainText("Dewasa");

  await page.getByRole("button", { name: "Kembali ke daftar", exact: true }).click();
  await page.getByRole("button", { name: "Tambah pasien", exact: true }).click();
  await fillBiodata();
  await confirmation.check();
  await submit.click();
  await expect(page.getByRole("alert").filter({ hasText: "sudah memiliki rekam perawatan" })).toBeVisible();
  await page.getByRole("button", { name: "Kembali", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Buang perubahan" }).click();
  await expect(page.getByRole("button", { name: new RegExp(name) })).toHaveCount(1);
  await page.getByRole("button", { name: new RegExp(name) }).click();
  await page.getByText("Hapus pasien", { exact: true }).click();
  await expect(page.getByText(/jadwal kontrol, catatan dosis, tindak lanjut/i)).toBeVisible();
  const deleteButton = page.getByRole("button", { name: "Hapus permanen", exact: true });
  await deleteButton.click();
  await expect(page.getByRole("heading", { name, exact: true })).toBeVisible();
  await page.getByRole("checkbox", { name: "Saya mengonfirmasi penghapusan permanen." }).check();
  await deleteButton.click();
  await expect(page.getByText("Rekam perawatan telah dihapus.", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: new RegExp(name) })).toHaveCount(0);
});
