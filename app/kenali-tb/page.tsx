import type { Metadata } from "next";
import { Education } from "@/components/education";
import { PublicFooter, PublicHeader } from "@/components/site";

export const metadata: Metadata = { title: "Kenali TB" };

export default function EducationPage() {
  return (
    <div className="public-page">
      <PublicHeader current="education" />
      <main className="site-width education-main"><Education /></main>
      <PublicFooter />
    </div>
  );
}
