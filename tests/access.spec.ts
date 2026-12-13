import { expect, test } from "@playwright/test";
import { randomInt } from "node:crypto";

test("entry exposes each role and Warga use their saved village at sign-in", async ({ page }) => {
  await page.goto("/masuk");
  await expect(page.getByRole("button", { name: "Kader Desa", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Petugas PKM", exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Warga", exact: true }).click();
  await expect(page.getByLabel("Email", { exact: true })).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Desa", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Coba dengan akun contoh" })).toBeVisible();
});

test("registration exposes each invalid field and preserves the screening destination", async ({ page }) => {
  await page.goto("/masuk?mode=daftar&tujuan=screening");
  await page.getByRole("button", { name: "Daftar akun" }).click();

  const name = page.getByLabel("Nama lengkap");
  await expect(name).toBeFocused();
  await expect(name).toHaveAccessibleDescription("Kolom ini wajib diisi.");
  await name.fill("Warga Uji");
  await expect(name).not.toHaveAttribute("aria-invalid", "true");

  const nik = page.getByLabel("NIK", { exact: true });
  await nik.fill("123");
  await expect(nik).toHaveAccessibleDescription("Masukkan 16 angka sesuai NIK.");
  await nik.fill("0000000000000000");
  await expect(nik).not.toHaveAttribute("aria-invalid", "true");

  const phone = page.getByLabel("Nomor HP");
  await phone.fill("(+62) 812-34567890");
  await expect(phone).not.toHaveAttribute("aria-invalid", "true");
  const email = page.getByLabel("Email", { exact: true });
  await email.fill("warga@invalid");
  await expect(email).toHaveAccessibleDescription("Masukkan alamat email yang valid.");
  await email.fill("warga@example.test");
  await expect(email).not.toHaveAttribute("aria-invalid", "true");

  const dateOfBirth = page.getByLabel("Tanggal lahir");
  await expect(dateOfBirth).toHaveAccessibleDescription("Kolom ini wajib diisi.");
  await dateOfBirth.fill("2099-01-01");
  await expect(dateOfBirth).toHaveAccessibleDescription("Tanggal lahir tidak boleh melewati hari ini.");
  await dateOfBirth.fill("1999-12-31");
  await expect(dateOfBirth).not.toHaveAttribute("aria-invalid", "true");

  await page.getByRole("link", { name: "Masuk", exact: true }).last().click();
  await expect(page).toHaveURL(/masuk\?mode=login&tujuan=screening$/);
  await expect(page.getByLabel("Kata sandi", { exact: true })).not.toHaveAttribute("aria-invalid", "true");
});

test("an assigned test inbox opens a one-time link for a registered Warga", async ({ page }) => {
  const email = "recovery-access@example.test";
  const code: string = JSON.parse(process.env.TB_TEST_INBOXES ?? "{}")[email] ?? "";
  test.skip(!code, "The test inbox fixture is not configured.");

  const previousPassword = "Prabu-Awal-uji!";
  const newPassword = "Prabu-Baru-uji!";
  await page.goto("/masuk?mode=daftar");
  await page.getByLabel("Nama lengkap").fill("Warga Pemulihan Uji");
  await page.getByLabel("NIK", { exact: true }).fill("9900000" + String(randomInt(1e9)).padStart(9, "0"));
  await page.getByLabel("Nomor HP").fill("081234567890");
  await page.getByLabel("Jenis kelamin").selectOption("Perempuan");
  await page.getByLabel("Tanggal lahir").fill("1998-04-03");
  await page.getByLabel("Desa", { exact: true }).selectOption({ label: "Bambe" });
  await page.getByLabel("Alamat", { exact: true }).fill("Alamat sintetis untuk tes akses");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Kata sandi", { exact: true }).fill(previousPassword);
  await page.getByRole("button", { name: "Daftar akun" }).click();
  await expect(page).toHaveURL(/\/ruang$/);
  const logout = await page.request.post("/api/workspace", { data: { action: "logout" } });
  expect(logout.ok()).toBe(true);

  await page.goto("/masuk?mode=login");
  await page.getByRole("link", { name: "Lupa kata sandi" }).click();
  const recovery = page.getByRole("region", { name: "Lupa kata sandi" });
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
    await expect(page.getByRole("group", { name: "Pilihan peran" })).toBeVisible({ timeout: 1000 });
  } finally {
    release();
  }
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
