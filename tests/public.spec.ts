import { expect, test } from "@playwright/test";
import type { Workspace } from "../lib/server/contracts";

test("the public services fit in the first viewport at all four widths", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  for (const width of [320, 390, 768, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Layanan TB untuk warga" })).toBeVisible();
    const services = page.getByRole("navigation", { name: "Layanan warga" });
    for (const label of ["Skrining", "Obat", "Kontak erat", "Edukasi"]) {
      const link = services.getByRole("link", { name: label, exact: true });
      await expect(link).toBeInViewport({ ratio: 1 });
      const box = await link.boundingBox();
      expect(box?.width).toBeGreaterThanOrEqual(44);
      expect(box?.height).toBeGreaterThanOrEqual(44);
    }
    await expect(page).toHaveTitle("PRABU");
    await expect(page.getByRole("link", { name: "Beranda PRABU" }).first()).toBeVisible();
    await expect(page.locator(".guide-feature .guide-book-icon")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  }
  await page.getByRole("link", { name: "Obat", exact: true }).click();
  await expect(page).toHaveURL(/masuk\?tujuan=treatment$/);
  await expect(page.getByRole("heading", { name: "Masuk ke PRABU" })).toBeVisible();
  expect(errors).toEqual([]);
});

test("the public footer reaches the bottom on short and scrolling pages", async ({ page }) => {
  for (const viewport of [{ width: 1420, height: 1084 }, { width: 390, height: 667 }]) {
    await page.setViewportSize(viewport);
    for (const path of ["/", "/kenali-tb"]) {
      await page.goto(path);
      const footer = page.getByRole("contentinfo");
      await footer.scrollIntoViewIfNeeded();
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      const box = await footer.boundingBox();
      expect(box).not.toBeNull();
      expect(Math.abs(box!.y + box!.height - viewport.height)).toBeLessThanOrEqual(1);
      const contentEnd = await page.getByRole("main").evaluate(main => main.getBoundingClientRect().bottom);
      expect(box!.y).toBeGreaterThanOrEqual(contentEnd - 1);
    }
  }
});

test("a visitor can begin screening in one tap and submit the same answers after sign-in", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Skrining", exact: true }).click();
  await expect(page).toHaveTitle("Skrining mandiri | PRABU");
  const initial: Workspace = (await (await page.request.get("/api/workspace")).json()).data;
  expect(initial.user).toBeNull();
  for (const [index, question] of initial.questions.entries()) {
    await expect(page.getByText(question.text, { exact: true })).toBeVisible();
    await page.getByRole("radio", { name: index === 0 ? "Ya" : "Tidak", exact: true }).check();
    await page.getByRole("button", { name: "Lanjut", exact: true }).click();
  }
  await page.getByRole("button", { name: "Masuk untuk mengirim" }).click();
  await page.getByRole("button", { name: "Warga", exact: true }).click();
  await expect(page.getByRole("checkbox", { name: /Saya setuju/ })).not.toBeChecked();
  await page.getByRole("checkbox", { name: /Saya setuju/ }).check();
  await page.getByRole("button", { name: "Kirim skrining" }).click();
  await expect(page.getByRole("heading", { name: "Skrining berhasil dikirim" })).toBeVisible();
  const result: Workspace = (await (await page.request.get("/api/workspace")).json()).data;
  expect(result.screenings.some(record => initial.questions.every((q, i) => record.answers[q.id] === (i === 0)))).toBe(true);
});

test("home guide links open the matching TB answer", async ({ page }) => {
  for (const [label, id] of [
    ["Gejala TB", "gejala"],
    ["Cara penularan", "penularan"],
    ["Menjalani pengobatan", "pengobatan"],
  ]) {
    await page.goto("/");
    await page.getByRole("link", { name: label, exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`/kenali-tb#${id}$`));
    await expect(page.locator(`details#${id} > p`)).toBeVisible();
  }
});

test("signing in midway preserves guest answers and resumes at the first unanswered question", async ({ page }) => {
  await page.goto("/masuk?tujuan=screening");
  await page.getByRole("radio", { name: "Ya", exact: true }).check();
  await page.getByRole("button", { name: "Masuk", exact: true }).click();
  await page.getByRole("button", { name: "Warga", exact: true }).click();
  await expect(page.getByText(/Pertanyaan 2 dari/)).toBeVisible();
  await page.getByRole("button", { name: "Kembali", exact: true }).click();
  await expect(page.getByRole("radio", { name: "Ya", exact: true })).toBeChecked();
});
