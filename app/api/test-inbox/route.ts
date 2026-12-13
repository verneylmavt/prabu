import type { NextRequest } from "next/server";
import { testInbox } from "../../../lib/server/recovery";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export function POST(request: NextRequest) {
  return testInbox(request);
}
