import { randomUUID } from "node:crypto";
import { mkdir, open, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { BlobNotFoundError, del, get, put } from "@vercel/blob";
import { localDay, looksLikeDay } from "./calendar";
import type { User } from "./contracts";
import type { Connection, Database } from "./database-driver";

const maxVideoBytes = 2_000_000;
const maxRequestBytes = maxVideoBytes + 16_000;
const maxStoredBytes = 500_000_000;
const reservationAge = 10 * 60 * 1000;
const mp4 = "video/mp4";
const videoIdPattern = "[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}";
const videoId = new RegExp(`^${videoIdPattern}$`);
const objectKeyPattern = new RegExp(`^medication-videos/(${videoIdPattern}\\.mp4)$`);
const privateHeaders = {
  "Cache-Control": "private, no-store",
  "Cross-Origin-Resource-Policy": "same-origin",
  "Vary": "Cookie",
  "X-Content-Type-Options": "nosniff",
};

export class MedicationVideoError extends Error {
  constructor(message: string, public readonly status = 400) {
    super(message);
  }
}

export function videoJson(body: unknown, status: number) {
  return Response.json(body, { status, headers: privateHeaders });
}

export function videoErrorResponse(error: unknown) {
  if (error instanceof MedicationVideoError) return videoJson({ error: error.message }, error.status);
  console.error("Medication video request failed", error instanceof Error ? error.name : "Unknown error");
  return videoJson({ error: "Video belum dapat diproses. Silakan coba lagi." }, 500);
}

type ByteRange = { start: number; end: number };
type Storage = { localDirectory: string } | { privateBlob: true };

function videoStorage(): Storage | undefined {
  if (process.env.TB_PREVIEW_MODE !== "1" || process.env.TB_DEMO_MODE === "0" || process.env.VERCEL_ENV === "production") return undefined;

  if (process.env.VERCEL === "1" || process.env.TURSO_DATABASE_URL || process.env.TURSO_AUTH_TOKEN) {
    if (process.env.VERCEL_ENV === "preview" && (process.env.BLOB_STORE_ID || process.env.BLOB_READ_WRITE_TOKEN)) {
      return { privateBlob: true };
    }
    return undefined;
  }

  const directory = process.env.TB_VIDEO_DIR || (process.env.TB_DB_PATH && `${process.env.TB_DB_PATH}.medication-videos`);
  if (directory) return { localDirectory: path.resolve(/* turbopackIgnore: true */ directory) };
}

export function medicationVideoEnabled(): boolean {
  return Boolean(videoStorage());
}

function requireStorage() {
  const storage = videoStorage();
  if (!storage) throw new MedicationVideoError("Video belum tersedia di lingkungan ini.", 503);
  return storage;
}

function storageFilename(key: string) {
  const filename = objectKeyPattern.exec(key)?.[1];
  if (!filename) throw new Error("Invalid medication video object key");
  return filename;
}

async function saveObject(storage: Storage, key: string, data: ArrayBuffer) {
  const filename = storageFilename(key);
  if ("localDirectory" in storage) {
    await mkdir(storage.localDirectory, { recursive: true, mode: 0o700 });
    await writeFile(path.join(/* turbopackIgnore: true */ storage.localDirectory, filename), Buffer.from(data), { flag: "wx", mode: 0o600 });
  } else {
    await put(key, data, { access: "private", contentType: mp4, cacheControlMaxAge: 60, abortSignal: AbortSignal.timeout(30_000) });
  }
}

type Mp4Box = { type: string; start: number; end: number };

function mp4Boxes(data: Buffer, start: number, end: number): Mp4Box[] | undefined {
  const boxes: Mp4Box[] = [];
  for (let offset = start; offset < end;) {
    if (end - offset < 8) return undefined;
    const type = data.toString("latin1", offset + 4, offset + 8);
    let size = data.readUInt32BE(offset);
    let header = 8;
    if (size === 0) size = end - offset;
    if (size === 1) {
      if (end - offset < 16) return undefined;
      size = Number(data.readBigUInt64BE(offset + 8));
      header = 16;
    }
    if (size < header || size > end - offset) return undefined;
    boxes.push({ type, start: offset + header, end: offset + size });
    offset += size;
  }
  return boxes;
}

function isVideoMp4(data: Buffer) {
  const boxes = mp4Boxes(data, 0, data.length);
  const fileType = boxes?.[0];
  if (fileType?.type !== "ftyp" || fileType.end - fileType.start < 8 || (fileType.end - fileType.start) % 4 !== 0) return false;
  const supportedBrand = /^(?:iso[m2-9]|mp4[12]|avc1|M4V |MSNV|dash|cmf[cs])$/;
  const brands = [data.toString("latin1", fileType.start, fileType.start + 4)];
  for (let offset = fileType.start + 8; offset < fileType.end; offset += 4) {
    brands.push(data.toString("latin1", offset, offset + 4));
  }
  if (!brands.some((brand) => supportedBrand.test(brand))) return false;

  const movie = boxes?.find(({ type }) => type === "moov");
  if (!movie || !boxes?.some(({ type, start, end }) => type === "mdat" && end > start)) return false;
  return mp4Boxes(data, movie.start, movie.end)?.some((track) => {
    if (track.type !== "trak") return false;
    const media = mp4Boxes(data, track.start, track.end)?.find(({ type }) => type === "mdia");
    if (!media) return false;
    const handler = mp4Boxes(data, media.start, media.end)?.find(({ type }) => type === "hdlr");
    return handler && handler.end - handler.start >= 12 && data.toString("latin1", handler.start + 8, handler.start + 12) === "vide";
  }) ?? false;
}

export async function parseMedicationVideo(request: Request) {
  const contentType = request.headers.get("content-type");
  if (contentType?.split(";")[0].trim().toLowerCase() !== "multipart/form-data" || !request.body) {
    throw new MedicationVideoError("Pilih file video MP4 untuk diunggah.", 415);
  }
  const tooLarge = () => new MedicationVideoError("Ukuran video maksimal 2 MB.", 413);
  if (Number(request.headers.get("content-length")) > maxRequestBytes) throw tooLarge();

  let received = 0;
  const body = request.body.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      received += chunk.byteLength;
      if (received > maxRequestBytes) throw tooLarge();
      controller.enqueue(chunk);
    },
  }));
  let form: FormData;
  try {
    form = await new Response(body, { headers: { "Content-Type": contentType } }).formData();
  } catch {
    if (received > maxRequestBytes) throw tooLarge();
    throw new MedicationVideoError("Format unggahan video tidak valid.");
  }
  const caseId = form.get("caseId");
  const courseId = form.get("courseId");
  const date = form.get("date");
  const file = form.get("file");
  if (!isFormId(caseId)) {
    throw new MedicationVideoError("Nomor rekam perawatan tidak valid.");
  }
  if (courseId !== null && !isFormId(courseId)) throw new MedicationVideoError("Nomor perawatan tidak valid.");
  if (typeof date !== "string" || !looksLikeDay(date)) throw new MedicationVideoError("Tanggal video tidak valid.");
  if (["caseId", "courseId", "date", "file"].some((name) => form.getAll(name).length > 1)) {
    throw new MedicationVideoError("Format unggahan video tidak valid.");
  }
  if (!(file instanceof File) || file.type !== mp4 || !file.size) throw new MedicationVideoError("Pilih video berformat MP4.", 415);
  if (file.size > maxVideoBytes) throw tooLarge();
  const data = await file.arrayBuffer();
  if (!isVideoMp4(Buffer.from(data))) throw new MedicationVideoError("File MP4 tidak berisi video yang valid.", 415);
  return { caseId: Number(caseId), courseId: courseId === null ? undefined : Number(courseId), date, data };
}

