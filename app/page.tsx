import { ArrowDown, ArrowRight, ArrowUpRight, BookOpen, ClipboardList, MapPin, Pill, UsersRound } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { PublicFooter, PublicHeader } from "@/components/site";

const services = [
  { name: "Skrining mandiri", description: "Kirim keluhan untuk ditinjau petugas.", icon: ClipboardList, href: "/masuk?tujuan=screening" },
  { name: "Pantau minum obat", description: "Kalender obat dan jadwal kontrol.", icon: Pill, href: "/masuk?tujuan=treatment" },
  { name: "Kontak erat", description: "Pendampingan dan terapi pencegahan.", icon: UsersRound, href: "/masuk?tujuan=contacts" },
];

const guides = [
  { name: "Gejala TB", anchor: "gejala" },
  { name: "Cara penularan", anchor: "penularan" },
  { name: "Menjalani pengobatan", anchor: "pengobatan" },
];

export default function Home() {
  return (
    <>
      <PublicHeader current="home" />
      <main className="home-main site-width">
        <div className="portal-layout">
          <section className="respiratory-plate" aria-labelledby="home-title">
            <Image className="lung-model" alt="Ilustrasi tiga dimensi paru-paru dan cabang saluran napas" src="/media/lungs.webp" width={960} height={960} priority sizes="(max-width: 600px) 65vw, (max-width: 960px) 46vw, 425px" />
            <div className="plate-content">
              <p className="clinic-location"><MapPin size={15} aria-hidden="true" /> Puskesmas Driyorejo, Gresik</p>
              <h1 id="home-title">Skrining dan<br /> pendampingan TB</h1>
              <p className="plate-description">Laporkan gejala, catat minum obat, dan lihat jadwal kontrol Anda.</p>
              <div className="plate-actions">
                <Link href="/masuk?tujuan=screening" className="button button-primary">Mulai skrining <ArrowRight size={17} aria-hidden="true" /></Link>
                <a href="#layanan" className="service-jump">Lihat layanan <ArrowDown size={15} aria-hidden="true" /></a>
              </div>
            </div>
          </section>
          <section id="layanan" className="services-panel" aria-labelledby="services-title">
            <h2 id="services-title">Layanan untuk warga</h2>
            <div className="service-list">
              {services.map(({name, description, icon: Icon, href}) => (
                <Link href={href} className="service-entry" key={href}>
                  <span className="entry-icon"><Icon size={22} strokeWidth={1.55} aria-hidden="true" /></span>
                  <span><strong>{name}</strong><small>{description}</small></span>
                  <ArrowUpRight size={16} aria-hidden="true" />
                </Link>
              ))}
            </div>
          </section>
        </div>
        <section className="guide-index" aria-labelledby="guide-title">
          <div className="guide-heading">
            <BookOpen size={22} strokeWidth={1.55} aria-hidden="true" />
            <h2 id="guide-title">Kenali TB</h2>
            <Link href="/kenali-tb">Baca panduan <ArrowRight size={16} aria-hidden="true" /></Link>
          </div>
          <div className="guide-links">
            {guides.map(({name, anchor}) => (
              <Link href={"/kenali-tb#" + anchor} key={anchor}>{name}<ArrowUpRight size={17} aria-hidden="true" /></Link>
            ))}
          </div>
        </section>
      </main>
      <PublicFooter />
    </>
  );
}
