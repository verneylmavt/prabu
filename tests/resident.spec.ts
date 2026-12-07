import { randomInt, randomUUID } from "node:crypto";
import { expect, test, type APIRequestContext } from "@playwright/test";
import type { Workspace } from "../lib/server/contracts";

function newResident() {
  const suffix = String(randomInt(1_000_000_000)).padStart(9, "0");
  return {
    name: "Warga Uji",
    nik: "0000000" + suffix,
    phone: "0800" + suffix,
    gender: "Perempuan",
    villageId: "kesamben-wetan",
    address: "Dusun Pengujian",
    email: "warga-" + randomUUID() + "@example.test",
    password: "PRABU-test2026!",
  };
}

async function action(request: APIRequestContext, name: string, fields: Record<string, unknown> = {}) {
  const response = await request.post("/api/workspace", { data: { action: name, ...fields } });
  const payload = await response.json() as { data?: Workspace; error?: string };
  expect(response.ok(), name + ": " + (payload.error ?? "OK")).toBeTruthy();
  if (!payload.data) throw new Error("Missing workspace after " + name);
  return payload.data;
}

async function readWorkspace(request: APIRequestContext) {
  const response = await request.get("/api/workspace");
  expect(response.ok()).toBeTruthy();
  return (await response.json() as { data: Workspace }).data;
}

function offsetDay(date: string, offset: number) {
  const time = new Date(date + "T00:00:00Z");
  time.setUTCDate(time.getUTCDate() + offset);
  return time.toISOString().slice(0, 10);
}

