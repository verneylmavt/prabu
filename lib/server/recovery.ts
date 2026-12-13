import { createHmac, timingSafeEqual } from "node:crypto";
import { isIP } from "node:net";
import { NextResponse, type NextRequest } from "next/server.js";
import { ActionError } from "./action-validation";
import { passwordHash, SESSION_COOKIE, sessionHash, sessionToken } from "./credentials";
import { withDatabase } from "./database";
import type { Connection, Database } from "./database-driver";

const windowMs = 15 * 60 * 1000;
const maxBodyBytes = 4096;
const limits = { request: 30, reset: 15, inbox: 15 };
const invalidInbox = "Email atau kode penguji salah.";
const invalidLink = "Tautan atur ulang kata sandi tidak berlaku atau sudah kedaluwarsa.";

function emailAddress(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const email = value.trim().toLowerCase();
  if (email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return email;
}

function isSecret(value: unknown): value is string {
  return typeof value === "string" && value.length === 43 && Buffer.from(value, "base64url").toString("base64url") === value;
}

function configuredInboxes(): Map<string, string> | undefined {
  if (process.env.TB_PREVIEW_MODE !== "1" || process.env.VERCEL_ENV === "production") return undefined;
  if (process.env.VERCEL === "1" && process.env.VERCEL_ENV !== "preview") return undefined;

  let config: unknown;
  try {
    config = JSON.parse(process.env.TB_TEST_INBOXES ?? "{}");
  } catch {
    return undefined;
  }
  if (!config || typeof config !== "object" || Array.isArray(config)) return undefined;

  const inboxes = new Map<string, string>();
  const codes = new Set<string>();
  for (const [key, code] of Object.entries(config)) {
    const email = emailAddress(key);
    if (!email || !isSecret(code) || inboxes.has(email) || codes.has(code)) return undefined;
    inboxes.set(email, code);
    codes.add(code);
  }
  return inboxes.size ? inboxes : undefined;
}

export function recoveryEnabled(): boolean {
  return Boolean(configuredInboxes());
}

function resetToken(code: string, email: string, nonce: string): string {
  // The nonce lets the assigned inbox reconstruct the link without storing its bearer token.
  return createHmac("sha256", Buffer.from(code, "base64url"))
    .update(`tb-preview-recovery\0${email}\0${nonce}`)
    .digest("base64url");
}

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: {
    "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer", Vary: "Cookie",
  } });
}

async function requestBody(request: NextRequest): Promise<Record<string, unknown>> {
  const origin = request.headers.get("origin");
  const originHost = origin && URL.parse(origin)?.host;
  if (request.headers.get("sec-fetch-site") === "cross-site" || (origin && originHost !== request.headers.get("host"))) {
    throw new ActionError("Permintaan harus berasal dari aplikasi ini.", 403);
  }
  if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json") {
    throw new ActionError("Format permintaan tidak valid.", 415);
  }
  const tooLarge = () => new ActionError("Data yang dikirim terlalu besar.", 413);
  if (Number(request.headers.get("content-length")) > maxBodyBytes) throw tooLarge();
  const input = await request.text();
  if (Buffer.byteLength(input) > maxBodyBytes) throw tooLarge();

  let body: unknown;
  try {
    body = JSON.parse(input);
  } catch {
    throw new ActionError("Format data tidak valid.");
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new ActionError("Format data tidak valid.");
  }
  return body as Record<string, unknown>;
}

async function recoveryRequest(request: NextRequest, operation: (
  body: Record<string, unknown>, inboxes: ReadonlyMap<string, string>,
) => Promise<NextResponse>): Promise<NextResponse> {
  const inboxes = configuredInboxes();
  if (!inboxes) return json({ error: "Halaman tidak tersedia." }, 404);

  try {
    return await operation(await requestBody(request), inboxes);
  } catch (error) {
    if (error instanceof ActionError) return json({ error: error.message }, error.status);
    console.error("TB recovery backend error");
    return json({ error: "Terjadi kesalahan. Silakan coba lagi." }, 500);
  }
}

async function enforceRateLimit(db: Database, request: NextRequest, operation: keyof typeof limits) {
  const forwarded = process.env.VERCEL === "1" ? request.headers.get("x-vercel-forwarded-for")?.trim() : undefined;
  const source = forwarded && isIP(forwarded) ? forwarded : "local";
  const now = Date.now();
  await db.prepare("DELETE FROM recovery_rate_limits WHERE expires_at <= ?").run(now);
  const available = await db.prepare(`
    INSERT INTO recovery_rate_limits (key, attempts, expires_at) VALUES (?, 1, ?)
    ON CONFLICT(key) DO UPDATE SET attempts = attempts + 1
    WHERE attempts < ?
    RETURNING attempts
  `).get(sessionHash(`${operation}\0${source}`), now + windowMs, limits[operation]);
  if (!available) throw new ActionError("Terlalu banyak percobaan. Coba lagi dalam 15 menit.", 429);
}

