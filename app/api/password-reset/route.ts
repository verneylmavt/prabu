import type { NextRequest } from "next/server";
import { passwordReset } from "../../../lib/server/recovery";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export function POST(request: NextRequest) {
  return passwordReset(request);
}