function isFormId(value: FormDataEntryValue | null): value is string {
  return typeof value === "string" && /^[1-9]\d*$/.test(value) && Number.isSafeInteger(Number(value));
}

type VideoUpload = Awaited<ReturnType<typeof parseMedicationVideo>>;

async function eligibleCourse(db: Database, user: User, { caseId, courseId: expectedCourseId, date }: VideoUpload, today: string) {
  const record = await db.prepare(`
    SELECT c.id, t.id AS courseId, t.start_date AS startDate, t.end_date AS endDate, t.activated_on AS activatedOn,
      t.status, EXISTS(SELECT 1 FROM course_doses d WHERE d.course_id = t.id AND d.date = ?) AS taken
    FROM care_cases c LEFT JOIN treatment_courses t ON t.case_id = c.id AND t.closed_at IS NULL
    WHERE c.id = ? AND c.user_id = ? AND c.archived_at IS NULL
      AND c.converted_case_id IS NULL AND c.converted_at IS NULL AND (c.kind <> 'contact' OR c.assessment <> 'positive')
  `).get(date, caseId, user.id);
  if (!record) throw new MedicationVideoError("Rekam perawatan tidak ditemukan.", 404);
  const { courseId, startDate, endDate, activatedOn, status, taken } = record;
  if (!courseId || !activatedOn || !startDate || !endDate || (status !== "active" && status !== "restart" && status !== "completed")) {
    throw new MedicationVideoError("Kalender obat belum aktif atau perawatan sudah diarsipkan.", 409);
  }
  if (date < String(startDate) || date > String(endDate) || date > today || !taken) {
    throw new MedicationVideoError("Tanggal ini belum tersedia untuk mengunggah video.", 409);
  }
  if (expectedCourseId !== undefined && expectedCourseId !== Number(courseId)) {
    throw new MedicationVideoError("Perawatan sudah berubah. Muat ulang kalender obat.", 409);
  }
  return Number(courseId);
}

