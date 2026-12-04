import { ArrowDown, ArrowRight, ArrowUpRight, BookOpen, ClipboardCheck, MapPin, Pill, UsersRound } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { PublicFooter, PublicHeader } from "@/components/site";

const services = [
  { name: "Skrining mandiri", description: "Jawab pertanyaan tentang gejala untuk ditinjau petugas.", icon: ClipboardCheck, href: "/masuk?tujuan=screening", tone: "blue" },
  { name: "Pantau minum obat", description: "Catat obat harian dan lihat jadwal kontrol Anda.", icon: Pill, href: "/masuk?tujuan=treatment", tone: "green" },
  { name: "Kontak erat", description: "Akses pemantauan pengobatan pencegahan TB.", icon: UsersRound, href: "/masuk?tujuan=contacts", tone: "violet" },
];

export default function Home() {
  return (
    <>
      <PublicHeader current="home" />
      <main className="site-width home-main">
        <section className="hero" aria-labelledby="home-title">
          <div className="hero-copy">
            <h1 id="home-title">Skrining dan<br className="desktop-break" /> pendampingan TB</h1>
            <p>Laporkan gejala, catat minum obat, dan lihat jadwal kontrol Anda.</p>
            <div className="hero-actions">
              <Link className="button button-primary" href="/masuk?tujuan=screening">
                Mulai skrining <ArrowRight size={19} aria-hidden="true" />
              </Link>
              <a className="text-action" href="#layanan">Lihat layanan <ArrowDown size={17} aria-hidden="true" /></a>
            </div>
            <span className="clinic-label"><MapPin size={16} aria-hidden="true" /> Puskesmas Driyorejo, Gresik</span>
          </div>
          <div className="hero-media">
            <Image src="/media/pendampingan-tb.webp" alt="Ilustrasi foto petugas kesehatan berbicara dengan seorang warga" priority fill sizes="(max-width: 640px) 100vw, (max-width: 1240px) 49vw, 610px" />
            <div className="hero-note">
              <span className="service-icon blue"><ClipboardCheck size={21} aria-hidden="true" /></span>
              <span><strong>Skrining mandiri</strong><small>Ditinjau oleh petugas</small></span>
            </div>
          </div>
        </section>
        <section id="layanan" className="services" aria-labelledby="services-title">
          <h2 id="services-title">Layanan untuk warga</h2>
          <div className="service-grid">
            {services.map(({ name, description, icon: Icon, href, tone }) => (
              <Link className="service-card" href={href} key={href}>
                <span className={`service-icon ${tone}`}><Icon size={23} aria-hidden="true" /></span>
                <div><h3>{name}</h3><p>{description}</p></div>
                <ArrowUpRight className="service-arrow" size={19} aria-hidden="true" />
              </Link>
            ))}
          </div>
        </section>
        <section className="learning-banner" aria-labelledby="learning-title">
          <div className="learning-icon"><BookOpen size={25} aria-hidden="true" /></div>
          <div>
            <h2 id="learning-title">Kenali TB</h2>
            <p>Pelajari gejala, penularan, dan kapan perlu periksa.</p>
          </div>
          <Link className="button button-secondary" href="/kenali-tb">
            Baca panduan <ArrowRight size={17} aria-hidden="true" />
          </Link>
        </section>
      </main>
      <PublicFooter />
    </>
  );
}
