import { expect, test } from "@playwright/test";

test("the standalone guide links to the resident and staff instructions", async ({ page }) => {
  await page.goto("/panduan#warga");
  const resident = page.getByRole("region", { name: "Warga", exact: true });
  const questions = resident.locator("details");
  await expect(resident.getByText("Isi skrining baru", { exact: true })).toBeVisible();
  await expect(questions).not.toHaveAttribute("open");
  await questions.getByText("Lihat 16 pertanyaan skrining", { exact: true }).click();
  await expect(questions.getByRole("listitem")).toHaveCount(16);

  const contents = page.getByRole("navigation", { name: "Daftar isi" });
  await contents.getByRole("link", { name: "Petugas PKM", exact: true }).click();
  await expect(page).toHaveURL(/\/panduan#petugas$/);
  const staff = page.getByRole("region", { name: "Petugas PKM", exact: true });
  await expect(staff.getByText("Simpan tindak lanjut", { exact: true })).toBeVisible();
  await staff.getByRole("link", { name: "Kader Desa", exact: true }).click();
  await expect(page).toHaveURL(/\/panduan#kader$/);
});

test("reading the guide preserves the question, answer, and note in a guest screening", { tag: "@cross-browser" }, async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto("/masuk?tujuan=screening");
  const legend = page.locator(".resident-question legend");
  await expect(legend).toBeVisible();
  await page.setViewportSize({ width: 320, height: 800 });
  await expect.poll(() => legend.evaluate((element) =>
    element.getBoundingClientRect().right <= element.closest("fieldset")!.getBoundingClientRect().right + 1,
  )).toBe(true);
  await page.setViewportSize({ width: 390, height: 800 });
  const guideLink = page.getByRole("banner").getByRole("link", { name: "Panduan Pengguna" });
  const guide = page.getByRole("dialog", { name: "Panduan Pengguna PRABU TB" });
  const yes = page.getByRole("radio", { name: "Ya", exact: true });
  const no = page.getByRole("radio", { name: "Tidak", exact: true });
  const next = page.getByRole("button", { name: "Lanjut", exact: true });
  const detail = page.getByRole("textbox", { name: /^Keterangan/ });
  const draft = "Keterangan draf pertanyaan kedelapan.";
  for (let step = 1; step < 8; step++) {
    await expect(page.getByText(`Pertanyaan ${step} dari 16`, { exact: true })).toBeVisible();
    await no.check();
    await next.click();
  }
  const stepEight = page.getByText("Pertanyaan 8 dari 16", { exact: true });
  await expect(stepEight).toBeVisible();
  await yes.check();
  await detail.fill(draft);
  await guideLink.scrollIntoViewIfNeeded();
  const taskScroll = await page.evaluate(() => window.scrollY);
  const taskUrl = page.url();

  await guideLink.focus();
  await page.keyboard.press("Enter");
  await expect(guide).toBeVisible();
  await expect(guide.getByRole("button", { name: "Tutup panduan" })).toBeFocused();
  expect(await guide.boundingBox()).toMatchObject({ x: 0, y: 0, width: 390, height: 800 });
  const contents = guide.getByRole("navigation", { name: "Daftar isi" });
  for (const chapter of ["Warga", "Petugas PKM"]) {
    await contents.getByRole("link", { name: chapter, exact: true }).click();
    await expect(guide.getByRole("heading", { name: chapter, exact: true })).toBeInViewport();
  }
  await expect(page).toHaveURL(taskUrl);
  await page.goBack();
  await expect(guide).toBeHidden();
  await expect(guideLink).toBeFocused();
  expect(await page.evaluate(() => window.scrollY)).toBe(taskScroll);
  await expect(page).toHaveURL(taskUrl);
  await expect(stepEight).toBeVisible();
  await expect(yes).toBeChecked();
  await expect(detail).toHaveValue(draft);

  await guideLink.click();
  await expect(guide).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(guide).toBeHidden();
  await expect(detail).toHaveValue(draft);
  await next.click();
  await expect(page.getByText("Pertanyaan 9 dari 16", { exact: true })).toBeVisible();
});

test("a staff member can consult the guide while keeping an edited record open", { tag: "@cross-browser" }, async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const signIn = await page.request.post("/api/workspace", { data: { action: "demo", role: "staff" } });
  await expect(signIn).toBeOK();
  await page.goto("/ruang");
  const queue = page.getByRole("region", { name: "Perlu ditindaklanjuti" });
  await queue.getByRole("button", { name: /^Tri Mulyani/ }).click();
  const record = page.getByRole("heading", { name: "Tri Mulyani", exact: true });
  const notes = page.getByRole("textbox", { name: "Keterangan", exact: true });
  const draft = "Catatan sintetis yang belum disimpan.";
  await expect(record).toBeVisible();
  await notes.fill(draft);

  const guideLink = page.getByRole("banner").getByRole("link", { name: "Panduan Pengguna" });
  const guide = page.getByRole("dialog", { name: "Panduan Pengguna PRABU TB" });
  await guideLink.click();
  await expect(guide).toBeVisible();
  const panel = await guide.boundingBox();
  expect(panel?.x).toBeGreaterThan(0);
  expect(panel?.height).toBe(900);
  await guide.getByRole("link", { name: "Petugas PKM", exact: true }).click();
  await expect(guide.getByRole("heading", { name: "Petugas PKM", exact: true })).toBeInViewport();
  await page.goBack();
  await expect(guide).toBeHidden();
  await expect(page.getByRole("dialog", { name: "Perubahan belum tersimpan" })).toBeHidden();
  await expect(record).toBeVisible();
  await expect(notes).toHaveValue(draft);
  await expect(guideLink).toBeFocused();
});
