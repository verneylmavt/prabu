import type { Metadata } from "next";
import { Suspense } from "react";
import { Access } from "@/components/access";
import { PublicHeader } from "@/components/site";

export const metadata: Metadata = { title: "Masuk" };

export default function SignInPage() {
  return (
    <>
      <PublicHeader current="login" />
      <main className="site-width access-main">
        <Suspense fallback={<p role="status">Memuat halaman masuk…</p>}><Access /></Suspense>
      </main>
    </>
  );
}
