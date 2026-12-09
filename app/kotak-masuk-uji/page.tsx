import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { TestInbox } from "@/components/account-recovery";
import { PublicHeader } from "@/components/site";
import { recoveryEnabled } from "@/lib/server/recovery";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Kotak masuk uji", referrer: "no-referrer", robots: { index: false, follow: false } };

export default function TestInboxPage() {
  if (!recoveryEnabled()) notFound();
  return (
    <>
      <PublicHeader />
      <main className="site-width access-main">
        <TestInbox />
      </main>
    </>
  );
}
