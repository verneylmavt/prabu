import { type NextRequest, NextResponse } from "next/server";
import { ActionError, performAction } from "../../../lib/server/actions";
import { SESSION_COOKIE, SESSION_DURATION } from "../../../lib/server/credentials";
import { withDatabase } from "../../../lib/server/database";
import type { Connection } from "../../../lib/server/database-driver";
import { flushPendingVideoDeletions } from "../../../lib/server/medication-video";
import { sessionUser, workspace } from "../../../lib/server/workspace";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const maxRequestBytes = 64_000;

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store", Vary: "Cookie" } });
}

function errorResponse(error: unknown) {
  if (error instanceof ActionError) return json({ error: error.message }, error.status);
  console.error("TB workspace backend error", error instanceof Error ? error.name : "Unknown error");
  return json({ error: "Terjadi kesalahan. Silakan coba lagi." }, 500);
}

async function retryVideoCleanup(db: Connection) {
  try {
    if (await db.prepare("SELECT 1 FROM pending_video_deletions LIMIT 1").get()) {
      await flushPendingVideoDeletions(db);
    }
  } catch (error) {
    console.error("PRABU video cleanup will be retried", error instanceof Error ? error.name : "Unknown error");
  }
}

export async function GET(request: NextRequest) {
  try {
    const token = request.cookies.get(SESSION_COOKIE)?.value;
    return await withDatabase(async (db) => {
      const user = await sessionUser(db, token);
      if (user?.role === "staff") await retryVideoCleanup(db);
      return json({ data: await workspace(db, user) });
    });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const site = request.headers.get("sec-fetch-site");
    const origin = request.headers.get("origin");
    const host = request.headers.get("host");
    if (site === "cross-site" || (origin && URL.parse(origin)?.host !== host)) {
      throw new ActionError("Permintaan harus berasal dari aplikasi ini.", 403);
    }
    if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json") {
      throw new ActionError("Format permintaan tidak valid.", 415);
    }
    if (Number(request.headers.get("content-length")) > maxRequestBytes) {
      throw new ActionError("Data yang dikirim terlalu besar.", 413);
    }
    const input = await request.text();
    if (Buffer.byteLength(input) > maxRequestBytes) throw new ActionError("Data yang dikirim terlalu besar.", 413);
    let body: unknown;
    try {
      body = JSON.parse(input);
    } catch {
      throw new ActionError("Format data tidak valid.");
    }

    const previousToken = request.cookies.get(SESSION_COOKIE)?.value;
    const { result, data } = await withDatabase(async (db) => {
      const user = await sessionUser(db, previousToken);
      const result = await performAction(db, user, body, previousToken);
      if (user?.role === "staff" && body && typeof body === "object" && "action" in body && body.action === "delete-case") {
        await retryVideoCleanup(db);
      }
      return { result, data: await workspace(db, result.user) };
    });
    const response = json({ data });
    if (result.token !== undefined) {
      const secure = process.env.TB_SECURE_COOKIE === "1" || request.nextUrl.protocol === "https:";
      response.cookies.set(SESSION_COOKIE, result.token ?? "", {
        maxAge: result.token ? SESSION_DURATION : 0, path: "/", httpOnly: true, sameSite: "lax", secure,
      });
    }
    return response;
  } catch (error) {
    return errorResponse(error);
  }
}
