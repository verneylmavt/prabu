import type { Role } from "@/lib/server/contracts";

export function isResidentService(destination: string | null) {
  return destination === "treatment" || destination === "contacts";
}

export function accessHref(mode: string | null, destination: string | null, draft: string | null, role?: Role) {
  const params = new URLSearchParams();
  if (mode) params.set("mode", mode);
  if (destination) params.set("tujuan", destination);
  if (draft) params.set("draft", draft);
  if (role) params.set("role", role);
  const query = params.toString();
  return query ? `/masuk?${query}` : "/masuk";
}
