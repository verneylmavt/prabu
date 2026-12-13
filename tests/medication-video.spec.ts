import { randomInt, randomUUID } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, test, type APIRequestContext } from "@playwright/test";
import { performAction } from "../lib/server/actions";
import { localDay, offsetDays } from "../lib/server/calendar";
import type { Workspace } from "../lib/server/contracts";
import { withDatabase } from "../lib/server/database";
import { flushPendingVideoDeletions, parseMedicationVideo, playbackMedicationVideo, saveMedicationVideo } from "../lib/server/medication-video";

// Two 16×16 blue frames encoded as H.264 in an MP4 container.
const sample = Buffer.from([
  "AAAAIGZ0eXBpc29tAAACAGlzb21pc28yYXZjMW1wNDEAAAMqbW9vdgAAAGxtdmhkAAAAAAAAAAAAAAAAAAAD6AAAAZAAAQAAAQAA",
  "AAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAgAA",
  "AlV0cmFrAAAAXHRraGQAAAADAAAAAAAAAAAAAAABAAAAAAAAAZAAAAAAAAAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAABAAAA",
  "AAAAAAAAAAAAAABAAAAAABAAAAAQAAAAAAAkZWR0cwAAABxlbHN0AAAAAAAAAAEAAAGQAAAAAAABAAAAAAHNbWRpYQAAACBtZGhk",
  "AAAAAAAAAAAAAAAAAAAoAAAAEABVxAAAAAAALWhkbHIAAAAAAAAAAHZpZGUAAAAAAAAAAAAAAABWaWRlb0hhbmRsZXIAAAABeG1p",
  "bmYAAAAUdm1oZAAAAAEAAAAAAAAAAAAAACRkaW5mAAAAHGRyZWYAAAAAAAAAAQAAAAx1cmwgAAAAAQAAAThzdGJsAAAAuHN0c2QA",
  "AAAAAAAAAQAAAKhhdmMxAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAAAABAAEABIAAAASAAAAAAAAAABFExhdmM2My4xLjEwMiBsaWJ4",
  "MjY0AAAAAAAAAAAAAAAAGP//AAAALmF2Y0MBQsAK/+EAFmdCwArZHsBEAAADAAQAAAMAKDxImSABAAVoy4PLIAAAABBwYXNwAAAA",
  "AQAAAAEAAAAUYnRydAAAAAAAAAKUAAAAAAAAABhzdHRzAAAAAAAAAAEAAAACAAAIAAAAABRzdHNzAAAAAAAAAAEAAAABAAAAHHN0",
  "c2MAAAAAAAAAAQAAAAEAAAACAAAAAQAAABxzdHN6AAAAAAAAAAAAAAACAAAAGAAAAAkAAAAUc3RjbwAAAAAAAAABAAADWgAAAGF1",
  "ZHRhAAAAWW1ldGEAAAAAAAAAIWhkbHIAAAAAAAAAAG1kaXJhcHBsAAAAAAAAAAAAAAAALGlsc3QAAAAkqXRvbwAAABxkYXRhAAAA",
  "AQAAAABMYXZmNjMuMS4xMDIAAAAIZnJlZQAAACltZGF0AAAAFGWIhAQ8RigAC+PHAAFhCOAAIbOAAAAABUGaOB/q",
].join(""), "base64");

async function act(request: APIRequestContext, action: string, fields: Record<string, unknown> = {}) {
  const response = await request.post("/api/workspace", { data: { action, ...fields } });
  const body = await response.json() as { data?: Workspace; error?: string };
  expect(response.ok(), action + ": " + (body.error ?? "")).toBeTruthy();
  if (!body.data) throw new Error("Missing workspace for " + action);
  return body.data;
}

function upload(request: APIRequestContext, caseId: number, date: string, buffer = sample, mimeType = "video/mp4", headers?: Record<string, string>) {
  return request.post("/api/medication-videos", {
    headers,
    multipart: { caseId: String(caseId), date, file: { name: "contoh.mp4", mimeType, buffer } },
  });
}

