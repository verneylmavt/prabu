import { expect, test } from "@playwright/test";
import type { Workspace } from "../lib/server/contracts";

test("the public services fit in the first viewport at all four widths", { tag: "@cross-browser" }, async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  for (const width of [320, 390, 768, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Layanan TB untuk warga" })).toBeVisible();
    const services = page.getByRole("navigation", { name: "Layanan warga" });
    await expect(services.getByRole("link")).toHaveText(["Skrining mandiri", "Obat", "Kontak erat"]);
    for (const [label, destination] of [
      ["Skrining mandiri", "screening"], ["Obat", "treatment"], ["Kontak erat", "contacts"],
    ]) {
      const link = services.getByRole("link", { name: label, exact: true });
      await expect(link).toHaveAttribute("href", `/masuk?tujuan=${destination}`);
      await expect(link).toBeInViewport({ ratio: 1 });
      const box = await link.boundingBox();
      expect(box?.width).toBeGreaterThanOrEqual(44);
      expect(box?.height).toBeGreaterThanOrEqual(44);
    }
    await expect(page).toHaveTitle("PRABU TB");
    await expect(page.getByRole("link", { name: "Beranda PRABU TB" }).first()).toBeVisible();
    const header = await page.locator(".public-header-inner").boundingBox();
    const banner = page.getByRole("banner");
    const signIn = await banner.getByRole("link", { name: "Masuk", exact: true }).boundingBox();
    if (!header || !signIn) throw new Error("Missing header or sign-in control");
    expect(signIn.x + signIn.width).toBeLessThanOrEqual(header.x + header.width + 1);
    await expect(banner.getByRole("link", { name: "Kenali TB", exact: true })).toBeVisible();
    await expect(banner.getByRole("link", { name: "Panduan Pengguna", exact: true })).toBeVisible();
    const footer = page.getByRole("contentinfo");
    await expect(footer.getByRole("link", { name: "Kenali TB", exact: true })).toHaveAttribute("href", "/kenali-tb");
    await expect(footer.getByRole("link", { name: "Panduan Pengguna", exact: true })).toHaveAttribute("href", "/panduan");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  }
  await page.getByRole("link", { name: "Obat", exact: true }).click();
  await expect(page).toHaveURL(/masuk\?tujuan=treatment$/);
  await expect(page.getByRole("heading", { name: "Masuk sebagai Warga" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Ganti peran" })).toHaveAttribute("href", "/masuk?mode=pilih&tujuan=treatment");
  expect(errors).toEqual([]);
});

test("the public footer reaches the bottom on short and scrolling pages", async ({ page }) => {
  for (const viewport of [{ width: 1420, height: 1084 }, { width: 390, height: 667 }]) {
    await page.setViewportSize(viewport);
    for (const path of ["/", "/kenali-tb"]) {
      await page.goto(path);
      const footer = page.getByRole("contentinfo");
      await footer.scrollIntoViewIfNeeded();
      await expect(footer.locator("details")).toHaveJSProperty("open", false);
      const partners = footer.getByRole("list", { name: "Mitra PRABU TB" });
      for (const name of ["Fakultas Kedokteran Universitas Katolik Widya Mandala", "Universitas Katolik Widya Mandala", "Puskesmas Driyorejo Gresik"]) {
        const logo = partners.getByRole("img", { name, exact: true });
        await expect(logo).toBeVisible();
        await expect.poll(() => logo.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
      }
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      const box = await footer.boundingBox();
      expect(box).not.toBeNull();
      expect(Math.abs(box!.y + box!.height - viewport.height)).toBeLessThanOrEqual(1);
      const contentEnd = await page.getByRole("main").evaluate(main => main.getBoundingClientRect().bottom);
      expect(box!.y).toBeGreaterThanOrEqual(contentEnd - 1);
    }
  }
});

test("a visitor can begin screening in one tap and submit the same answers after sign-in", { tag: "@cross-browser" }, async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Skrining mandiri", exact: true }).click();
  await expect(page).toHaveTitle("Skrining mandiri | PRABU TB");
  const initial: Workspace = (await (await page.request.get("/api/workspace")).json()).data;
  expect(initial.user).toBeNull();
  expect(initial.questions).toHaveLength(16);
  const detail = "Batuk berdahak selama satu bulan.";
  for (const [index, question] of initial.questions.entries()) {
    await expect(page.getByText(question.text, { exact: true })).toBeVisible();
    await page.getByRole("radio", { name: index < 2 ? "Ya" : "Tidak", exact: true }).check();
    if (index === 0) {
      const followUp = page.getByRole("textbox");
      await followUp.fill(detail);
    }
    await page.getByRole("button", { name: "Lanjut", exact: true }).click();
  }
  await page.getByRole("button", { name: "Masuk untuk mengirim" }).click();
  await page.getByRole("button", { name: "Coba dengan akun contoh" }).click();
  await expect(page.getByRole("checkbox", { name: /Saya setuju/ })).not.toBeChecked();
  await page.getByRole("checkbox", { name: /Saya setuju/ }).check();
  await page.getByRole("button", { name: "Kirim skrining" }).click();
  await expect(page.getByRole("heading", { name: "Skrining berhasil dikirim" })).toBeVisible();
  const result: Workspace = (await (await page.request.get("/api/workspace")).json()).data;
  const submitted = result.screenings.find(record => initial.questions.every((q, i) => record.answers[q.id] === (i < 2)));
  expect(submitted?.details?.[initial.questions[0].id]).toBe(detail);
  expect(submitted?.details?.[initial.questions[1].id]).toBeUndefined();
});

test("Panduan warga starts collapsed and opens the four TB topics in order", { tag: "@cross-browser" }, async ({ page }) => {
  const topics = [
    ["Gejala TB", "gejala"],
    ["Cara penularan", "penularan"],
    ["Menjalani pengobatan", "pengobatan"],
    ["Tanya jawab PRABU TB", "tanya-jawab"],
  ];
  await page.goto("/");
  const guide = page.locator("details").filter({ hasText: "Panduan warga" });
  const toggle = guide.getByText("Panduan warga", { exact: true });
  await expect(guide).toHaveJSProperty("open", false);
  await expect(guide.getByRole("link")).toHaveCount(0);
  await toggle.click();
  await expect(guide).toHaveJSProperty("open", true);
  await expect(guide.getByRole("link")).toHaveText(topics.map(([label]) => label));
  for (const [label, id] of topics) {
    await expect(guide.getByRole("link", { name: label, exact: true })).toHaveAttribute("href", `/kenali-tb#${id}`);
  }
  await toggle.click();
  await expect(guide).toHaveJSProperty("open", false);

  for (const [label, id] of topics.slice(0, -1)) {
    await page.goto("/");
    await toggle.click();
    await guide.getByRole("link", { name: label, exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`/kenali-tb#${id}$`));
    await expect(page.locator(`details#${id} > p`)).toBeVisible();
  }
});

test("the home guide links to the shared PRABU TB service FAQs", async ({ page }) => {
  await page.goto("/");
  await page.getByText("Panduan warga", { exact: true }).click();
  await page.getByRole("link", { name: "Tanya jawab PRABU TB", exact: true }).click();
  await expect(page).toHaveURL(/kenali-tb#tanya-jawab$/);
  const faq = page.getByRole("region", { name: "Tanya jawab PRABU TB" });
  for (const [title, answer] of [
    ["Bagaimana cara mendaftar?", "pilih desa tempat tinggal"],
    ["Bagaimana cara mengirim skrining?", "beri persetujuan"],
    ["Di mana saya mendapatkan Nomor Obat?", "Petugas Puskesmas yang menangani Anda"],
    ["Di mana pengingat kontrol?", "Buka Pengingat di Beranda"],
  ]) {
    const content = faq.getByText(answer, { exact: false });
    await expect(content).toBeHidden();
    await faq.getByText(title, { exact: true }).click();
    await expect(content).toBeVisible();
  }
});

test("the Indonesian user guide is reachable and its contents navigate on mobile and desktop", async ({ page }) => {
  for (const width of [320, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/");
    await page.getByRole("banner").getByRole("link", { name: "Panduan Pengguna" }).click();
    await expect(page).toHaveTitle("Panduan Pengguna | PRABU TB");
    await expect(page.getByRole("heading", { name: "Panduan Pengguna PRABU TB" })).toBeVisible();
    const contents = page.getByRole("navigation", { name: "Daftar isi" });
    for (const [label, section] of [
      ["Beranda dan akun", "mulai"], ["Warga", "warga"], ["Kader Desa", "kader"],
      ["Petugas PKM", "petugas"], ["Fitur Preview", "preview"],
    ]) {
      await contents.getByRole("link", { name: label, exact: true }).click();
      await expect(page).toHaveURL(new RegExp(`/panduan#${section}$`));
      await expect(page.getByRole("heading", { name: label, exact: true })).toBeInViewport();
    }
    await page.getByText("Lihat 16 pertanyaan skrining", { exact: true }).click();
    const questions = page.locator("#warga details").first().getByRole("listitem");
    await expect(questions).toHaveCount(16);
    await expect(questions.last()).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  }
});

test("signing in midway preserves guest answers and resumes at the first unanswered question", { tag: "@cross-browser" }, async ({ page }) => {
  await page.goto("/masuk?tujuan=screening");
  await page.getByRole("radio", { name: "Ya", exact: true }).check();
  const detail = "Sekitar satu bulan";
  await page.getByRole("textbox").fill(detail);
  await page.getByRole("button", { name: "Lanjut", exact: true }).click();
  await page.getByRole("button", { name: "Masuk", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Masuk sebagai Warga" })).toBeVisible();
  await page.goBack();
  await expect(page.getByText(/Pertanyaan 2 dari/)).toBeVisible();
  await page.getByRole("button", { name: "Kembali", exact: true }).click();
  await expect(page.getByRole("textbox")).toHaveValue(detail);
  await page.getByRole("button", { name: "Masuk", exact: true }).click();
  await page.getByRole("button", { name: "Coba dengan akun contoh" }).click();
  await expect(page.getByText(/Pertanyaan 2 dari/)).toBeVisible();
  await page.getByRole("button", { name: "Kembali", exact: true }).click();
  await expect(page.getByRole("radio", { name: "Ya", exact: true })).toBeChecked();
  await expect(page.getByRole("textbox")).toHaveValue(detail);
});
