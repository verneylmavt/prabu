import { randomInt, randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import type { Workspace } from "../lib/server/contracts";

test("completed guest screening resumes at consent and only sends the applied draft", { tag: "@cross-browser" }, async ({ page, request }) => {
  const suffix = String(randomInt(1_000_000_000)).padStart(9, "0");
  const resident = {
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
  const registered = await request.post("/api/workspace", { data: { action: "register", ...resident } });
  expect(registered.ok()).toBeTruthy();
  const { data: { questions } } = await registered.json() as { data: Workspace };
  expect(questions).toHaveLength(16);

  const originalNote = "Catatan uji pertama.";
  const removedNote = "Catatan uji kedua.";
  const updatedNote = "Catatan uji diperbarui.";
  const discardedNote = "Catatan uji dibatalkan.";
  const yes = page.getByRole("radio", { name: "Ya", exact: true });
  const no = page.getByRole("radio", { name: "Tidak", exact: true });
  const detail = page.getByRole("textbox", { name: /^Keterangan/ });
  const next = page.getByRole("button", { name: "Lanjut", exact: true });
  const review = page.getByRole("button", { name: "Periksa jawaban", exact: true });
  const consent = page.getByRole("checkbox", { name: /^Saya setuju/ });
  const send = page.getByRole("button", { name: "Kirim skrining", exact: true });

  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto("/masuk?tujuan=screening");
  for (const [index, question] of questions.entries()) {
    await expect(page.getByText(question.text, { exact: true })).toBeVisible();
    if (index < 2) {
      await yes.check();
      await detail.fill(index === 0 ? originalNote : removedNote);
      if (index === 0) {
        expect(await detail.evaluate((element) => {
          const form = element.closest("form")!;
          return element.getBoundingClientRect().right <= form.getBoundingClientRect().right + 1;
        })).toBe(true);
      }
    } else {
      await no.check();
    }
    await next.click();
  }
  await expect(review).toHaveCount(0);
  await expect(page.getByText("Ini versi demo. Gunakan data fiktif.", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Masuk untuk mengirim" }).click();
  await page.getByLabel("Email", { exact: true }).fill(resident.email);
  await page.getByLabel("Kata sandi", { exact: true }).fill(resident.password);
  await page.getByRole("button", { name: "Masuk", exact: true }).click();
  await expect(consent).toBeVisible();
  await expect(consent).not.toBeChecked();

  let submissions = 0;
  await page.route("**/api/workspace", async (route) => {
    const request = route.request();
    if (request.method() === "POST" && request.postDataJSON().action === "submit-screening") {
      submissions++;
      if (submissions === 1) {
        await route.fulfill({ status: 503, json: { error: "Gagal mengirim. Coba lagi." } });
        return;
      }
    }
    await route.continue();
  });

  const list = page.getByRole("list", { name: "16 pertanyaan" });
  const first = list.getByRole("button", { name: /^Pertanyaan 1 Ya Ubah/ });
  const second = list.getByRole("button", { name: /^Pertanyaan 2 (Ya|Tidak) Ubah/ });
  const back = page.getByRole("button", { name: "Kembali ke persetujuan" });
  const apply = page.getByRole("button", { name: "Terapkan" });

  await consent.check();
  await review.click();
  await expect(list.getByRole("listitem")).toHaveCount(16);
  await expect(first).toContainText(originalNote);
  await expect(second).toContainText(removedNote);
  await expect(send).toHaveCount(0);
  await first.click();
  await detail.fill(discardedNote);
  await page.getByRole("button", { name: "Batal" }).click();
  await expect(first).toBeFocused();
  await expect(first).toContainText(originalNote);
  await back.click();
  await expect(review).toBeFocused();
  await expect(consent).toBeChecked();

  await review.click();
  await first.click();
  await detail.fill(" " + originalNote + " ");
  await apply.click();
  await back.click();
  await expect(consent).toBeChecked();

  await review.click();
  await first.click();
  await detail.fill(updatedNote);
  await apply.click();
  await expect(page.getByText("Draf diperbarui. Belum dikirim.")).toBeVisible();
  await expect(first).toContainText(updatedNote);
  await back.click();
  await expect(consent).not.toBeChecked();
  await send.click();
  await expect(page.getByRole("main").getByRole("alert")).toHaveText("Berikan persetujuan untuk mengirim jawaban.");
  expect(submissions).toBe(0);

  await consent.check();
  await review.click();
  await second.click();
  await no.check();
  await expect(detail).toHaveCount(0);
  await apply.click();
  await expect(second).toContainText("Tidak");
  await expect(second).not.toContainText(removedNote);
  await back.click();
  await expect(consent).not.toBeChecked();

  await consent.check();
  await send.click();
  await expect(page.getByRole("main").getByRole("alert")).toHaveText("Gagal mengirim. Coba lagi.");
  await review.click();
  await expect(first).toContainText(updatedNote);
  await expect(second).not.toContainText(removedNote);
  await back.click();
  await expect(consent).toBeChecked();
  await send.click();
  await expect(page.getByRole("heading", { name: "Skrining berhasil dikirim" })).toBeVisible();
  expect(submissions).toBe(2);

  const response = await page.request.get("/api/workspace");
  expect(response.ok()).toBeTruthy();
  const { data: { screenings } } = await response.json() as { data: Workspace };
  expect(screenings).toHaveLength(1);
  expect(screenings[0].answers).toEqual(Object.fromEntries(questions.map(({ id }, index) => [id, index === 0])));
  expect(screenings[0].details).toEqual({ [questions[0].id]: updatedNote });
});
