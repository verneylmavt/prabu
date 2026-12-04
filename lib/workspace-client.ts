import type { Workspace } from "@/lib/server/contracts";

type ApiResult = { data?: Workspace; error?: string };

export async function loadWorkspace(action?: string, fields?: Record<string, unknown>): Promise<Workspace> {
  const response = await fetch("/api/workspace", action ? {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...fields, action }),
  } : { cache: "no-store" });
  const result: ApiResult = await response.json().catch(() => ({}));
  if (!response.ok || !result.data) {
    throw new Error(result.error || "Layanan belum dapat diakses. Silakan coba lagi.");
  }
  return result.data;
}

export function residentDestination(value: string | null): string {
  if (value === "screening" || value === "treatment" || value === "contacts" || value === "education") {
    return `/ruang?tab=${value}`;
  }
  return "/ruang";
}
