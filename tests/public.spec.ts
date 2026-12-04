import { expect, test } from "@playwright/test";

test("the public landing page remains usable at narrow and desktop widths", async ({ page }) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));

  for (const width of [320, 390, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/");
    await expect(page).toHaveTitle("Teman TB");
    await expect(page.getByRole("heading", { name: "Skrining dan pendampingan TB" })).toBeVisible();
    const hero = page.getByRole("img", { name: /petugas kesehatan/ });
    await expect.poll(() => hero.evaluate((node) => (node as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
    const action = page.getByRole("link", { name: "Mulai skrining", exact: true });
    await expect(action).toBeInViewport({ ratio: 1 });
    await expect(action).toHaveAttribute("href", "/masuk?tujuan=screening");
    const dimensions = await page.evaluate(() => ({
      client: document.documentElement.clientWidth,
      scroll: document.documentElement.scrollWidth,
    }));
    expect(dimensions.scroll).toBe(dimensions.client);
  }

  await page.getByRole("link", { name: "Lihat layanan", exact: true }).click();
  await expect(page).toHaveURL(/#layanan$/);
  await expect(page.getByRole("heading", { name: "Layanan untuk warga" })).toBeInViewport();
  await page.getByRole("link", { name: /Pantau minum obat/ }).click();
  await expect(page).toHaveURL(/masuk\?tujuan=treatment$/);
  await expect(page.getByRole("heading", { name: "Masuk ke Teman TB" })).toBeVisible();
  expect(pageErrors).toEqual([]);
});
