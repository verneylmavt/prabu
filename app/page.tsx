import { ChevronDown, ChevronRight, CircleHelp, MapPin, Pill, Stethoscope, Wind } from "lucide-react";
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
          <ServiceShortcuts />
          <div className="home-information">
            <ClinicSummary />
            <details className="topic-index">
              <summary>Panduan warga <ChevronDown size={19} aria-hidden="true" /></summary>
              <ul>
                {guides.map(({ name, anchor, icon: Icon }) => (
                  <li key={anchor}>
                    <Link href={`/kenali-tb#${anchor}`}>
                      <Icon className="topic-icon" size={21} aria-hidden="true" />
                      {name}
                      <ChevronRight className="topic-arrow" size={18} aria-hidden="true" />
                    </Link>
                  </li>
                ))}
              </ul>
            </details>
          </div>
        </div>
      </main>
      <PublicFooter />
    </div>
  );
}
