import { expect, test, type Page } from "@playwright/test";
import { randomInt } from "node:crypto";

function syntheticNik() {
  return "9900000" + String(randomInt(1e9)).padStart(9, "0");
}

async function fillIdentity(page: Page, nik = syntheticNik()) {
  await page.getByLabel("Nama lengkap").fill("Warga Uji");
  await page.getByLabel("NIK", { exact: true }).fill(nik);
  await page.getByLabel("Jenis kelamin").selectOption("Perempuan");
  await page.getByLabel("Tanggal lahir").fill("1998-04-03");
}

async function fillContact(page: Page) {
  await page.getByLabel("Nomor HP").fill("081234567890");
  await page.getByLabel("Desa", { exact: true }).selectOption({ label: "Bambe" });
  await page.getByLabel("Alamat", { exact: true }).fill("Alamat sintetis untuk tes akses");
}

test("entry exposes each role and Warga use their saved village at sign-in", async ({ page }) => {
  await page.goto("/masuk");
  await expect(page.getByRole("button", { name: "Kader Desa", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Petugas PKM", exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Warga", exact: true }).click();
  await expect(page.getByLabel("Email", { exact: true })).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Desa", exact: true })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Daftar akun warga", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Coba dengan akun contoh" })).toBeVisible();
});

test("registration validates each step, keeps values when going back, and preserves the screening destination", async ({ page }) => {
  await page.goto("/masuk?mode=daftar&tujuan=screening");
  const next = page.getByRole("button", { name: "Lanjut", exact: true });
  const back = page.getByRole("button", { name: "Kembali", exact: true });
  await expect(page.getByRole("heading", { name: "Data diri", exact: true })).toHaveAccessibleDescription("1 dari 3");
  await expect(page.getByLabel("Nomor HP")).toBeHidden();
  await next.click();

  const name = page.getByLabel("Nama lengkap");
  await expect(name).toBeFocused();
  await expect(name).toHaveAccessibleDescription("Wajib diisi.");
  await name.fill("Warga Uji");
  await expect(name).not.toHaveAttribute("aria-invalid", "true");

  const nik = page.getByLabel("NIK", { exact: true });
  await nik.fill("123");
  await expect(nik).toHaveAccessibleDescription("NIK harus 16 digit.");
  await nik.fill("0000000000000000");
  await expect(nik).not.toHaveAttribute("aria-invalid", "true");

  const dateOfBirth = page.getByLabel("Tanggal lahir");
  await expect(dateOfBirth).toHaveAccessibleDescription("Wajib diisi.");
  await dateOfBirth.fill("2099-01-01");
  await expect(dateOfBirth).toHaveAccessibleDescription("Pilih hari ini atau sebelumnya.");
  await dateOfBirth.fill("1999-12-31");
  await expect(dateOfBirth).not.toHaveAttribute("aria-invalid", "true");
  await page.getByLabel("Jenis kelamin").selectOption("Perempuan");
  await next.click();

  const contact = page.getByRole("heading", { name: "Kontak dan alamat", exact: true });
  await expect(contact).toBeFocused();
  await expect(contact).toHaveAccessibleDescription("2 dari 3");
  await next.click();
  const phone = page.getByLabel("Nomor HP");
  await expect(phone).toBeFocused();
  await expect(phone).toHaveAccessibleDescription("Wajib diisi.");
  await phone.fill("(+62) 812-34567890");
  await expect(phone).not.toHaveAttribute("aria-invalid", "true");
  await page.getByLabel("Desa", { exact: true }).selectOption({ label: "Bambe" });
  await page.getByLabel("Alamat", { exact: true }).fill("Alamat uji");

  await back.click();
  await expect(nik).toHaveValue("0000000000000000");
  await expect(dateOfBirth).toHaveValue("1999-12-31");
  await next.click();
  await expect(phone).toHaveValue("(+62) 812-34567890");
  await next.click();

  const credentials = page.getByRole("heading", { name: "Akun", exact: true });
  await expect(credentials).toBeFocused();
  await expect(credentials).toHaveAccessibleDescription("3 dari 3");
  const submit = page.getByRole("button", { name: "Daftar akun", exact: true });
  await submit.click();
  const email = page.getByLabel("Email", { exact: true });
  await expect(email).toBeFocused();
  await email.fill("warga@invalid");
  await expect(email).toHaveAccessibleDescription("Email tidak valid.");
  await email.fill("warga@example.test");
  await expect(email).not.toHaveAttribute("aria-invalid", "true");
  await page.getByLabel("Kata sandi", { exact: true }).fill("Prabu-Akun-uji!");

  // Simulate a previously entered value changing after its step has been reviewed.
  await nik.evaluate((control: HTMLInputElement) => { control.value = "12"; });
  await submit.click();
  await expect(nik).toBeFocused();
  await expect(nik).toHaveAccessibleDescription("NIK harus 16 digit.");
  await nik.fill("0000000000000000");
  await next.click();
  await next.click();
  await expect(email).toHaveValue("warga@example.test");

  await page.getByRole("main").getByRole("link", { name: "Masuk", exact: true }).click();
  await expect(page).toHaveURL(/masuk\?mode=login&tujuan=screening$/);
  await expect(page.getByLabel("Kata sandi", { exact: true })).not.toHaveAttribute("aria-invalid", "true");
});

for (const [service, destination] of [["Obat", "treatment"], ["Kontak erat", "contacts"]]) {
  test(`registration from ${service} returns to the selected service`, async ({ page }) => {
    await page.goto(`/masuk?tujuan=${destination}`);
    await expect(page.getByRole("heading", { name: "Masuk sebagai Warga", exact: true })).toBeVisible();
    await expect(page.getByText(service, { exact: true })).toBeVisible();
    await page.getByRole("link", { name: "Ganti peran" }).click();
    await expect(page).toHaveURL(new RegExp(`/masuk\\?mode=pilih&tujuan=${destination}$`));
    await expect(page.getByRole("heading", { name: "Pilih peran" })).toBeVisible();
    await page.getByRole("link", { name: "Warga", exact: true }).click();
    await page.getByRole("link", { name: "Daftar akun warga" }).click();
    await expect(page).toHaveURL(new RegExp(`/masuk\\?mode=daftar&tujuan=${destination}$`));
    await expect(page.getByRole("banner").getByRole("link", { name: "Masuk", exact: true }))
      .toHaveAttribute("href", `/masuk?mode=login&tujuan=${destination}`);

    await fillIdentity(page);
    await page.getByRole("button", { name: "Lanjut", exact: true }).click();
    await fillContact(page);
    await page.getByRole("button", { name: "Lanjut", exact: true }).click();
    await page.getByLabel("Email", { exact: true }).fill(`warga-${syntheticNik()}@example.test`);
    await page.getByLabel("Kata sandi", { exact: true }).fill("Prabu-Layanan-uji!");
    await page.getByRole("button", { name: "Daftar akun" }).click();
    await expect(page).toHaveURL(new RegExp(`/ruang\\?tab=${destination}$`));
  });
}

test("registration returns to an invalid field and retries a temporary error without losing data", async ({ page }) => {
  let attempts = 0;
  await page.route("**/api/workspace", async (route) => {
    if (route.request().method() !== "POST" || route.request().postDataJSON().action !== "register") {
      await route.continue();
      return;
    }
    attempts += 1;
    if (attempts === 1) {
      await route.fulfill({ status: 409, json: { error: "Email atau NIK sudah terdaftar." } });
    } else if (attempts === 2) {
      await route.fulfill({ status: 400, json: { error: "NIK harus 16 digit." } });
    } else if (attempts === 3) {
      await route.fulfill({ status: 503, json: { error: "Layanan belum dapat diakses. Coba lagi." } });
    } else {
      await route.continue();
    }
  });

  await page.goto("/masuk?mode=daftar");
  await fillIdentity(page);
  const next = page.getByRole("button", { name: "Lanjut", exact: true });
  await next.click();
  await fillContact(page);
  await next.click();
  expect(attempts).toBe(0);
  const email = `warga-${syntheticNik()}@example.test`;
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Kata sandi", { exact: true }).fill("Prabu-Daftar-uji!");

  const submit = page.getByRole("button", { name: "Daftar akun" });
  await submit.click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("Email atau NIK sudah terdaftar.");
  await expect(page.getByLabel("Email", { exact: true })).toBeVisible();
  await expect(page.locator('[aria-invalid="true"]')).toHaveCount(0);
  await submit.click();
  const nik = page.getByLabel("NIK", { exact: true });
  await expect(nik).toBeFocused();
  await expect(nik).toHaveAccessibleDescription("NIK harus 16 digit.");
  await nik.fill(syntheticNik());
  await next.click();
  await expect(page.getByLabel("Nomor HP")).toHaveValue("081234567890");
  await next.click();
  await expect(page.getByLabel("Email", { exact: true })).toHaveValue(email);
  await submit.click();
  await expect(page.getByRole("main").getByRole("alert")).toHaveText("Layanan belum dapat diakses. Coba lagi.");
  await expect(page.getByLabel("Kata sandi", { exact: true })).toHaveValue("Prabu-Daftar-uji!");
  await submit.click();
  await expect(page).toHaveURL(/\/ruang$/);
  expect(attempts).toBe(4);
});

test("an assigned test inbox opens a one-time link for a registered Warga", async ({ page }) => {
  const email = "recovery-access@example.test";
  const code: string = JSON.parse(process.env.TB_TEST_INBOXES ?? "{}")[email] ?? "";
  test.skip(!code, "The test inbox fixture is not configured.");

  const previousPassword = "Prabu-Awal-uji!";
  const newPassword = "Prabu-Baru-uji!";
  await page.goto("/masuk?mode=daftar");
  await fillIdentity(page);
  await page.getByRole("button", { name: "Lanjut", exact: true }).click();
  await fillContact(page);
  await page.getByRole("button", { name: "Lanjut", exact: true }).click();
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Kata sandi", { exact: true }).fill(previousPassword);
  await page.getByRole("button", { name: "Daftar akun" }).click();
  await expect(page).toHaveURL(/\/ruang$/);
  const logout = await page.request.post("/api/workspace", { data: { action: "logout" } });
  expect(logout.ok()).toBe(true);

  await page.goto("/masuk?mode=login");
  await page.getByRole("link", { name: "Lupa kata sandi" }).click();
  const recovery = page.getByRole("region", { name: "Lupa kata sandi" });
  await expect(recovery.getByText("Masukkan email akun Warga.", { exact: true })).toBeVisible();
  await expect(recovery.getByRole("link", { name: "Kembali ke halaman masuk" })).toHaveAttribute("href", "/masuk?mode=login");
  await recovery.getByLabel("Email", { exact: true }).fill(email);
  await recovery.getByRole("button", { name: "Kirim tautan" }).click();
  await expect(recovery.getByRole("status")).toContainText("kotak masuk uji");

  const popup = page.waitForEvent("popup");
  await page.getByRole("link", { name: /Buka kotak masuk uji/ }).click();
  const inbox = await popup;
  const privateInbox = inbox.getByRole("region", { name: "Kotak masuk uji" });
  await inbox.getByLabel("Email akun uji").fill(email);
  await inbox.getByLabel("Kode tester").fill("x".repeat(43));
  await inbox.getByRole("button", { name: "Buka kotak masuk" }).click();
  await expect(privateInbox.getByRole("alert")).toBeVisible();
  await expect(inbox.getByRole("link", { name: "Atur ulang kata sandi" })).toHaveCount(0);
  await inbox.getByLabel("Kode tester").fill(code);
  await inbox.getByRole("button", { name: "Buka kotak masuk" }).click();
  await inbox.getByRole("link", { name: "Atur ulang kata sandi" }).click();
  await expect(inbox).toHaveURL(/\/masuk\?reset=1$/);
  await inbox.getByLabel("Kata sandi baru", { exact: true }).fill(newPassword);
  const confirmation = inbox.getByLabel("Ulangi kata sandi baru");
  await confirmation.fill(previousPassword);
  await inbox.getByRole("button", { name: "Simpan kata sandi" }).click();
  await expect(confirmation).toHaveAccessibleDescription("Kata sandi harus sama.");
  await confirmation.fill(newPassword);
  await inbox.getByRole("button", { name: "Simpan kata sandi" }).click();
  await expect(inbox.getByRole("status")).toContainText("Kata sandi berhasil diperbarui.");
  await inbox.getByRole("link", { name: "Masuk sebagai Warga" }).click();
  await inbox.getByLabel("Email", { exact: true }).fill(email);
  await inbox.getByLabel("Kata sandi", { exact: true }).fill(newPassword);
  await inbox.getByRole("button", { name: "Masuk", exact: true }).click();
  await expect(inbox).toHaveURL(/\/ruang$/);
  const signedIn = await (await inbox.request.get("/api/workspace")).json();
  expect(signedIn.data.user).toMatchObject({ role: "resident", villageId: "bambe" });
});

test("the role chooser is visible while workspace data loads", async ({ page }) => {
  let release: () => void = () => undefined;
  const ready = new Promise<void>((resolve) => { release = resolve; });
  await page.route("**/api/workspace", async (route) => {
    await ready;
    await route.continue();
  });
  try {
    await page.goto("/masuk");
    await expect(page.getByRole("group", { name: "Pilih peran" })).toBeVisible({ timeout: 1000 });
  } finally {
    release();
  }
});

test("the guest screening intro appears only on question one while the demo warning stays visible", { tag: "@cross-browser" }, async ({ page }) => {
  await page.goto("/masuk?tujuan=screening");
  const screening = page.getByRole("region", { name: "Skrining mandiri" });
  const back = screening.getByRole("link", { name: "Kembali ke Beranda" });
  await expect(back).toHaveAttribute("title", "Kembali ke Beranda");
  await expect(back).toHaveAttribute("href", "/");
  await expect(back).toHaveText("");
  await expect(back).toHaveCSS("width", "44px");
  await expect(back).toHaveCSS("height", "44px");
  await back.focus();
  await expect(back).toBeFocused();
  await expect(back).toHaveCSS("outline-style", "solid");

  const intro = screening.getByText("Masuk atau daftar untuk mengirim jawaban ke Puskesmas.", { exact: true });
  const warning = screening.getByText("Ini versi demo. Gunakan data fiktif.", { exact: true });
  await expect(intro).toBeVisible();
  await expect(warning).toBeVisible();

  await screening.getByRole("radio", { name: "Tidak", exact: true }).check();
  await screening.getByRole("button", { name: "Lanjut", exact: true }).click();
  await expect(intro).toHaveCount(0);
  await expect(warning).toBeVisible();
  await expect(screening.getByRole("button", { name: "Masuk", exact: true })).toBeVisible();

  await screening.getByRole("button", { name: "Kembali", exact: true }).click();
  await expect(intro).toBeVisible();
});

test("retrying a failed workspace load keeps the guest screening draft", async ({ page }) => {
  await page.goto("/masuk?tujuan=screening");
  await page.getByRole("radio", { name: "Ya", exact: true }).check();
  const detail = "Batuk berdahak selama satu bulan.";
  await page.getByRole("textbox").fill(detail);
  await page.getByRole("button", { name: "Lanjut", exact: true }).click();

  await page.route("**/api/workspace", async (route) => {
    if (route.request().method() === "GET") await route.abort("failed");
    else await route.continue();
  });
  await page.getByRole("button", { name: "Masuk", exact: true }).click();
  const retry = page.getByRole("button", { name: "Muat ulang", exact: true });
  await expect(retry).toBeVisible();
  await page.unroute("**/api/workspace");

  const workspaceLoaded = page.waitForResponse((response) =>
    response.url().endsWith("/api/workspace") && response.request().method() === "GET" && response.ok());
  await retry.click();
  await workspaceLoaded;
  await page.getByRole("button", { name: "Coba dengan akun contoh" }).click();
  await expect(page.getByText("Pertanyaan 2 dari 16", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Kembali", exact: true }).click();
  await expect(page.getByRole("radio", { name: "Ya", exact: true })).toBeChecked();
  await expect(page.getByRole("textbox")).toHaveValue(detail);
});