test("only the resident can upload an eligible day's MP4, and playback stays private", async ({ page, playwright, baseURL }) => {
  const staff = await playwright.request.newContext({ baseURL });
  const kader = await playwright.request.newContext({ baseURL });
  const otherResident = await playwright.request.newContext({ baseURL });
  const guest = await playwright.request.newContext({ baseURL });
  const resident = page.request;
  let caseId: number | undefined;
  try {
    const { today } = await act(staff, "demo", { role: "staff" });
    await act(kader, "demo", { role: "kader" });
    await act(otherResident, "demo", { role: "resident" });
    const suffix = String(randomInt(100_000_000)).padStart(8, "0");
    const person = {
      name: "Warga Video Uji", nik: `90000000${suffix}`, gender: "Perempuan", phone: `0812${suffix}`,
      address: "Dusun Uji", villageId: "kesamben-wetan", dateOfBirth: "1990-02-01",
      email: `video-${randomUUID()}@example.test`, password: "Pengujian-PRABU-2026!",
    };
    await act(resident, "register", { ...person, role: "resident" });
    const { cases } = await act(staff, "create-patient", { ...person, confirmed: true, diagnosis: "tb_so" });
    caseId = cases.find((record) => record.person.nik === person.nik)?.id;
    if (!caseId) throw new Error("Missing synthetic patient case");
    const code = String(randomInt(31_000_000_000, 39_000_000_000));
    await act(staff, "configure-treatment", { caseId, code, startDate: today });
    expect((await upload(resident, caseId, today)).status()).toBe(409);
    await act(resident, "activate-treatment", { caseId, code, kind: "patient" });
    expect((await upload(resident, caseId, today)).status()).toBe(409);
    const recorded = await act(resident, "log-dose", { caseId, date: today, taken: true });
    expect(recorded.cases.find((record) => record.id === caseId)?.doses).toEqual([{ date: today, taken: true }]);

    expect((await upload(guest, caseId, today)).status()).toBe(401);
    expect((await upload(staff, caseId, today)).status()).toBe(403);
    expect((await upload(kader, caseId, today)).status()).toBe(403);
    expect((await upload(otherResident, caseId, today)).status()).toBe(404);
    expect((await upload(resident, caseId, today, sample, "video/mp4", { origin: "https://example.test" })).status()).toBe(403);
    expect((await upload(resident, caseId, offsetDays(today, 1))).status()).toBe(409);
    expect((await upload(resident, caseId, today, sample, "text/plain")).status()).toBe(415);
    expect((await upload(resident, caseId, today, sample.subarray(0, 32))).status()).toBe(415);
    expect((await upload(resident, caseId, today, Buffer.alloc(2_000_001))).status()).toBe(413);

    const responses = await Promise.all([upload(resident, caseId, today), upload(resident, caseId, today)]);
    expect(responses.map((response) => response.status()).sort()).toEqual([201, 409]);
    const saved = responses.find((response) => response.status() === 201)!;
    const { video } = await saved.json() as { video: { id: string; date: string; uploadedAt: string } };
    expect(video).toEqual({ id: expect.any(String), date: today, uploadedAt: expect.any(String) });
    const updated = await resident.get("/api/workspace");
    const workspace = (await updated.json() as { data: Workspace }).data;
    expect(workspace.cases.find((record) => record.id === caseId)?.videos).toEqual([
      { id: video.id, date: video.date, status: "uploaded", canPlay: true },
    ]);

    const route = `/api/medication-videos/${video.id}`;
    expect((await guest.get(route)).status()).toBe(401);
    expect((await otherResident.get(route)).status()).toBe(404);
    expect((await kader.get(route)).status()).toBe(403);
    const response = await resident.get(route);
    expect(response.status()).toBe(200);
    expect(response.headers()).toMatchObject({ "cache-control": "private, no-store", "content-type": "video/mp4", "accept-ranges": "bytes" });
    expect(await response.body()).toEqual(sample);

    const partial = await staff.get(route, { headers: { range: "bytes=4-7" } });
    expect(partial.status()).toBe(206);
    expect(partial.headers()["content-range"]).toBe(`bytes 4-7/${sample.length}`);
    expect((await partial.body()).toString()).toBe("ftyp");
    const suffixBytes = await staff.get(route, { headers: { range: "bytes=-4" } });
    expect(suffixBytes.status()).toBe(206);
    expect(await suffixBytes.body()).toEqual(sample.subarray(-4));
    const invalidRange = await staff.get(route, { headers: { range: "bytes=9999-" } });
    expect(invalidRange.status()).toBe(416);
    expect(invalidRange.headers()["content-range"]).toBe(`bytes */${sample.length}`);

    await page.route("**/video-attachment-test", (intercept) => intercept.fulfill({
      contentType: "text/html",
      body: `<!doctype html><video controls preload="metadata" src="${route}"></video>`,
    }));
    await page.goto("/video-attachment-test");
    await expect.poll(() => page.locator("video").evaluate((element: HTMLVideoElement) => element.videoWidth)).toBe(16);

    await act(staff, "delete-case", { caseId });
    caseId = undefined;
    expect((await resident.get(route)).status()).toBe(404);
    expect((await staff.get(route)).status()).toBe(404);
  } finally {
    if (caseId) await act(staff, "delete-case", { caseId });
    await Promise.all([staff.dispose(), kader.dispose(), otherResident.dispose(), guest.dispose()]);
  }
});