async function queueUnfinishedUploads(db: Connection, now: Date) {
  const staleAt = new Date(now.getTime() - reservationAge).toISOString();
  await db.transaction(async (db) => {
    await db.prepare(`
      INSERT OR IGNORE INTO pending_video_deletions (object_key, queued_at, byte_size)
      SELECT object_key, ?, byte_size FROM medication_videos WHERE uploaded_at IS NULL AND created_at <= ?
    `).run(now.toISOString(), staleAt);
    await db.prepare("DELETE FROM medication_videos WHERE uploaded_at IS NULL AND created_at <= ?").run(staleAt);
  });
}

export async function flushPendingVideoDeletions(db: Connection) {
  const storage = videoStorage();
  if (!storage) return;

  const now = new Date();
  await queueUnfinishedUploads(db, now);
  const queued = await db.prepare(`
    SELECT object_key AS objectKey FROM pending_video_deletions WHERE not_before IS NULL OR not_before <= ?
    ORDER BY queued_at LIMIT 100
  `).all(now.toISOString());
  const keys = queued.map(({ objectKey }) => String(objectKey)).filter((key) => objectKeyPattern.test(key));
  if (!keys.length) return;
  if ("localDirectory" in storage) {
    const directory = storage.localDirectory;
    for (const key of keys) {
      try {
        await rm(path.join(/* turbopackIgnore: true */ directory, storageFilename(key)), { force: true });
      } catch (error) {
        console.error("Medication video deletion will be retried", error instanceof Error ? error.name : "Unknown error");
        continue;
      }
      await db.prepare("DELETE FROM pending_video_deletions WHERE object_key = ?").run(key);
    }
    return;
  }
  try {
    await del(keys, { abortSignal: AbortSignal.timeout(8_000) });
  } catch (error) {
    if (!(error instanceof BlobNotFoundError)) {
      console.error("Medication video deletion will be retried", error instanceof Error ? error.name : "Unknown error");
      return;
    }
  }
  await db.prepare(`DELETE FROM pending_video_deletions WHERE object_key IN (${keys.map(() => "?").join(",")})`).run(...keys);
}

