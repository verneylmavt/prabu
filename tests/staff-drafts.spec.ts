import { randomInt } from "node:crypto";
import { expect, test } from "@playwright/test";

test("a refresh cannot replace an edited record without confirmation", { tag: "@cross-browser" }, async ({ page }) => {
  await expect(await page.request.post("/api/workspace", {
    data: { action: "demo", role: "staff" },
  })).toBeOK();
  await page.goto("/ruang?tab=screenings");
  await page.getByRole("button", { name: /^Tri Mulyani/ }).click();
  const notes = page.getByLabel("Keterangan", { exact: true });
  const draft = "Draf saat data dimuat ulang.";
  await notes.fill(draft);

  // Simulate a record archived by another session between refreshes.
  let archived = true;
  await page.route("**/api/workspace", async (route) => {
    const response = await route.fetch();
    const payload = await response.json();
    if (archived) payload.data.screenings = [];
    await route.fulfill({ response, json: payload });
  });
  const refreshed = page.waitForResponse("**/api/workspace");
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await refreshed;
  const warning = page.getByRole("dialog", { name: "Perubahan belum tersimpan" });
  const reload = page.getByRole("button", { name: "Muat ulang data" });
  await expect(warning).toBeHidden();
  await expect(notes).toHaveValue(draft);
  await reload.click();
  await warning.getByRole("button", { name: "Lanjutkan mengedit" }).click();
  await expect(notes).toHaveValue(draft);
  archived = false;
  await reload.click();
  await expect(warning).toBeVisible();
  // A newer poll arrives while the discard decision is still pending.
  archived = true;
  const newer = page.waitForResponse("**/api/workspace");
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await newer;
  await warning.getByRole("button", { name: "Buang perubahan" }).click();
  await expect(page.getByRole("region", { name: "Detail rekam" })).toBeHidden();
  await expect(page.getByRole("region", { name: "Daftar rekam" })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Tri Mulyani/ })).toHaveCount(0);
});

test("discarding a sibling draft takes effect only after the staff save succeeds", { tag: "@cross-browser" }, async ({ page }) => {
  const suffix = String(randomInt(1_000_000_000)).padStart(9, "0");
  const name = `Kontak Uji Draf ${suffix}`;
  await expect(await page.request.post("/api/workspace", {
    data: { action: "demo", role: "staff" },
  })).toBeOK();
  await expect(await page.request.post("/api/workspace", {
    data: {
      action: "create-contact",
      name,
      nik: "0000000" + suffix,
      phone: "0800" + suffix,
      gender: "Perempuan",
      villageId: "kesamben-wetan",
      address: "Alamat pengujian sintetis",
    },
  })).toBeOK();

  await page.goto("/ruang?tab=contacts");
  const list = page.getByRole("region", { name: "Daftar rekam", exact: true });
  await list.getByRole("searchbox", { name: "Cari data", exact: true }).fill(name);
  await list.getByRole("button", { name: new RegExp(`^${name}`) }).click();

  const detail = page.getByRole("region", { name: "Detail rekam", exact: true });
  const assessment = detail.getByRole("combobox", { name: "Status pemeriksaan", exact: true });
  const save = detail.getByRole("button", { name: "Simpan pemeriksaan", exact: true });
  const warning = page.getByRole("dialog", { name: "Perubahan belum tersimpan", exact: true });
  const discard = warning.getByRole("button", { name: "Buang perubahan", exact: true });
  const schedule = detail.getByText("Tambah jadwal kontrol", { exact: true });
  const note = detail.getByLabel("Catatan kontrol", { exact: true });
  const draft = "Catatan kontrol sintetis yang belum disimpan.";

  await schedule.click();
  await note.fill(draft);
  await expect(assessment).toHaveValue("pending");
  await assessment.selectOption("negative");

  const failure = "Pemeriksaan kontak belum dapat disimpan.";
  let rejectSave = true;
  await page.route("**/api/workspace", async (route) => {
    const request = route.request();
    if (rejectSave && request.method() === "POST" && request.postDataJSON().action === "update-contact") {
      await route.fulfill({ status: 503, json: { error: failure } });
      return;
    }
    await route.continue();
  });

  await save.click();
  await expect(warning).toBeVisible();
  await discard.click();
  await expect(detail.getByRole("alert").filter({ hasText: failure })).toBeVisible();
  await expect(note).toHaveValue(draft);
  await expect(assessment).toHaveValue("negative");

  rejectSave = false;
  await save.click();
  await expect(warning).toBeVisible();
  await discard.click();
  await expect(detail.getByRole("status").filter({ hasText: "Pemeriksaan kontak erat tersimpan." })).toBeVisible();
  await expect(note).toHaveValue("");

  await detail.getByRole("button", { name: "Kembali ke daftar", exact: true }).click();
  await expect(detail).toBeHidden();
  await expect(warning).toBeHidden();
});