test("late uploads, the storage cap, and stale object cleanup honor the course and deletion state", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "prabu-video-test-"));
  const files = path.join(directory, "videos");
  const environment = {
    TB_PREVIEW_MODE: "1", TB_DB_PATH: path.join(directory, "test.sqlite"), TB_VIDEO_DIR: files,
    VERCEL: "", VERCEL_ENV: "", TURSO_DATABASE_URL: "", TURSO_AUTH_TOKEN: "",
  };
  const previous = Object.keys(environment).map((key) => [key, process.env[key]] as const);
  Object.assign(process.env, environment);
  try {
    await withDatabase(async (db) => {
      const { user } = await performAction(db, null, { action: "demo", role: "resident" });
      if (!user) throw new Error("Missing demo resident");
      const course = await db.prepare(`
        SELECT c.id AS caseId, t.id AS courseId FROM care_cases c JOIN treatment_courses t ON t.case_id = c.id
        WHERE c.user_id = ? AND c.kind = 'patient' AND t.status = 'active' AND t.closed_at IS NULL
      `).get(user.id);
      const caseId = Number(course?.caseId);
      const courseId = Number(course?.courseId);
      expect(caseId).toBeGreaterThan(0);
      const today = localDay();
      const logged = offsetDays(today, -1);
      const unlogged = offsetDays(today, -3);
      const form = new FormData();
      form.set("caseId", String(caseId));
      form.set("date", logged);
      form.set("file", new File([new Uint8Array(sample)], "contoh.mp4", { type: "video/mp4" }));
      const input = await parseMedicationVideo(new Request("http://localhost", { method: "POST", body: form }));
      await expect(saveMedicationVideo(db, user, { ...input, date: unlogged })).rejects.toMatchObject({ status: 409 });
      await expect(saveMedicationVideo(db, user, { ...input, courseId: courseId + 1 })).rejects.toMatchObject({ status: 409 });

      const queuedId = randomUUID();
      const queuedKey = `medication-videos/${queuedId}.mp4`;
      const staleId = randomUUID();
      const staleKey = `medication-videos/${staleId}.mp4`;
      const now = new Date().toISOString();
      const hour = 60 * 60 * 1000;
      await mkdir(files);
      await writeFile(path.join(files, `${queuedId}.mp4`), sample);
      await writeFile(path.join(files, `${staleId}.mp4`), sample);
      await db.prepare(`
        INSERT INTO medication_videos (id, case_id, course_id, date, object_key, content_type, byte_size, created_at)
        VALUES (?, ?, ?, ?, ?, 'video/mp4', ?, ?)
      `).run(staleId, caseId, courseId, logged, staleKey, sample.length, new Date(Date.now() - hour).toISOString());
      await db.prepare(`
        INSERT INTO pending_video_deletions (object_key, queued_at, byte_size, not_before) VALUES (?, ?, ?, ?)
      `).run(queuedKey, now, 500_000_000, new Date(Date.now() + hour).toISOString());

      const request = new Request("http://localhost");
      await expect(playbackMedicationVideo(db, user, staleId, request)).rejects.toMatchObject({ status: 404 });
      await expect(saveMedicationVideo(db, user, input)).rejects.toMatchObject({ status: 507 });
      expect(await db.prepare("SELECT 1 FROM medication_videos WHERE id = ?").get(staleId)).toBeUndefined();
      await expect(readFile(path.join(files, `${staleId}.mp4`))).rejects.toMatchObject({ code: "ENOENT" });
      expect(await readFile(path.join(files, `${queuedId}.mp4`))).toEqual(sample);

      await db.prepare("UPDATE pending_video_deletions SET not_before = NULL WHERE object_key = ?").run(queuedKey);
      await flushPendingVideoDeletions(db);
      await flushPendingVideoDeletions(db);
      expect(await db.prepare("SELECT 1 FROM pending_video_deletions").get()).toBeUndefined();
      await expect(readFile(path.join(files, `${queuedId}.mp4`))).rejects.toMatchObject({ code: "ENOENT" });
      await db.prepare("UPDATE treatment_courses SET status = 'completed', completed_on = ? WHERE id = ?").run(today, courseId);
      const saved = await saveMedicationVideo(db, user, input);
      expect(await readFile(path.join(files, `${saved.id}.mp4`))).toEqual(sample);
      await db.prepare("UPDATE treatment_courses SET closed_at = ? WHERE id = ?").run(now, courseId);
      await expect(saveMedicationVideo(db, user, { ...input, date: offsetDays(today, -2) })).rejects.toMatchObject({ status: 409 });
      expect((await playbackMedicationVideo(db, user, saved.id, request)).status).toBe(200);
      const staff = (await performAction(db, null, { action: "demo", role: "staff" })).user;
      await performAction(db, staff, { action: "delete-case", caseId });
      await flushPendingVideoDeletions(db);
      await expect(readFile(path.join(files, `${saved.id}.mp4`))).rejects.toMatchObject({ code: "ENOENT" });
    });
  } finally {
    for (const [key, value] of previous) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    await rm(directory, { recursive: true, force: true });
  }
});
