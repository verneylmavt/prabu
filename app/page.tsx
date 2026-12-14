import { ArrowUpRight, BookOpenText, ChevronDown, ChevronRight, CircleHelp, MapPin, Pill, Stethoscope, Wind } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { LungMascot, VillageScene } from "@/components/illustrations";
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
    <div className="public-page home-page">
      <PublicHeader current="home" />
      <main>
        <header className="home-intro">
          <VillageScene className="home-landscape" />
          <div className="home-title site-width">
            <div>
              <p><MapPin size={17} aria-hidden="true" /> Puskesmas Driyorejo, Gresik</p>
              <h1>Layanan TB <br />untuk warga</h1>
            </div>
            <div className="home-mascot" aria-hidden="true">
              <svg viewBox="0 0 230 186" fill="none">
                <path d="M134 112C116 36 26 119 55 127S47 51 126 21" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeDasharray="4 6" />
                <path d="M110 19L157 5L141 33L135 23L121 28L126 20Z" fill="#58acff" />
                <path d="M126 20L157 5L135 23L121 28Z" fill="#0e63c5" />
                <path d="M152 32Q153 40 160 41Q153 42 152 50Q151 42 144 41Q151 40 152 32M55 150Q56 159 63 160Q56 161 55 170Q54 161 47 160Q54 159 55 150M212 99Q213 106 219 107Q213 108 212 115Q211 108 205 107Q211 106 212 99" fill="#ffb545" />
              </svg>
              <LungMascot />
            </div>
          </div>
        </header>
        <div className="home-main site-width">
          <div className="home-columns">
            <ServiceShortcuts />
            <Link href="/kenali-tb" className="home-education">
              <Image src="/book.svg" width={88} height={88} alt="" loading="eager" />
              <span><strong>Kenali TB</strong>Gejala dan penularan</span>
              <ArrowUpRight size={24} aria-hidden="true" />
            </Link>
          </div>
          <div className="home-information">
            <ClinicSummary />
            <details className="topic-index">
              <summary><BookOpenText className="topic-icon" size={22} aria-hidden="true" />Panduan warga <ChevronDown size={19} aria-hidden="true" /></summary>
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