function calendarLabel(date: string) {
  return new Intl.DateTimeFormat("id-ID", {
    timeZone: "UTC",
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(new Date(date + "T00:00:00Z"));
}

test("a visitor can read the education page, register, submit screening and see staff review", async ({ page, playwright, baseURL }) => {
  const resident = newResident();
  await page.goto("/kenali-tb");
  await expect(page.getByRole("heading", { name: "Kenali TB" })).toBeVisible();
  await page.getByText("Bagaimana TB menular?", { exact: true }).click();
  await expect(page.getByText(/TB paru dapat menular melalui udara/)).toBeVisible();
  await expect(page.getByRole("link", { name: "World Health Organization" })).toHaveAttribute("href", /who\.int/);

  await page.getByRole("link", { name: "Mulai skrining", exact: true }).click();
  await expect(page).toHaveURL(/\/masuk\?tujuan=screening$/);
  await page.locator(".guest-signin").getByRole("button", { name: "Masuk", exact: true }).click();
  await page.getByRole("link", { name: "Daftar akun" }).click();
  await page.getByLabel("Nama lengkap").fill(resident.name);
  await page.getByLabel("NIK", { exact: true }).fill(resident.nik);
  await page.getByLabel("Nomor HP").fill(resident.phone);
  await page.getByLabel("Jenis kelamin").selectOption(resident.gender);
  await page.getByRole("combobox", { name: "Desa", exact: true }).selectOption(resident.villageId);
  await page.getByLabel("Alamat").fill(resident.address);
  await page.getByLabel("Berat badan (kg)").fill("60.5");
  await page.getByLabel("Tinggi badan (cm)").fill("163");
  await page.getByLabel("Email", { exact: true }).fill(resident.email);
  await page.getByLabel("Kata sandi", { exact: true }).fill(resident.password);
  await page.getByRole("button", { name: "Tampilkan kata sandi" }).click();
  await expect(page.getByLabel("Kata sandi", { exact: true })).toHaveAttribute("type", "text");
  await page.getByRole("button", { name: "Sembunyikan kata sandi" }).click();
  await page.getByRole("button", { name: "Daftar akun" }).click();
  await expect(page.getByRole("heading", { name: "Skrining mandiri", exact: true })).toBeVisible();
  await expect(page.getByText("Belum ada skrining yang dikirim.")).toBeVisible();

  const initial = await readWorkspace(page.request);
  expect(initial.user?.email).toBe(resident.email);
  expect(initial.user?.weight).toBe(60.5);
  expect(initial.user?.height).toBe(163);
  await page.getByRole("button", { name: "Lanjut", exact: true }).click();
  await expect(page.getByRole("main").getByRole("alert")).toHaveText("Pilih Ya atau Tidak untuk melanjutkan.");
  for (const [index, question] of initial.questions.entries()) {
    await expect(page.getByText(question.text, { exact: true })).toBeVisible();
    await page.getByRole("radio", { name: index === 0 ? "Ya" : "Tidak", exact: true }).check();
    await page.getByRole("button", { name: "Lanjut", exact: true }).click();
    if (index === 0) {
      await page.getByRole("button", { name: "Kembali", exact: true }).click();
      await expect(page.getByRole("radio", { name: "Ya", exact: true })).toBeChecked();
      await page.getByRole("button", { name: "Lanjut", exact: true }).click();
    }
  }
  await page.getByRole("button", { name: "Kirim skrining" }).click();
  await expect(page.getByRole("main").getByRole("alert")).toHaveText("Berikan persetujuan untuk mengirim jawaban.");
  await page.getByRole("checkbox", { name: /Saya setuju/ }).check();
  await page.getByRole("button", { name: "Kirim skrining" }).click();
  await expect(page.getByRole("heading", { name: "Skrining berhasil dikirim" })).toBeVisible();
  await expect(page.getByText("Belum diperiksa", { exact: true })).toBeVisible();

  const submitted = await readWorkspace(page.request);
  expect(submitted.screenings).toHaveLength(1);
  expect(submitted.screenings[0].answers).toEqual(Object.fromEntries(initial.questions.map(({ id }, index) => [id, index === 0])));
  const staff = await playwright.request.newContext({ baseURL });
  try {
    await action(staff, "demo", { role: "staff" });
    await action(staff, "update-screening", { screeningId: submitted.screenings[0].id, status: "pending" });
  } finally {
    await staff.dispose();
  }

  await page.reload();
  await expect(page.getByText("Menunggu hasil", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Keluar" }).click();
  await expect(page).toHaveURL(/\/$/);

  await page.goto("/masuk");
  await page.getByLabel("Email", { exact: true }).fill(resident.email);
  await page.getByLabel("Kata sandi", { exact: true }).fill(resident.password);
  await page.getByRole("button", { name: "Masuk", exact: true }).click();
  await expect(page.getByRole("heading", { name: resident.name })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Status skrining" })).toBeVisible();
  await expect(page.getByText("Menunggu hasil", { exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: "Obat hari ini" })).toHaveCount(0);
});

test("a resident can activate and renew preventive treatment, manage doses, and read reminders", async ({ page, playwright, baseURL }) => {
  const resident = newResident();
  const workspace = await action(page.request, "register", resident);
  const code = "999" + String(randomInt(1_000_000_000)).padStart(9, "0");
  const today = workspace.today;
  const yesterday = offsetDay(today, -1);
  const tomorrow = offsetDay(today, 1);
  const staff = await playwright.request.newContext({ baseURL });
  try {
    await action(staff, "demo", { role: "staff" });
    const enrolled = await action(staff, "create-contact", {
      name: resident.name, nik: resident.nik, phone: resident.phone,
      gender: resident.gender, villageId: resident.villageId, address: resident.address,
    });
    const record = enrolled.cases.find((care) => care.person.nik === resident.nik && care.kind === "contact");
    expect(record).toBeDefined();
    await action(staff, "configure-treatment", { caseId: record!.id, code, startDate: yesterday, endDate: offsetDay(today, 14) });
    const booked = await action(staff, "create-appointment", { caseId: record!.id, date: tomorrow, time: "08:30", notes: "Lokasi: Ruang TPT\nKontrol TPT QA" });
    const appointmentId = booked.appointments.find((entry) => entry.caseId === record!.id)!.id;
    await action(staff, "update-appointment", { appointmentId, status: "scheduled", time: "09:15" });
  } finally {
    await staff.dispose();
  }

  await page.goto("/ruang?tab=contacts");
  await expect(page.getByRole("heading", { name: "Kontak erat TB" })).toBeVisible();
  await page.getByLabel("Nomor obat", { exact: true }).fill("000000000000");
  await page.getByRole("button", { name: "Aktifkan", exact: true }).click();
  await expect(page.getByRole("alert").filter({ hasText: /Nomor obat tidak cocok/ })).toBeVisible();
  await page.getByLabel("Nomor obat", { exact: true }).fill(code);
  await page.getByRole("button", { name: "Aktifkan", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("Pemantauan berhasil diaktifkan.");
  await expect(page.getByText("Kontrol TPT QA", { exact: true })).toBeVisible();
  await expect(page.getByText("Pukul 09.15 WIB", { exact: true })).toBeVisible();
  await expect(page.getByText("Ruang TPT", { exact: true })).toBeVisible();
  await expect(page.getByText("Dijadwalkan ulang", { exact: true })).toBeVisible();

  await page.goto("/ruang");
  const dose = page.getByRole("button", { name: "Tandai dibaca: Pengingat minum obat", exact: true });
  await expect(dose).toBeVisible();
  await dose.click();
  await expect(dose).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("heading", { name: "Pengingat minum obat", exact: true })).toBeVisible();
  await expect(dose).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Jadwal kontrol Anda", exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: "Pengingat", exact: true }).locator("time")).toHaveAttribute("datetime", tomorrow);

  const logToday = page.getByRole("button", { name: "Catat minum obat" });
  await logToday.click();
  await expect(page.getByText("Sudah dicatat hari ini", { exact: true })).toBeVisible();
  await page.reload();
  await expect(logToday).toHaveCount(0);
  await page.goto("/ruang?tab=contacts");
  const calendar = page.getByRole("region", { name: "Kalender minum obat" });
  const monthShift = tomorrow.slice(0, 7) !== today.slice(0, 7);
  if (monthShift) await calendar.getByRole("button", { name: "Bulan berikutnya" }).click();
  await expect(calendar.getByRole("button", { name: calendarLabel(tomorrow) + ", terjadwal", exact: true })).toBeDisabled();
  if (monthShift) await calendar.getByRole("button", { name: "Bulan sebelumnya" }).click();

  await expect(calendar.getByText("Sudah ditandai diminum.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Batalkan tanda" })).toBeVisible();
  await page.getByRole("button", { name: "Batalkan tanda" }).click();
  await expect(page.getByText("Catatan minum obat dibatalkan.")).toBeVisible();

  if (yesterday.slice(0, 7) !== today.slice(0, 7)) await calendar.getByRole("button", { name: "Bulan sebelumnya" }).click();
  await calendar.getByRole("button", { name: calendarLabel(yesterday), exact: true }).click();
  await page.getByRole("button", { name: "Tandai sudah minum" }).click();
  await expect(calendar.getByRole("button", { name: calendarLabel(yesterday) + ", sudah diminum, tanggal dipilih", exact: true })).toBeVisible();
  const persisted = await readWorkspace(page.request);
  const contact = persisted.cases.find((care) => care.kind === "contact");
  expect(contact?.doses).toEqual([{ date: yesterday, taken: true }]);
  if (!contact) throw new Error("Missing first preventive treatment course");

  const nextCode = "998" + String(randomInt(1_000_000_000)).padStart(9, "0");
  const renewalStaff = await playwright.request.newContext({ baseURL });
  let nextCaseId: number;
  try {
    await action(renewalStaff, "demo", { role: "staff" });
    await action(renewalStaff, "update-treatment", { caseId: contact.id, status: "completed" });
    const renewed = await action(renewalStaff, "create-contact", {
      name: resident.name, nik: resident.nik, phone: resident.phone,
      gender: resident.gender, villageId: resident.villageId, address: resident.address,
    });
    const unlinked = renewed.cases.find((care) => care.person.nik === resident.nik && care.id !== contact.id);
    if (!unlinked) throw new Error("Missing second preventive treatment course");
    nextCaseId = unlinked.id;
    await action(renewalStaff, "configure-treatment", {
      caseId: nextCaseId, code: nextCode, startDate: today, endDate: offsetDay(today, 30),
    });
  } finally {
    await renewalStaff.dispose();
  }

  expect((await readWorkspace(page.request)).cases.map(({ id }) => id)).toEqual([contact.id]);
  await page.goto("/ruang");
  const nextAppointment = page.getByRole("heading", { name: "Kontrol berikutnya", exact: true });
  await expect(nextAppointment.locator("..").getByText("Kontrol TPT QA", { exact: true })).toBeVisible();

  await page.goto("/ruang?tab=contacts");
  const activateAnother = page.getByRole("button", { name: "Aktifkan nomor obat lain" });
  await expect(activateAnother).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByLabel("Nomor obat", { exact: true })).toHaveCount(0);
  await activateAnother.click();
  await page.getByLabel("Nomor obat", { exact: true }).fill(nextCode);
  await page.getByRole("button", { name: "Aktifkan", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("Pemantauan berhasil diaktifkan.");

  const course = page.getByRole("combobox", { name: "Periode pengobatan", exact: true });
  await expect(course).toHaveValue(String(nextCaseId));
  await expect(activateAnother).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByLabel("Nomor obat", { exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Tandai sudah minum" })).toBeVisible();
  await course.selectOption(String(contact.id));
  await expect(page.getByRole("button", { name: "Tandai sudah minum" })).toHaveCount(0);

  const assessmentStaff = await playwright.request.newContext({ baseURL });
  try {
    await action(assessmentStaff, "demo", { role: "staff" });
    await action(assessmentStaff, "update-contact", { caseId: nextCaseId, assessment: "positive" });
  } finally {
    await assessmentStaff.dispose();
  }

  await page.reload();
  await course.selectOption(String(nextCaseId));
  await expect(page.getByText("Perlu tindak lanjut", { exact: true })).toBeVisible();
  await expect(calendar).toBeVisible();
  await expect(page.getByRole("button", { name: "Tandai sudah minum" })).toHaveCount(0);
});

test("the demo resident can access the workspace and open the active TB medication calendar", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/masuk");
  await page.getByRole("button", { name: "Warga", exact: true }).click();
  await expect(page.getByRole("heading", { name: /^Dewi/ })).toBeVisible();
  await page.getByRole("navigation", { name: "Layanan warga" }).getByRole("link", { name: "Obat", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Pemantauan obat TB", exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: "Kalender minum obat" })).toBeVisible();
  await expect(page.getByText("Sedang berjalan", { exact: true })).toBeVisible();
  for (const width of [320, 390, 768, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    const calendar = page.getByRole("region", { name: "Kalender minum obat" });
    const day = await calendar.locator("button.resident-day").first().boundingBox();
    expect(day?.width).toBeGreaterThanOrEqual(44);
    expect(day?.height).toBeGreaterThanOrEqual(44);
    const dimensions = await calendar.locator(".resident-calendar-scroller").evaluate((grid) => ({
      available: grid.clientWidth, needed: grid.scrollWidth,
      page: document.documentElement.scrollWidth, viewport: window.innerWidth,
    }));
    expect(dimensions.needed).toBeLessThanOrEqual(dimensions.available);
    expect(dimensions.page).toBeLessThanOrEqual(dimensions.viewport);
  }
});

test("reminders and screening keep content inside their card edges", async ({ page }) => {
  await page.goto("/masuk");
  await page.getByRole("button", { name: "Warga", exact: true }).click();
  await expect(page.getByRole("heading", { name: /^Dewi/ })).toBeVisible();

  for (const tab of ["overview", "screening"]) {
    await page.goto("/ruang?tab=" + tab);
    const card = tab === "overview"
      ? page.getByRole("region", { name: "Pengingat", exact: true })
      : page.locator(".resident-screening-layout form");
    await expect(card).toBeVisible();
    for (const width of [320, 390, 768, 1280, 1440]) {
      await page.setViewportSize({ width, height: 844 });
      const gaps = await card.evaluate(element => {
        const frame = element.getBoundingClientRect();
        const blocks = Array.from(element.children, child => child.getBoundingClientRect())
          .filter(box => box.width && box.height);
        return [
          Math.min(...blocks.map(box => box.left - frame.left)),
          Math.min(...blocks.map(box => frame.right - box.right)),
          blocks[0].top - frame.top,
          frame.bottom - blocks[blocks.length - 1].bottom,
        ];
      });
      expect(Math.min(...gaps), `${tab} at ${width}px`).toBeGreaterThanOrEqual(width >= 768 ? 24 : 16);
    }
  }
});
