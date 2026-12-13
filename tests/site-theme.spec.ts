import { expect, test } from "@playwright/test";

test("a first visit uses Terang and a keyboard theme change persists across routes and reloads", { tag: "@cross-browser" }, async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto("/");

  const html = page.locator("html");
  const theme = page.getByRole("combobox", { name: "Tema", exact: true });
  await expect(theme).toBeEnabled();
  await expect(theme).toHaveValue("light");
  await expect(html).toHaveAttribute("data-theme", "light");
  await expect(page.locator("body")).toHaveCSS("background-color", "rgb(255, 255, 255)");

  const heading = page.locator("main h1");
  await expect(heading).toHaveCSS("transition-duration", "0s");
  await theme.focus();
  await page.keyboard.press("End");
  await expect(theme).toHaveValue("dark");
  await expect(html).toHaveAttribute("data-theme", "dark");
  await expect(heading).toHaveCSS("color", "rgb(239, 244, 252)");
  await expect(page.locator("body")).toHaveCSS("background-color", "rgb(21, 31, 48)");
  await page.getByRole("banner").getByRole("link", { name: "Kenali TB", exact: true }).click();
  await expect(page).toHaveURL(/\/kenali-tb$/);
  await expect(page.getByRole("heading", { name: "Kenali TB", exact: true })).toBeVisible();
  await expect(theme).toHaveValue("dark");
  await page.reload();
  await expect(html).toHaveAttribute("data-theme", "dark");
  await expect(theme).toHaveValue("dark");
  await page.getByRole("banner").getByRole("link", { name: "Panduan Pengguna" }).click();
  await expect(page.getByRole("heading", { name: "Panduan Pengguna PRABU TB", exact: true })).toBeVisible();
  await expect(theme).toHaveValue("dark");

  await page.reload();
  await theme.selectOption("light");
  await expect(html).toHaveAttribute("data-theme", "light");
});

test("the clinic summary has icon-only links and the footer lists the published schedule and creator", { tag: "@cross-browser" }, async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto("/");

  const main = page.getByRole("main");
  const clinic = main.getByRole("region", { name: "Poli TB Puskesmas Driyorejo" });
  const services = main.getByRole("navigation", { name: "Layanan warga" });
  await expect(clinic.getByText("Senin–Kamis, 07.30–12.00 WIB")).toBeVisible();
  const [shortcutsBox, clinicBox] = await Promise.all([services.boundingBox(), clinic.boundingBox()]);
  if (!shortcutsBox || !clinicBox) throw new Error("Missing home services or clinic information");
  expect(clinicBox.y).toBeGreaterThan(shortcutsBox.y + shortcutsBox.height);
  for (const [label, href] of [
    ["Telepon", "tel:+62317507425"],
    ["Lokasi", /google\.com\/maps.*Puskesmas\+Driyorejo\+Gresik/],
  ] as const) {
    const link = clinic.getByRole("link", { name: label, exact: true });
    await expect(link).toHaveAttribute("href", href);
    await expect(link).toHaveAttribute("title", label);
    await expect(link).toHaveText("");
    await expect(link).toBeInViewport({ ratio: 1 });
    const box = await link.boundingBox();
    if (!box) throw new Error(`Missing clinic action ${label}`);
    expect(box.width).toBeGreaterThanOrEqual(44);
    expect(box.height).toBeGreaterThanOrEqual(44);
  }

  const footer = page.getByRole("contentinfo");
  const toggle = footer.locator("summary");
  await expect(toggle).toHaveText("Poli TB Puskesmas Driyorejo");
  await expect(footer.locator("address")).toBeHidden();
  await toggle.focus();
  await page.keyboard.press("Enter");
  await expect(footer.getByText("Jumat–Sabtu", { exact: true })).toBeVisible();
  await expect(footer.getByText("Kegiatan di desa", { exact: true })).toBeVisible();
  await expect(footer.getByText(/Jl\. Raya Driyorejo No\. 3/)).toBeVisible();
  await expect(footer.getByRole("link", { name: "(031) 7507425" })).toHaveAttribute("href", "tel:+62317507425");
  await expect(footer.getByRole("link", { name: "0813-5842-5954" })).toHaveAttribute("href", "tel:+6281358425954");
  await expect(footer.getByRole("link", { name: "pkm.driyorejo@gmail.com" })).toHaveAttribute("href", "mailto:pkm.driyorejo@gmail.com");
  const creator = footer.getByRole("link", { name: "@verneylmavt", exact: true });
  await expect(creator).toHaveAttribute("href", "https://verneylmavt.com/");
  await expect(footer.getByText(/© 2026 PRABU TB/)).toBeVisible();
  await page.keyboard.press("Space");
  await expect(footer.locator("address")).toBeHidden();
  await expect(creator).toBeVisible();
});

for (const role of ["Warga", "Kader Desa", "Petugas PKM"]) {
  test(`the ${role} header exposes the theme and the user guide at 320px`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 740 });
    await page.goto("/masuk");
    if (role === "Warga") {
      await page.getByRole("link", { name: role, exact: true }).click();
      await page.getByRole("button", { name: "Coba dengan akun contoh", exact: true }).click();
    } else {
      await page.getByRole("button", { name: role, exact: true }).click();
    }

    const header = page.getByRole("banner");
    const guide = header.getByRole("link", { name: "Panduan Pengguna" });
    const theme = header.getByRole("combobox", { name: "Tema", exact: true });
    await expect(guide).toHaveAttribute("href", "/panduan");
    await theme.selectOption("dark");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await expect(async () => {
      const frame = await header.locator(".workspace-header-inner").boundingBox();
      if (!frame) throw new Error("Missing workspace header");
      for (const control of [guide, theme, header.getByRole("button", { name: "Muat ulang data" }), header.getByRole("button", { name: "Keluar" })]) {
        const box = await control.boundingBox();
        if (!box) throw new Error("Missing workspace header control");
        expect(box.width).toBeGreaterThanOrEqual(44);
        expect(box.height).toBeGreaterThanOrEqual(44);
        expect(box.x + box.width).toBeLessThanOrEqual(frame.x + frame.width + 1);
      }
    }).toPass({ timeout: 5000 });
    await guide.click();
    await expect(page.getByRole("heading", { name: "Panduan Pengguna PRABU TB", exact: true })).toBeVisible();
    await expect(page.getByRole("combobox", { name: "Tema", exact: true })).toHaveValue("dark");
  });
}