export async function saveMedicationVideo(db: Connection, user: User, upload: VideoUpload) {
  const storage = requireStorage();
  await flushPendingVideoDeletions(db);
  const now = new Date();
  const today = localDay(now);
  const { caseId, date, data } = upload;
  const id = randomUUID();
  const key = `medication-videos/${id}.mp4`;
  const courseId = await db.transaction(async (db) => {
    const courseId = await eligibleCourse(db, user, upload, today);
    if (await db.prepare("SELECT 1 FROM medication_videos WHERE course_id = ? AND date = ?").get(courseId, date)) {
      throw new MedicationVideoError("Video sudah diunggah atau sedang diproses untuk tanggal ini.", 409);
    }
    const total = await db.prepare(`
      SELECT COALESCE((SELECT SUM(byte_size) FROM medication_videos), 0)
        + COALESCE((SELECT SUM(byte_size) FROM pending_video_deletions), 0) AS bytes
    `).get();
    if (Number(total?.bytes) + data.byteLength > maxStoredBytes) {
      throw new MedicationVideoError("Penyimpanan video penuh. Hubungi Puskesmas.", 507);
    }
    await db.prepare(`
      INSERT INTO medication_videos (id, case_id, course_id, date, object_key, content_type, byte_size, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id, caseId, courseId, date, key, mp4, data.byteLength, now.toISOString());
    return courseId;
  });

  try {
    await saveObject(storage, key, data);
    return await db.transaction(async (db) => {
      if (await eligibleCourse(db, user, upload, today) !== courseId) {
        throw new MedicationVideoError("Perawatan sudah berubah. Muat ulang kalender obat.", 409);
      }
      const uploadedAt = new Date().toISOString();
      const row = await db.prepare(`
        UPDATE medication_videos SET uploaded_at = ? WHERE id = ? AND uploaded_at IS NULL RETURNING id
      `).get(uploadedAt, id);
      if (!row) throw new MedicationVideoError("Perawatan sudah berubah. Muat ulang kalender obat.", 409);
      return { id, date, uploadedAt };
    });
  } catch (error) {
    try {
      await db.transaction(async (db) => {
        await db.prepare(`
          INSERT OR IGNORE INTO pending_video_deletions (object_key, queued_at, byte_size, not_before)
          SELECT object_key, ?, byte_size, ? FROM medication_videos WHERE id = ? AND uploaded_at IS NULL
        `).run(new Date().toISOString(), new Date(now.getTime() + reservationAge).toISOString(), id);
        await db.prepare("DELETE FROM medication_videos WHERE id = ? AND uploaded_at IS NULL").run(id);
      });
    } catch (cleanupError) {
      console.error("Medication video reservation will be retried", cleanupError instanceof Error ? cleanupError.name : "Unknown error");
    }
    throw error;
  }
}

function parseRange(value: string, size: number): ByteRange | undefined {
  const match = /^bytes=(\d*)-(\d*)$/i.exec(value.trim());
  if (!match || (!match[1] && !match[2])) return undefined;

  const first = Number(match[1]);
  const last = Number(match[2]);
  if (!Number.isSafeInteger(first) || !Number.isSafeInteger(last)) return undefined;
  if (!match[1]) return last > 0 ? { start: Math.max(0, size - last), end: size - 1 } : undefined;
  if (first >= size || (match[2] && first > last)) return undefined;
  return { start: first, end: match[2] ? Math.min(last, size - 1) : size - 1 };
}

function contentRange(range: ByteRange, size: number) {
  return `bytes ${range.start}-${range.end}/${size}`;
}

async function readObject(storage: Storage, key: string, size: number, range: ByteRange | undefined, signal: AbortSignal) {
  const filename = storageFilename(key);
  if ("localDirectory" in storage) {
    try {
      const file = await open(path.join(/* turbopackIgnore: true */ storage.localDirectory, filename), "r");
      try {
        if ((await file.stat()).size !== size) throw new Error("Medication video object size mismatch");
        const length = range ? range.end - range.start + 1 : size;
        const data = new ArrayBuffer(length);
        const { bytesRead } = await file.read(Buffer.from(data), 0, length, range?.start ?? 0);
        if (bytesRead !== length) throw new Error("Medication video object read was incomplete");
        return data;
      } finally {
        await file.close();
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw error;
    }
  }

  const abortSignal = AbortSignal.any([signal, AbortSignal.timeout(20_000)]);
  const blob = await get(key, { access: "private", abortSignal, headers: range ? { Range: `bytes=${range.start}-${range.end}` } : undefined });
  if (!blob?.stream) return null;
  const upstreamRange = blob.headers.get("content-range");
  if (range && upstreamRange === contentRange(range, size) && blob.blob.size === range.end - range.start + 1) return blob.stream;
  if (upstreamRange || blob.blob.size !== size) {
    await blob.stream.cancel();
    throw new Error("Medication video object range or size mismatch");
  }
  if (!range) return blob.stream;

  // A provider can ignore Range and send the full object. Each object is bounded by maxVideoBytes.
  const data = await new Response(blob.stream).arrayBuffer();
  if (data.byteLength !== size) throw new Error("Medication video object read was incomplete");
  return data.slice(range.start, range.end + 1);
}

export async function playbackMedicationVideo(db: Database, user: User, id: string, request: Request) {
  const missing = () => new MedicationVideoError("Video tidak ditemukan.", 404);
  if (!videoId.test(id)) throw missing();
  const row = await db.prepare(`
    SELECT v.object_key AS objectKey, v.byte_size AS byteSize, v.content_type AS contentType
    FROM medication_videos v JOIN care_cases c ON c.id = v.case_id
    WHERE v.id = ? AND v.uploaded_at IS NOT NULL AND c.archived_at IS NULL AND (? = 'staff' OR c.user_id = ?)
  `).get(id, user.role, user.id);
  if (!row) throw missing();
  const storage = requireStorage();
  const size = Number(row.byteSize);
  if (!Number.isInteger(size) || size < 1 || size > maxVideoBytes || row.contentType !== mp4) throw missing();

  const headers = { ...privateHeaders, "Accept-Ranges": "bytes" };
  const rangeHeader = request.headers.get("range");
  const range = rangeHeader === null || request.headers.has("if-range") ? undefined : parseRange(rangeHeader, size);
  if (rangeHeader !== null && !request.headers.has("if-range") && !range) {
    return new Response(null, { status: 416, headers: { ...headers, "Content-Range": `bytes */${size}` } });
  }
  const body = await readObject(storage, String(row.objectKey), size, range, request.signal);
  if (!body) throw missing();
  return new Response(body, {
    status: range ? 206 : 200,
    headers: {
      ...headers,
      "Content-Type": mp4,
      "Content-Length": String(range ? range.end - range.start + 1 : size),
      ...(range ? { "Content-Range": contentRange(range, size) } : {}),
    },
  });
}
