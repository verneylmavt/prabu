import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { Workspace } from "../lib/server/contracts";

test.use({ actionTimeout: 8_000 });

async function signIn(page: Page, role: "Kader" | "Petugas") {
  await page.goto("/masuk");
  await page.getByRole("button", { name: role, exact: true }).click();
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

test("staff sees the follow-up queue first and a labeled navigation rail on desktop", async ({ page }) => {
  await signIn(page, "Petugas");
  const queue = page.getByRole("region", { name: "Perlu ditindaklanjuti" });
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
      expect(navBox.x + navBox.width).toBeLessThan(queueBox.x);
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

test("kader sees only the assigned village and cannot change screening results", async ({ page }) => {
  await signIn(page, "Kader");
  await expect(page.getByText("Kesamben Wetan", { exact: true })).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Filter desa" })).toHaveCount(0);
  await page.getByRole("link", { name: "Skrining", exact: true }).click();

  const ownVillageRecord = page.getByRole("button", { name: /Tri Mulyani/ });
  await expect(ownVillageRecord).toBeVisible();
  await expect(page.getByRole("button", { name: /Rina Lestari/ })).toHaveCount(0);
  await ownVillageRecord.click();

  await expect(page.getByRole("heading", { name: "Tri Mulyani" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Telepon" })).toHaveAttribute("href", "tel:080000000002");
  await expect(page.getByRole("heading", { name: "Jawaban skrining" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Simpan hasil" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Tambahkan sebagai pasien" })).toHaveCount(0);

  const workspaceResult = await page.request.get("/api/workspace");
  const { data } = await workspaceResult.json() as { data: Workspace };
  expect(data.screenings.every(({ person }) => person.villageId === "kesamben-wetan")).toBeTruthy();
  const screening = data.screenings.find(({ person }) => person.name === "Tri Mulyani");
  expect(screening).toBeDefined();
  const rejected = await page.request.post("/api/workspace", { data: {
    action: "update-screening", screeningId: screening?.id, status: "positive",
  } });
  expect(rejected.status()).toBe(403);

  await page.getByRole("link", { name: "Pasien", exact: true }).click();
  await page.getByRole("button", { name: /Dewi Anggraini/ }).click();
  const calendar = page.getByRole("region", { name: "Kalender minum obat" });
  await expect(calendar).toBeVisible();
  await calendar.getByRole("button", { name: "Bulan sebelumnya" }).click();
  await expect(calendar.getByRole("button", { name: "Tandai sudah minum" })).toHaveCount(0);
});

test("staff can switch villages, and village scope survives navigation", async ({ page }) => {
  await signIn(page, "Petugas");
  const village = page.getByRole("combobox", { name: "Filter desa" });
  await expect(village).toHaveValue("");
  await village.selectOption("randegansari");
  await page.getByRole("link", { name: "Skrining", exact: true }).click();
  await expect(village).toHaveValue("randegansari");
  await expect(page.getByRole("button", { name: /Rina Lestari/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /Tri Mulyani/ })).toHaveCount(0);
  await village.selectOption("kesamben-wetan");
  await expect(page.getByRole("button", { name: /Tri Mulyani/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /Rina Lestari/ })).toHaveCount(0);
  await page.getByLabel("Cari data").fill("tidak ada warga dengan nama ini");
  await expect(page.getByText("Tidak ada data yang sesuai")).toBeVisible();
});

test("staff can see all seven medication calendar columns at 320px", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await signIn(page, "Petugas");
  await page.getByRole("link", { name: "Pasien", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Pasien TB", exact: true })).toBeVisible();
  await page.getByRole("button", { name: /^Dewi Anggraini/ }).click();

  const calendar = page.getByRole("region", { name: "Kalender minum obat" });
  await calendar.scrollIntoViewIfNeeded();
  await expect(calendar.getByText("Min", { exact: true })).toBeInViewport({ ratio: 1 });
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

  await page.getByLabel("Catatan pemeriksaan", { exact: true }).focus();
  await page.evaluate((offset) => window.scrollBy(0, offset), -42 - await remainingSpace());
  await expect.poll(remainingSpace).toBeLessThan(0);
  await page.keyboard.press("Tab");
  await expect(save).toBeFocused();
  await expect.poll(remainingSpace).toBeGreaterThanOrEqual(0);
});

test("staff converts a screening, assigns treatment, records a visit, and converts a linked contact", async ({ page, request }) => {
  test.setTimeout(75_000);
  const unique = String(Date.now());
  const short = unique.slice(-8);
  const name = "Pasien Uji " + short;
  const contactName = "Kontak Uji " + short;
  const code = "8" + unique;
  const villageId = "driyorejo";
  const resident = await mutate(request, {
    action: "register", name, nik: "971" + unique, phone: "081" + unique.slice(-10), email: "staff-qa-" + unique + "@example.test",
    password: "Uji-Puskesmas-2026!", gender: "Perempuan", address: "Alamat sintetis untuk pengujian", villageId,
  });
  await mutate(request, {
    action: "submit-screening", consent: true,
    answers: Object.fromEntries(resident.questions.map(({ id }, index) => [id, index === 0])),
  });

  await signIn(page, "Petugas");
  await page.getByRole("combobox", { name: "Filter desa" }).selectOption(villageId);
  await page.getByRole("link", { name: "Skrining", exact: true }).click();
  await page.getByRole("button", { name: new RegExp(name) }).click();
  await expect(page.getByRole("button", { name: "Tambahkan sebagai pasien" })).toHaveCount(0);
  await page.getByRole("combobox", { name: "Status pemeriksaan", exact: true }).selectOption("positive");
  await page.getByLabel("Catatan pemeriksaan", { exact: true }).fill("Hasil contoh dikonfirmasi oleh petugas uji.");
  await page.getByRole("button", { name: "Simpan hasil", exact: true }).click();
  await expect(page.getByText("Hasil pemeriksaan tersimpan.")).toBeVisible();
  await page.getByRole("button", { name: "Tambahkan sebagai pasien", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Pengobatan TB", exact: true })).toBeVisible();

  const expectedEnd = new Date(resident.today + "T12:00:00Z");
  expectedEnd.setUTCDate(expectedEnd.getUTCDate() + 45);
  await page.getByLabel("Nomor obat", { exact: true }).fill(code);
  await page.getByLabel("Tanggal mulai", { exact: true }).fill(resident.today);
  await page.getByLabel("Perkiraan tanggal selesai", { exact: true }).fill(expectedEnd.toISOString().slice(0, 10));
  await page.getByRole("button", { name: "Simpan pengobatan", exact: true }).click();
  await expect(page.getByText("Ubah nomor atau rentang pengobatan", { exact: true })).toBeVisible();
  const activated = await mutate(request, { action: "activate-treatment", code, kind: "patient" });
  expect(activated.cases.find((record) => record.kind === "patient")?.activated).toBe(true);
  await page.getByRole("button", { name: "Muat ulang data", exact: true }).click();
  await expect(page.getByText("Dalam pengobatan", { exact: true }).first()).toBeVisible();

  await page.getByText("Tambah jadwal kontrol", { exact: true }).click();
  await page.getByLabel("Tanggal kontrol", { exact: true }).fill(resident.today);
  await page.getByLabel("Jam kontrol", { exact: true }).fill("14:35");
  await page.getByLabel("Lokasi kontrol (opsional)", { exact: true }).fill("Gedung A");
  await page.getByRole("button", { name: "Simpan jadwal", exact: true }).click();
  const appointment = page.getByRole("listitem").filter({ hasText: "14:35 WIB" });
  await expect(appointment).toBeVisible();
  await appointment.getByText("Ubah jadwal atau kehadiran", { exact: true }).click();
  await appointment.getByLabel("Jam kontrol", { exact: true }).fill("15:05");
  await appointment.getByLabel("Catatan kontrol", { exact: true }).fill("Ruang konsultasi dua.");
  await expect(appointment.getByLabel("Lokasi kontrol (opsional)", { exact: true })).toHaveValue("Gedung A");
  await appointment.getByLabel("Lokasi kontrol (opsional)", { exact: true }).fill("Gedung B");
  await appointment.getByRole("button", { name: "Simpan perubahan", exact: true }).click();
  const moved = page.getByRole("listitem").filter({ hasText: "15:05 WIB" });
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

  await page.getByRole("button", { name: "Tambah kontak erat", exact: true }).click();
  await expect(page.getByLabel("Pasien terkait", { exact: true })).toHaveValue(name);
  await page.getByLabel("Nama lengkap", { exact: true }).fill(contactName);
  await page.getByLabel("NIK", { exact: true }).fill("972" + unique);
  await page.getByLabel("Nomor telepon", { exact: true }).fill("082" + unique.slice(-10));
  await page.getByRole("combobox", { name: "Jenis kelamin", exact: true }).selectOption("Laki-laki");
  await page.getByLabel("Alamat", { exact: true }).fill("Alamat kontak sintetis");
  await page.getByRole("button", { name: "Simpan kontak erat", exact: true }).click();
  await expect(page.getByRole("heading", { name: contactName, exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Pasien terkait", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name, exact: true })).toBeVisible();
  await page.getByText("Tambah jadwal kontrol", { exact: true }).click();
  await page.getByLabel("Tanggal kontrol", { exact: true }).fill(expectedEnd.toISOString().slice(0, 10));
  await page.getByLabel("Jam kontrol", { exact: true }).fill("08:45");
  await page.getByRole("button", { name: "Simpan jadwal", exact: true }).click();
  const preventiveAppointment = page.getByRole("listitem").filter({ hasText: "08:45 WIB" });
  await expect(preventiveAppointment.getByText("Terjadwal", { exact: true }).filter({ visible: true })).toBeVisible();

  await page.getByRole("combobox", { name: "Status pemeriksaan", exact: true }).selectOption("positive");
  await page.getByRole("button", { name: "Simpan pemeriksaan", exact: true }).click();
  await expect(page.getByText("Pemeriksaan kontak erat tersimpan.", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Tambahkan sebagai pasien", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Pengobatan TB", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: contactName, exact: true })).toBeVisible();

  const contactLink = page.getByRole("link", { name: "Kontak erat", exact: true });
  await contactLink.click();
  const contactRow = page.getByRole("button", { name: new RegExp(contactName) });
  await contactRow.click();
  await expect(preventiveAppointment.getByText("Dibatalkan", { exact: true }).filter({ visible: true })).toBeVisible();
  await expect(page.getByText("Tambah jadwal kontrol", { exact: true })).toHaveCount(0);
  await preventiveAppointment.getByText("Ubah jadwal atau kehadiran", { exact: true }).click();
  await expect(preventiveAppointment.getByRole("option", { name: "Terjadwal", exact: true })).toHaveCount(0);

  await page.getByRole("button", { name: "Lihat data pasien", exact: true }).click();
  await page.getByText("Arsipkan pasien", { exact: true }).click();
  await page.getByRole("button", { name: "Ya, arsipkan", exact: true }).click();
  await expect(page.getByText("Data telah diarsipkan.", { exact: true })).toBeVisible();
  await contactLink.click();
  await contactRow.click();
  await expect(page.getByText("Rekam pasien telah diarsipkan.", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Lihat data pasien", exact: true })).toHaveCount(0);
});


test("staff records an overdue check-in follow-up without changing the treatment status", async ({ page }) => {
  await signIn(page, "Petugas");
  await page.getByRole("button", { name: /Dewi Anggraini.*Perlu verifikasi/ }).click();
  await expect(page.getByRole("heading", { name: "Dewi Anggraini", exact: true })).toBeVisible();
  await expect(page.getByText("Dalam pengobatan", { exact: true }).first()).toBeVisible();
  await expect(page.getByText(/tanggal tanpa catatan/)).toBeVisible();
  const note = "Catatan sintetis hasil konfirmasi telepon.";
  await page.getByLabel("Hasil tindak lanjut", { exact: true }).fill(note);
  await page.getByRole("button", { name: "Catat tindak lanjut", exact: true }).click();
  await expect(page.getByText("Tindak lanjut tersimpan.", { exact: true })).toBeVisible();
  await expect(page.getByText(note, { exact: true })).toBeVisible();
  await expect(page.getByText("Dalam pengobatan", { exact: true }).first()).toBeVisible();
});


test("staff can directly enroll and archive an externally confirmed patient", async ({ page }) => {
  const unique = String(Date.now());
  const name = "Pendaftaran Uji " + unique.slice(-8);
  await signIn(page, "Petugas");
  await page.getByRole("link", { name: "Pasien", exact: true }).click();
  await page.getByRole("button", { name: "Tambah pasien", exact: true }).click();
  await page.getByLabel("Nama lengkap", { exact: true }).fill(name);
  await page.getByLabel("NIK", { exact: true }).fill("973" + unique);
  await page.getByLabel("Nomor telepon", { exact: true }).fill("083" + unique.slice(-10));
  await page.getByRole("combobox", { name: "Jenis kelamin", exact: true }).selectOption("Tidak disebutkan");
  await page.getByLabel("Alamat", { exact: true }).fill("Alamat pendaftaran sintetis");

  const confirmation = page.getByRole("checkbox", { name: /sudah dinyatakan positif TB/ });
  const submit = page.getByRole("button", { name: "Simpan pasien", exact: true });
  await submit.click();
  await expect(confirmation).not.toBeChecked();
  await expect(page.getByRole("heading", { name: "Tambah pasien", exact: true })).toBeVisible();

  await confirmation.check();
  await submit.click();
  await expect(page.getByRole("heading", { name, exact: true })).toBeVisible();
  await expect(page.getByText("Pasien berhasil ditambahkan.", { exact: true })).toBeVisible();

  await page.getByText("Arsipkan pasien", { exact: true }).click();
  await page.getByRole("button", { name: "Ya, arsipkan", exact: true }).click();
  await expect(page.getByText("Data telah diarsipkan.", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: new RegExp(name) })).toHaveCount(0);
});
