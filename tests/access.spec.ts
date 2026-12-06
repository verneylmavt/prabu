import { expect, test } from "@playwright/test";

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

  await page.getByRole("link", { name: "Masuk", exact: true }).last().click();
  await expect(page).toHaveURL(/masuk\?mode=login&tujuan=screening$/);
  await expect(page.getByLabel("Kata sandi", { exact: true })).not.toHaveAttribute("aria-invalid", "true");
});
