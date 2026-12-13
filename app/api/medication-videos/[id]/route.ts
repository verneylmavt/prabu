import type { NextRequest } from "next/server";
import { SESSION_COOKIE } from "../../../../lib/server/credentials";
import { withDatabase } from "../../../../lib/server/database";
import { MedicationVideoError, playbackMedicationVideo, videoErrorResponse } from "../../../../lib/server/medication-video";
import { sessionUser } from "../../../../lib/server/workspace";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const token = request.cookies.get(SESSION_COOKIE)?.value;
    return await withDatabase(async (db) => {
      const user = await sessionUser(db, token);
      if (!user) throw new MedicationVideoError("Masuk terlebih dahulu.", 401);
      if (user.role === "kader") throw new MedicationVideoError("Video tidak tersedia untuk kader.", 403);
      return await playbackMedicationVideo(db, user, id, request);
    });
  } catch (error) {
    return videoErrorResponse(error);
  }
}
