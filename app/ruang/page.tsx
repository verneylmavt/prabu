import type { Metadata } from "next";
import { Suspense } from "react";
import { WorkspaceShell } from "@/components/workspace";
import { InAppGuideProvider } from "@/components/in-app-guide";
import { GuideContent } from "@/app/panduan/guide-content";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Ruang layanan",
  robots: { index: false, follow: false },
};

export default function WorkspacePage() {
  return (
    <Suspense fallback={<p className="shell-fallback" role="status">Memuat ruang layanan…</p>}>
      <InAppGuideProvider content={<GuideContent panel />}>
        <WorkspaceShell />
      </InAppGuideProvider>
    </Suspense>
  );
}
