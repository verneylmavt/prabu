import type { Metadata } from "next";
import { PublicFooter, PublicHeader } from "@/components/site";
import { GuideContent } from "./guide-content";
import styles from "./guide.module.css";

export const metadata: Metadata = { title: "Panduan Pengguna" };
export const dynamic = "force-dynamic";

export default function GuidePage() {
  return (
    <div className="public-page">
      <PublicHeader current="guide" />
      <main className={`site-width ${styles.guide}`}>
        <GuideContent />
      </main>
      <PublicFooter />
    </div>
  );
}
