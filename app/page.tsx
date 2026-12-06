import { ArrowRight, ChevronRight, MapPin, Wind, Pill, Stethoscope } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { ServiceShortcuts } from "@/components/service-shortcuts";
import { PublicFooter, PublicHeader } from "@/components/site";

const guides = [
  { name: "Gejala TB", anchor: "gejala", icon: Stethoscope },
  { name: "Cara penularan", anchor: "penularan", icon: Wind },
  { name: "Menjalani pengobatan", anchor: "pengobatan", icon: Pill },
];

export default function Home() {
  return (
    <>
      <PublicHeader current="home" />
      <main className="home-main site-width">
        <header className="home-intro">
          <p><MapPin size={15} aria-hidden="true" /> Puskesmas Driyorejo, Gresik</p>
          <h1>Layanan TB untuk warga</h1>
        </header>
        <div className="home-columns">
          <div className="home-care">
            <ServiceShortcuts />
            <Link href="/kenali-tb" className="guide-feature">
              <Image className="feature-lungs" src="/media/lungs.webp" alt="" width={960} height={960} priority sizes="(max-width: 600px) 45vw, 270px" />
              <div className="feature-text">
                <h2>Kenali TB</h2>
                <p>Kenali gejalanya dan kapan perlu periksa.</p>
                <span className="feature-link">Baca panduan <ArrowRight size={16} aria-hidden="true" /></span>
              </div>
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
    </>
  );
}