async function issueReset(db: Connection, email: string, code: string | undefined) {
  await db.transaction(async (db) => {
    const now = Date.now();
    const account = await db.prepare(`
      SELECT u.id, r.nonce, r.token_hash AS tokenHash
      FROM users u LEFT JOIN password_resets r ON r.user_id = u.id AND r.expires_at > ?
      WHERE u.email = ? AND u.role = 'resident' AND u.self_registered = 1
    `).get(now, email);
    if (!account || !code) return;
    if (account.nonce && sessionHash(resetToken(code, email, String(account.nonce))) === account.tokenHash) return;

    const nonce = sessionToken();
    await db.prepare(`
      INSERT INTO password_resets (user_id, token_hash, nonce, expires_at) VALUES (?, ?, ?, ?)
      ON CONFLICT(user_id) DO UPDATE SET token_hash = excluded.token_hash, nonce = excluded.nonce, expires_at = excluded.expires_at
    `).run(Number(account.id), sessionHash(resetToken(code, email, nonce)), nonce, now + windowMs);
  });
}

async function consumeReset(
  db: Connection, token: string, password: string, inboxes: ReadonlyMap<string, string>, callerToken?: string,
): Promise<boolean> {
  return db.transaction(async (db) => {
    const tokenHash = sessionHash(token);
    const reset = await db.prepare(`
      SELECT u.id, u.email, r.nonce
      FROM password_resets r JOIN users u ON u.id = r.user_id
      WHERE r.token_hash = ? AND r.expires_at > ? AND u.role = 'resident' AND u.self_registered = 1
    `).get(tokenHash, Date.now());
    if (!reset) throw new ActionError(invalidLink);
    const email = String(reset.email);
    const code = inboxes.get(email);
    if (!code || sessionHash(resetToken(code, email, String(reset.nonce))) !== tokenHash) {
      throw new ActionError(invalidLink);
    }

    const userId = Number(reset.id);
    const callerSession = callerToken && await db.prepare("SELECT 1 FROM sessions WHERE user_id = ? AND token_hash = ?")
      .get(userId, sessionHash(callerToken));
    await db.prepare("UPDATE users SET password_hash = ? WHERE id = ?").run(passwordHash(password), userId);
    await db.prepare("DELETE FROM password_resets WHERE user_id = ?").run(userId);
    await db.prepare("DELETE FROM sessions WHERE user_id = ?").run(userId);
    await db.prepare("DELETE FROM login_attempts WHERE email = ?").run(email);
    return Boolean(callerSession);
  });
}

export function passwordReset(request: NextRequest): Promise<NextResponse> {
  return recoveryRequest(request, (body, inboxes) => withDatabase(async (db) => {
    if (body.action === "request") {
      await enforceRateLimit(db, request, "request");
      const email = emailAddress(body.email);
      if (!email) throw new ActionError("Masukkan alamat email yang valid.");
      await issueReset(db, email, inboxes.get(email));
      return json({ ok: true }, 202);
    }

    if (body.action !== "reset") throw new ActionError("Permintaan tidak valid.");
    await enforceRateLimit(db, request, "reset");
    if (!isSecret(body.token)) throw new ActionError(invalidLink);
    if (typeof body.password !== "string" || body.password.length < 8 || body.password.length > 120) {
      throw new ActionError("Kata sandi harus berisi 8 sampai 120 karakter.");
    }
    const clearCookie = await consumeReset(db, body.token, body.password, inboxes, request.cookies.get(SESSION_COOKIE)?.value);
    const response = json({ ok: true });
    if (clearCookie) response.cookies.set(SESSION_COOKIE, "", {
      maxAge: 0, path: "/", httpOnly: true, sameSite: "lax",
      secure: process.env.TB_SECURE_COOKIE === "1" || request.nextUrl.protocol === "https:",
    });
    return response;
  }));
}

export function testInbox(request: NextRequest): Promise<NextResponse> {
  return recoveryRequest(request, (body, inboxes) => withDatabase(async (db) => {
    await enforceRateLimit(db, request, "inbox");
    const email = emailAddress(body.email);
    const code = email && inboxes.get(email);
    const candidate = isSecret(body.code) ? sessionHash(body.code) : "0".repeat(64);
    const expected = code ? sessionHash(code) : "0".repeat(64);
    const matches = timingSafeEqual(Buffer.from(candidate, "hex"), Buffer.from(expected, "hex"));
    if (!email || !code || !matches) throw new ActionError(invalidInbox, 401);

    const reset = await db.prepare(`
      SELECT r.nonce, r.token_hash AS tokenHash, r.expires_at AS expiresAt
      FROM password_resets r JOIN users u ON u.id = r.user_id
      WHERE u.email = ? AND u.role = 'resident' AND u.self_registered = 1 AND r.expires_at > ?
    `).get(email, Date.now());
    if (!reset) return json({ messages: [] });
    const token = resetToken(code, email, String(reset.nonce));
    if (sessionHash(token) !== reset.tokenHash) return json({ messages: [] });
    return json({ messages: [{ resetUrl: `/masuk?reset=1#token=${token}`, expiresAt: new Date(Number(reset.expiresAt)).toISOString() }] });
  }));
}
