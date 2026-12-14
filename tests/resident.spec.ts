import { randomInt, randomUUID } from "node:crypto";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { Workspace } from "../lib/server/contracts";

function newResident() {
  const suffix = String(randomInt(1_000_000_000)).padStart(9, "0");
  return {
    name: "Warga Uji",
    nik: "0000000" + suffix,
    phone: "0800" + suffix,
    gender: "Perempuan",
    dateOfBirth: "1995-08-14",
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

async function signInDemoResident(page: Page) {
  await page.goto("/masuk");
  await page.getByRole("link", { name: "Warga", exact: true }).click();
  await page.getByRole("button", { name: "Coba dengan akun contoh", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Halo, Dewi Anggraini!", exact: true })).toBeVisible();
}

test("a guest can continue after Ya with an optional detail", async ({ page }) => {
  await page.goto("/masuk?tujuan=screening");
  await page.getByRole("radio", { name: "Ya", exact: true }).check();
  const detail = page.getByRole("textbox", { name: /^Keterangan/ });
  await expect(detail).toBeVisible();
  await page.getByRole("button", { name: "Lanjut", exact: true }).click();
  await expect(page.getByText(/^Pertanyaan 2 dari /)).toBeVisible();

  await page.getByRole("button", { name: "Kembali", exact: true }).click();
  await expect(detail).toHaveValue("");
  await detail.fill("Contoh keterangan untuk pengujian.");
  await page.getByRole("button", { name: "Lanjut", exact: true }).click();
  await expect(page.getByText("Pertanyaan 2 dari 16", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Kembali", exact: true }).click();
  await expect(detail).toHaveValue("Contoh keterangan untuk pengujian.");
});

test("a visitor can read the education page, register, submit screening and see staff review", { tag: "@cross-browser" }, async ({ page, playwright, baseURL }) => {
  const resident = newResident();
  await page.goto("/kenali-tb");
  await expect(page.getByRole("heading", { name: "Kenali TB" })).toBeVisible();
  await page.getByText("Bagaimana TB menular?", { exact: true }).click();
  await expect(page.getByText(/TB paru dapat menular melalui udara/)).toBeVisible();
  await expect(page.getByRole("link", { name: "World Health Organization" })).toHaveAttribute("href", /who\.int/);

  await page.getByRole("link", { name: "Mulai skrining", exact: true }).click();
  await expect(page).toHaveURL(/\/masuk\?tujuan=screening$/);
  await page.getByRole("radio", { name: "Ya", exact: true }).check();
  const answerDetail = "Contoh keterangan dari skrining tamu.";
  await page.getByRole("textbox", { name: /^Keterangan/ }).fill(answerDetail);
  await page.getByRole("button", { name: "Lanjut", exact: true }).click();
  await page.getByRole("radio", { name: "Ya", exact: true }).check();
  await page.locator(".guest-signin").getByRole("button", { name: "Masuk", exact: true }).click();
  await page.getByRole("link", { name: "Daftar akun warga", exact: true }).click();
  await page.getByLabel("Nama lengkap").fill(resident.name);
  await page.getByLabel("NIK", { exact: true }).fill(resident.nik);
  await page.getByLabel("Jenis kelamin").selectOption(resident.gender);
  await page.getByLabel("Tanggal lahir").fill(resident.dateOfBirth);
  await page.getByLabel("Berat badan (kg)", { exact: true }).fill("60.5");
  await page.getByLabel("Tinggi badan (cm)", { exact: true }).fill("163");
  await page.getByRole("button", { name: "Lanjut", exact: true }).click();
  await page.getByLabel("Nomor HP").fill(resident.phone);
  await page.getByRole("combobox", { name: "Desa", exact: true }).selectOption(resident.villageId);
  await page.getByRole("textbox", { name: "Alamat", exact: true }).fill(resident.address);
  await page.getByRole("button", { name: "Lanjut", exact: true }).click();
  await page.getByLabel("Email", { exact: true }).fill(resident.email);
  await page.getByLabel("Kata sandi", { exact: true }).fill(resident.password);
  await page.getByRole("button", { name: "Tampilkan kata sandi" }).click();
  await expect(page.getByLabel("Kata sandi", { exact: true })).toHaveAttribute("type", "text");
  await page.getByRole("button", { name: "Sembunyikan kata sandi" }).click();
  await page.getByRole("button", { name: "Daftar akun" }).click();
  await expect(page.getByRole("heading", { name: "Skrining mandiri", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Riwayat skrining" })).toHaveCount(0);

  const initial = await readWorkspace(page.request);
  expect(initial.user?.email).toBe(resident.email);
  expect(initial.user?.dateOfBirth).toBe(resident.dateOfBirth);
  expect(initial.user?.weight).toBe(60.5);
  expect(initial.user?.height).toBe(163);
  await page.getByRole("button", { name: "Lanjut", exact: true }).click();
  await expect(page.getByRole("main").getByRole("alert")).toHaveText("Pilih Ya atau Tidak.");
  await page.getByRole("button", { name: "Kembali", exact: true }).click();
  await expect(page.getByRole("radio", { name: "Ya", exact: true })).toBeChecked();
  await expect(page.getByRole("textbox", { name: /^Keterangan/ })).toHaveValue("");
  await page.getByRole("button", { name: "Kembali", exact: true }).click();
  await expect(page.getByRole("radio", { name: "Ya", exact: true })).toBeChecked();
  await expect(page.getByRole("textbox", { name: /^Keterangan/ })).toHaveValue(answerDetail);
  await page.getByRole("button", { name: "Lanjut", exact: true }).click();
  await page.getByRole("button", { name: "Lanjut", exact: true }).click();
  for (const question of initial.questions.slice(2)) {
    await expect(page.getByText(question.text, { exact: true })).toBeVisible();
    await page.getByRole("radio", { name: "Tidak", exact: true }).check();
    await page.getByRole("button", { name: "Lanjut", exact: true }).click();
  }
  await page.getByRole("button", { name: "Kirim skrining" }).click();
  await expect(page.getByRole("main").getByRole("alert")).toHaveText("Berikan persetujuan untuk mengirim jawaban.");
  await page.getByRole("checkbox", { name: /Saya setuju/ }).check();
  await page.getByRole("button", { name: "Kirim skrining" }).click();
  await expect(page.getByRole("heading", { name: "Skrining berhasil dikirim" })).toBeVisible();
  await expect(page.getByText("Terduga TB", { exact: true })).toBeVisible();
  await page.getByText("Lihat jawaban", { exact: true }).click();
  await expect(page.getByText(answerDetail, { exact: true })).toBeVisible();

  const submitted = await readWorkspace(page.request);
  expect(submitted.screenings).toHaveLength(1);
  expect(submitted.screenings[0].answers).toEqual(Object.fromEntries(initial.questions.map(({ id }, index) => [id, index < 2])));
  expect(submitted.screenings[0].details).toEqual({ [initial.questions[0].id]: answerDetail });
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
  await page.getByRole("link", { name: "Warga", exact: true }).click();
  await page.getByLabel("Email", { exact: true }).fill(resident.email);
  await page.getByLabel("Kata sandi", { exact: true }).fill(resident.password);
  await page.getByRole("button", { name: "Masuk", exact: true }).click();
  await expect(page.getByRole("heading", { name: resident.name })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Status skrining" })).toBeVisible();
  await expect(page.getByText("Menunggu hasil", { exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: "Obat hari ini" })).toHaveCount(0);
});

test("returning residents see history first and resume a guest draft across tabs", { tag: "@cross-browser" }, async ({ page }) => {
  const resident = newResident();
  const { questions } = await action(page.request, "register", resident);
  await action(page.request, "submit-screening", {
    answers: Object.fromEntries(questions.map(({ id }) => [id, false])), consent: true,
  });
  await page.goto("/ruang");
  await page.getByRole("button", { name: "Lihat riwayat" }).click();
  const history = page.getByRole("region", { name: "Riwayat skrining" });
  await expect(history).toBeVisible();
  await expect(page.getByRole("radio")).toHaveCount(0);
  await page.getByRole("button", { name: "Isi skrining baru" }).click();
  await expect(page.getByText("Pertanyaan 1 dari 16")).toBeVisible();
  await expect(history).toBeHidden();
  await page.getByRole("button", { name: "Kembali ke riwayat" }).click();
  await expect(history).toBeVisible();
  await page.getByRole("button", { name: "Isi skrining baru" }).click();
  const nav = page.getByRole("navigation", { name: "Ruang layanan" });
  await nav.getByRole("link", { name: "Beranda" }).click();
  await expect(page.getByRole("button", { name: "Lihat riwayat" })).toBeVisible();
  await nav.getByRole("link", { name: "Skrining" }).click();
  await expect(history).toBeVisible();
  await expect(page.getByRole("button", { name: "Isi skrining baru" })).toBeVisible();
  await page.getByRole("button", { name: "Keluar" }).click();
  await expect(page).toHaveURL(/\/$/);

  const signInFromGuest = async () => {
    await page.getByRole("button", { name: "Masuk", exact: true }).click();
    await page.getByLabel("Email", { exact: true }).fill(resident.email);
    await page.getByLabel("Kata sandi", { exact: true }).fill(resident.password);
    await page.getByRole("button", { name: "Masuk", exact: true }).click();
  };
  await page.getByRole("link", { name: "Skrining mandiri" }).click();
  await signInFromGuest();
  await expect(history).toBeVisible();
  await page.getByRole("button", { name: "Keluar" }).click();
  await expect(page).toHaveURL(/\/$/);

  await page.getByRole("link", { name: "Skrining mandiri" }).click();
  for (const question of questions.slice(0, 7)) {
    await expect(page.getByText(question.text, { exact: true })).toBeVisible();
    await page.getByRole("radio", { name: "Tidak" }).check();
    await page.getByRole("button", { name: "Lanjut", exact: true }).click();
  }
  await signInFromGuest();
  await expect(page.getByText("Pertanyaan 8 dari 16")).toBeVisible();
  await expect(page.locator(".resident-screening-intro")).toHaveCount(0);
  await page.getByRole("radio", { name: "Ya", exact: true }).check();
  await page.getByRole("textbox", { name: /^Keterangan/ }).fill("Catatan contoh");
  await nav.getByRole("link", { name: "Kenali TB" }).click();
  await expect(page.getByRole("heading", { name: "Kenali TB" })).toBeVisible();
  await nav.getByRole("link", { name: "Beranda" }).click();
  await page.getByRole("button", { name: "Lihat riwayat" }).click();
  await expect(history).toBeVisible();
  await page.getByRole("button", { name: "Lanjutkan skrining" }).click();
  await expect(page.getByText("Pertanyaan 8 dari 16")).toBeVisible();
  await expect(page.getByRole("textbox", { name: /^Keterangan/ })).toHaveValue("Catatan contoh");
  await page.getByRole("button", { name: "Kembali", exact: true }).click();
  await expect(page.getByRole("radio", { name: "Tidak" })).toBeChecked();
});

test("a resident can submit all 16 Ya answers without optional details", async ({ page }) => {
  const workspace = await action(page.request, "register", newResident());
  expect(workspace.questions).toHaveLength(16);
  await page.goto("/ruang?tab=screening");

  for (const { text } of workspace.questions) {
    await expect(page.getByText(text, { exact: true })).toBeVisible();
    await page.getByRole("radio", { name: "Ya", exact: true }).check();
    await expect(page.getByRole("textbox", { name: /^Keterangan \(opsional\)/ })).toBeVisible();
    await page.getByRole("button", { name: "Lanjut", exact: true }).click();
  }

  const consent = page.getByRole("checkbox", { name: /Saya setuju/ });
  const submit = page.getByRole("button", { name: "Kirim skrining" });
  await consent.check();
  await page.route("**/api/workspace", async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    await route.fulfill({ status: 503, json: { error: "Gagal mengirim. Coba lagi." } });
  });
  await submit.click();
  await expect(page.getByRole("main").getByRole("alert")).toHaveText("Gagal mengirim. Coba lagi.");
  await expect(consent).toBeChecked();
  await page.unroute("**/api/workspace");
  await submit.click();
  await expect(page.getByRole("heading", { name: "Skrining berhasil dikirim" })).toBeVisible();
  await page.getByText("Lihat jawaban", { exact: true }).click();
  const history = page.locator(".resident-screening-answers");
  await expect(history.getByText("Ya", { exact: true })).toHaveCount(16);
  await expect(history.locator("dd p")).toHaveCount(0);

  const { screenings } = await readWorkspace(page.request);
  expect(screenings).toHaveLength(1);
  expect(screenings[0].questionnaireVersion).toBe(3);
  expect(screenings[0].details).toEqual({});
});

test("linked contacts see separate statuses, can record treatment, and keep TPT history after conversion", { tag: "@cross-browser" }, async ({ page, playwright, baseURL }) => {
  const resident = newResident();
  const workspace = await action(page.request, "register", resident);
  const code = "999" + String(randomInt(1_000_000_000)).padStart(9, "0");
  const { today } = workspace;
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
    if (!record) throw new Error("Contact was not created");
    expect((await readWorkspace(page.request)).cases).toHaveLength(0);
    const caseId = record.id;
    await action(staff, "link-contact", { caseId });

    await page.goto("/ruang?tab=contacts");
    await expect(page.getByRole("heading", { name: "Kontak erat TB" })).toBeVisible();
    const contactStatus = page.getByRole("region", { name: "Status kontak erat", exact: true });
    await expect(contactStatus.getByText("Hasil pemeriksaan", { exact: true })).toBeVisible();
    await expect(contactStatus.getByText("Menunggu pemeriksaan", { exact: true })).toBeVisible();
    await expect(contactStatus.getByText("Status TPT", { exact: true })).toBeVisible();
    await expect(contactStatus.getByText("Belum dimulai", { exact: true })).toBeVisible();
    await expect(page.getByRole("region", { name: "Kalender minum obat" })).toHaveCount(0);

    await action(staff, "update-contact", { caseId, assessment: "negative" });
    const treatmentNote = "Catatan periode TPT untuk pengujian";
    const booked = await action(staff, "create-appointment", { caseId, date: tomorrow, time: "08:30", notes: "Lokasi: Ruang TPT\nKontrol TPT QA" });
    const appointmentId = booked.appointments.find((entry) => entry.caseId === caseId)!.id;

    await page.goto("/ruang");
    const reminders = page.getByRole("region", { name: "Pengingat", exact: true });
    const readChange = reminders.getByRole("button", { name: /^Tandai dibaca: Jadwal kontrol diubah/ });
    const toggle = reminders.getByRole("button", { name: "Tampilkan pengingat" });
    const tomorrowReminder = reminders.getByRole("heading", { name: "Jadwal kontrol · H-1", exact: true });
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await expect(tomorrowReminder).toBeHidden();
    const beforeExpand = (await readWorkspace(page.request)).reminders;
    await toggle.click();
    await expect(tomorrowReminder).toBeVisible();
    await expect(reminders.getByRole("heading", { name: "Jadwal kontrol · H-3", exact: true })).toHaveCount(0);
    await expect(reminders.getByRole("button", { name: /^Tandai dibaca: Jadwal kontrol · H-1/ })).toBeVisible();
    await reminders.getByRole("button", { name: "Sembunyikan pengingat" }).click();
    await expect(tomorrowReminder).toBeHidden();
    expect((await readWorkspace(page.request)).reminders).toEqual(beforeExpand);
    await expect(readChange).toHaveCount(0);
    await expect(page.getByText("08.30 WIB", { exact: true })).toBeVisible();
    await expect(page.getByText("Dijadwalkan ulang", { exact: true })).toHaveCount(0);

    await action(staff, "configure-treatment", { caseId, code, startDate: yesterday, notes: treatmentNote });
    await action(staff, "update-appointment", { appointmentId, status: "scheduled", time: "09:15" });

    await page.goto("/ruang?tab=contacts");
    await expect(contactStatus.getByText("Hasil negatif", { exact: true })).toBeVisible();
    await expect(contactStatus.getByText("Menunggu aktivasi", { exact: true })).toBeVisible();
    const codeInput = page.getByLabel("Nomor Obat", { exact: true });
    const activate = page.getByRole("button", { name: "Aktifkan", exact: true });
    await codeInput.fill("000000000000");
    await activate.click();
    await expect(page.getByRole("alert").filter({ hasText: /Nomor obat tidak cocok/ })).toBeVisible();
    await codeInput.fill(code);
    await activate.click();
    await expect(page.getByText("Pemantauan berhasil diaktifkan.", { exact: true })).toBeVisible();
    await expect(contactStatus.getByText("Menunggu dosis pertama", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Unggah video", exact: true })).toHaveCount(0);
    await expect(page.getByText("Kontrol TPT QA", { exact: true })).toBeVisible();
    await expect(page.getByText("09.15 WIB", { exact: true })).toBeVisible();
    await expect(page.getByText("Ruang TPT", { exact: true })).toBeVisible();
    await expect(page.getByText("Dijadwalkan ulang", { exact: true })).toBeVisible();

    await page.goto("/ruang");
    await expect(readChange).toBeVisible();
    await readChange.click();
    await expect(readChange).toHaveCount(0);

    const logToday = page.getByRole("button", { name: "Catat minum obat" });
    await logToday.click();
    await expect(page.getByText("Sudah dicatat hari ini", { exact: true })).toBeVisible();
    await page.reload();
    await expect(readChange).toHaveCount(0);
    await expect(reminders).toBeVisible();
    expect((await readWorkspace(page.request)).reminders.some(({ kind }) => kind === "dose")).toBe(false);
    await expect(logToday).toHaveCount(0);

    await page.goto("/ruang?tab=contacts");
    await expect(contactStatus.getByText("On treatment", { exact: true })).toBeVisible();
    const calendar = page.getByRole("region", { name: "Kalender minum obat" });
    const monthShift = tomorrow.slice(0, 7) !== today.slice(0, 7);
    if (monthShift) await calendar.getByRole("button", { name: "Bulan berikutnya" }).click();
    await expect(calendar.getByRole("button", { name: calendarLabel(tomorrow) + ", terjadwal", exact: true })).toBeDisabled();
    if (monthShift) await calendar.getByRole("button", { name: "Bulan sebelumnya" }).click();
    await expect(calendar.getByText("Sudah diminum.", { exact: true })).toBeVisible();

    await calendar.getByLabel("Pilih video", { exact: true }).setInputFiles({
      name: "video-tidak-valid.mp4", mimeType: "video/mp4", buffer: Buffer.from("invalid test video"),
    });
    await calendar.getByRole("button", { name: "Unggah video", exact: true }).click();
    await expect(calendar.getByRole("alert")).toHaveText("File MP4 tidak berisi video yang valid.");
    await expect(calendar.getByText("Sudah diminum.", { exact: true })).toBeVisible();
    expect((await readWorkspace(page.request)).cases.find(({ id }) => id === caseId)?.doses).toEqual([{ date: today, taken: true }]);

    await calendar.getByRole("button", { name: "Batalkan tanda", exact: true }).click();
    await expect(calendar.getByText("Catatan minum obat dibatalkan.")).toBeVisible();
    await calendar.getByRole("button", { name: "Tandai sudah minum", exact: true }).click();
    await expect(calendar.getByText("Catatan minum obat disimpan.")).toBeVisible();
    const persisted = (await readWorkspace(page.request)).cases.find(({ id }) => id === caseId);
    expect(persisted).toMatchObject({ firstDoseDate: today, endDate: offsetDay(today, 89) });

    const report = page.getByRole("region", { name: "Efek samping", exact: true });
    await report.getByText("Laporkan efek samping", { exact: true }).click();
    const symptoms = "Gejala contoh untuk pengujian laporan.";
    await report.getByLabel("Gejala yang dialami", { exact: true }).fill(symptoms);
    await report.getByLabel("Tanggal mulai gejala", { exact: true }).fill(today);
    await report.getByRole("button", { name: "Kirim laporan", exact: true }).click();
    await expect(report.getByText(symptoms, { exact: true })).toBeVisible();
    await expect(report.getByText("Menunggu tindak lanjut", { exact: true })).toBeVisible();

    const storedReport = (await readWorkspace(page.request)).cases.find(({ id }) => id === caseId)?.sideEffects[0];
    if (!storedReport) throw new Error("Side-effect report was not stored");
    await action(staff, "review-side-effect", { reportId: storedReport.id, status: "resolved", notes: "Catatan internal pengujian" });
    await action(staff, "update-contact", { caseId, assessment: "positive" });
    await action(staff, "convert-contact", { caseId, diagnosis: "tb_so" });

    await page.reload();
    await expect(contactStatus.getByText("Hasil positif", { exact: true })).toBeVisible();
    await expect(contactStatus.getByText("Ditutup", { exact: true })).toBeVisible();
    await expect(page.getByText("On treatment", { exact: true })).toHaveCount(0);
    const recordedDay = calendar.locator('button[aria-current="date"]');
    await recordedDay.focus();
    await page.keyboard.press("Enter");
    await expect(recordedDay).toBeFocused();
    await expect(calendar.getByText("Sudah diminum.", { exact: true })).toBeVisible();
    await expect(calendar.getByRole("button", { name: "Batalkan tanda", exact: true })).toHaveCount(0);
    await expect(calendar.getByRole("button", { name: "Unggah video", exact: true })).toHaveCount(0);
    await expect(page.getByText(treatmentNote, { exact: true })).toBeVisible();
    await expect(report.getByText("Selesai ditindaklanjuti", { exact: true })).toBeVisible();
    await expect(report.getByText("Catatan internal pengujian", { exact: true })).toHaveCount(0);
    await contactStatus.getByRole("link", { name: "Lihat terapi OAT" }).click();
    await expect(page.getByRole("heading", { name: "Pemantauan obat TB" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Terapi OAT" })).toBeVisible();
    await expect(page.getByText("TB-SO", { exact: true })).toBeVisible();
  } finally {
    await staff.dispose();
  }
});

test("Loss to follow up pauses dose edits and keeps the resident's history and appointments", async ({ page, playwright, baseURL }) => {
  const resident = newResident();
  const { today } = await action(page.request, "register", resident);
  const code = "995" + String(randomInt(1_000_000_000)).padStart(9, "0");
  const staff = await playwright.request.newContext({ baseURL });
  try {
    await action(staff, "demo", { role: "staff" });
    const patients = await action(staff, "create-patient", {
      name: resident.name, nik: resident.nik, phone: resident.phone, gender: resident.gender,
      dateOfBirth: resident.dateOfBirth, villageId: resident.villageId, address: resident.address,
      diagnosis: "clinical", confirmed: true,
    });
    const patient = patients.cases.find((care) => care.kind === "patient" && care.person.nik === resident.nik);
    if (!patient) throw new Error("Patient was not enrolled");
    const { id: caseId, courseId } = patient;
    const course = { caseId, courseId };
    await action(staff, "configure-treatment", { ...course, code, startDate: today });
    await action(page.request, "activate-treatment", { code, kind: "patient" });
    const dose = { ...course, date: today, taken: true };
    await action(page.request, "log-dose", dose);
    await action(staff, "create-appointment", { ...course, date: offsetDay(today, 1), time: "08:30", notes: "Kontrol pasien uji" });
    await action(staff, "pause-treatment", course);

    await page.goto("/ruang?tab=treatment");
    await expect(page.getByText("Loss to follow up", { exact: true })).toBeVisible();
    await expect(page.getByText(/Pencatatan dosis dijeda/)).toBeVisible();
    await expect(page.getByText("Terdiagnosis klinis", { exact: true })).toBeVisible();
    const calendar = page.getByRole("region", { name: "Kalender minum obat" });
    await expect(calendar.getByText("Sudah diminum.", { exact: true })).toBeVisible();
    await expect(calendar.getByRole("button", { name: "Tandai sudah minum", exact: true })).toHaveCount(0);
    await expect(calendar.getByRole("button", { name: "Batalkan tanda", exact: true })).toHaveCount(0);
    await expect(calendar.getByLabel("Pilih video", { exact: true })).toBeVisible();
    await expect(page.getByText("Kontrol pasien uji", { exact: true })).toBeVisible();
    await expect(page.getByText("Laporkan efek samping", { exact: true })).toBeVisible();

    const blocked = await page.request.post("/api/workspace", { data: { ...dose, action: "log-dose", taken: false } });
    expect(blocked.status()).toBe(409);

    await page.goto("/ruang");
    await expect(page.getByRole("heading", { name: "Kontrol berikutnya", exact: true })).toBeVisible();
    await expect(page.getByRole("region", { name: "Hari ini", exact: true })).toHaveCount(0);
    await page.getByRole("button", { name: "Tampilkan pengingat" }).click();
    await expect(page.getByRole("heading", { name: "Jadwal kontrol · H-1", exact: true })).toBeVisible();
    await expect(page.getByRole("region", { name: "Obat hari ini" })).toHaveCount(0);

    await action(staff, "resume-treatment", course);
    await page.goto("/ruang?tab=treatment");
    await expect(calendar.getByRole("button", { name: "Batalkan tanda", exact: true })).toBeVisible();
    const resumed = (await readWorkspace(page.request)).cases.find(({ id }) => id === caseId);
    expect(resumed).toMatchObject({ courseId, firstDoseDate: today, doses: [{ date: today, taken: true }] });
  } finally {
    await staff.dispose();
  }
});

test("the demo resident can access the workspace and open the active TB medication calendar", { tag: "@cross-browser" }, async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signInDemoResident(page);
  await page.getByRole("navigation", { name: "Ruang layanan" }).getByRole("link", { name: "Obat", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Pemantauan obat TB", exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: "Kalender minum obat" })).toBeVisible();
  await expect(page.getByText("Mengulang", { exact: true })).toBeVisible();
  for (const width of [320, 390, 768, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    const calendar = page.getByRole("region", { name: "Kalender minum obat" });
    const dimensions = await calendar.locator(".resident-calendar-scroller").evaluate((grid) => {
      const targets = Array.from(grid.querySelectorAll("button.resident-day"), (day) => {
        const { width, height } = day.getBoundingClientRect();
        return Math.min(width, height);
      });
      return {
        smallestTarget: targets.length ? Math.min(...targets) : 0,
        available: grid.clientWidth, needed: grid.scrollWidth,
        page: document.documentElement.scrollWidth, viewport: window.innerWidth,
      };
    });
    expect(dimensions.smallestTarget).toBeGreaterThanOrEqual(44);
    expect(dimensions.needed).toBeLessThanOrEqual(dimensions.available);
    expect(dimensions.page).toBeLessThanOrEqual(dimensions.viewport);
  }
});

test("reminders and screening keep content inside their card edges", async ({ page }) => {
  await signInDemoResident(page);

  for (const tab of ["overview", "screening"]) {
    await page.goto("/ruang?tab=" + tab);
    if (tab === "screening") {
      await expect(page.getByRole("heading", { name: "Skrining mandiri", exact: true })).toBeVisible();
      const start = page.getByRole("button", { name: "Isi skrining baru" });
      if (await start.isVisible()) await start.click();
    }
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
