import type { NextRequest } from "next/server";
import { SESSION_COOKIE } from "../../../lib/server/credentials";
import { withDatabase } from "../../../lib/server/database";
import { MedicationVideoError, parseMedicationVideo, saveMedicationVideo, videoErrorResponse, videoJson } from "../../../lib/server/medication-video";
import { sessionUser } from "../../../lib/server/workspace";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  try {
    const origin = request.headers.get("origin");
    if (request.headers.get("sec-fetch-site") === "cross-site" || (origin && URL.parse(origin)?.host !== request.headers.get("host"))) {
      throw new MedicationVideoError("Permintaan harus berasal dari aplikasi ini.", 403);
    }
    const token = request.cookies.get(SESSION_COOKIE)?.value;
    const user = await withDatabase((db) => sessionUser(db, token));
    if (!user) throw new MedicationVideoError("Masuk terlebih dahulu.", 401);
    if (user.role !== "resident") throw new MedicationVideoError("Unggahan video hanya tersedia untuk warga.", 403);

    const upload = await parseMedicationVideo(request);
    const video = await withDatabase((db) => saveMedicationVideo(db, user, upload));
    return videoJson({ video }, 201);
  } catch (error) {
    return videoErrorResponse(error);
  }
}
