import { BookOpenText, ArrowRight, ChevronRight, CircleHelp, MapPin, Wind, Pill, Stethoscope } from "lucide-react";
import Link from "next/link";
import { ServiceShortcuts } from "@/components/service-shortcuts";
import { ClinicSummary, PublicFooter, PublicHeader } from "@/components/site";

const guides = [
  { name: "Gejala TB", anchor: "gejala", icon: Stethoscope },
  { name: "Cara penularan", anchor: "penularan", icon: Wind },
  { name: "Menjalani pengobatan", anchor: "pengobatan", icon: Pill },
  { name: "Tanya jawab PRABU TB", anchor: "tanya-jawab", icon: CircleHelp },
];

export default function Home() {
  return (
    <div className="public-page">
      <PublicHeader current="home" />
      <main className="home-main site-width">
        <header className="home-intro">
          <p><MapPin size={15} aria-hidden="true" /> Puskesmas Driyorejo, Gresik</p>
          <h1>Layanan TB untuk warga</h1>
        </header>
        <div className="home-columns">
          <div className="home-care">
            <ServiceShortcuts />
            <ClinicSummary />
            <Link href="/kenali-tb" className="guide-feature">
              <div className="feature-text">
                <h2>Kenali TB</h2>
                <p>Kenali gejalanya dan kapan perlu periksa.</p>
                <span className="feature-link">Baca panduan <ArrowRight size={16} aria-hidden="true" /></span>
              </div>
              <BookOpenText className="guide-book-icon" aria-hidden="true" strokeWidth={1.35} />
            </Link>
          </div>
          <section className="topic-index" aria-labelledby="topic-title">
            <h2 id="topic-title">Panduan warga</h2>
            <ul>
              {guides.map(({ name, anchor, icon: Icon }) => (
                <li key={anchor}><Link href={`/kenali-tb#${anchor}`}><span className="topic-icon"><Icon size={21} aria-hidden="true" /></span>{name}<ChevronRight size={18} aria-hidden="true" /></Link></li>
              ))}
            </ul>
          </section>
        </div>
      </main>
      <PublicFooter />
    </div>
  );
}
