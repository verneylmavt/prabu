import type { Metadata } from "next";
import { Suspense } from "react";
import { WorkspaceShell } from "@/components/workspace";

export const metadata: Metadata = {
  title: "Ruang layanan",
  robots: { index: false, follow: false },
};

export default function WorkspacePage() {
  return <Suspense fallback={<p className="shell-fallback" role="status">Memuat ruang layanan…</p>}><WorkspaceShell /></Suspense>;
}
