import { ArrowUpRight, BookOpenText, LogIn, MapPin, Phone } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import prabuMark from "@/app/icon.svg";
import { clinic } from "@/lib/clinic";
import { ThemeControl } from "./theme-control";
import { InAppGuide } from "./in-app-guide";

const partners = [
  { logo: "/branding/fk-wm.webp", name: "Fakultas Kedokteran Universitas Katolik Widya Mandala", width: 126, height: 160 },
  { logo: "/branding/wm.webp", name: "Universitas Katolik Widya Mandala", width: 141, height: 160 },
  { logo: "/branding/puskesmas-driyorejo.webp", name: "Puskesmas Driyorejo Gresik", width: 163, height: 160 },
];

export function Wordmark({ workspace = false, onNavigate }: {
  workspace?: boolean;
  onNavigate?: React.ComponentProps<typeof Link>["onNavigate"];
}) {
  return (
    <Link className="wordmark" href={workspace ? "/ruang" : "/"} onNavigate={onNavigate} aria-label="Beranda PRABU TB">
      <Image src={prabuMark} width={34} height={34} alt="" loading="eager" />
      <span>PRABU TB</span>
    </Link>
  );
}

export function HeaderGuideLink({ current = false }: { current?: boolean }) {
  return (
    <Link href="/panduan" className="header-guide" aria-current={current ? "page" : undefined} title="Panduan Pengguna" aria-label="Panduan Pengguna">
      <BookOpenText size={18} aria-hidden="true" />
      <span>Panduan Pengguna</span>
    </Link>
  );
}

export function PublicHeader({ current, inAppGuide = false }: {
  current?: "home" | "education" | "guide" | "login" | "screening";
  inAppGuide?: boolean;
}) {
  return (
    <header className="public-header">
      <div className="site-width public-header-inner">
        <Wordmark />
        <nav className="public-nav" aria-label="Navigasi utama">
          <Link href="/" aria-current={current === "home" ? "page" : undefined}>Beranda</Link>
          <Link href="/kenali-tb" aria-current={current === "education" ? "page" : undefined}>Kenali TB</Link>
          {inAppGuide ? <InAppGuide /> : <HeaderGuideLink current={current === "guide"} />}
        </nav>
        <div className="public-header-actions">
          <ThemeControl />
          {current !== "screening" && <Link href="/masuk" className="button button-header" aria-current={current === "login" ? "page" : undefined}>
            <LogIn size={17} aria-hidden="true" /> Masuk
          </Link>}
        </div>
      </div>
    </header>
  );
}

export function ClinicSummary() {
  return (
    <section className="clinic-summary" aria-labelledby="clinic-title">
      <div>
        <h2 id="clinic-title">Poli TB Puskesmas Driyorejo</h2>
        <p>{clinic.weekday}, {clinic.hours}</p>
      </div>
      <div className="clinic-actions">
        <a href={clinic.phones[0].href}><Phone size={16} aria-hidden="true" /> Telepon</a>
        <a href={clinic.map} target="_blank" rel="noreferrer"><MapPin size={16} aria-hidden="true" /> Lokasi</a>
      </div>
    </section>
  );
}

export function PublicFooter() {
  return (
    <footer className="public-footer">
      <div className="site-width footer-inner">
        <div>
          <Wordmark />
          <p>Platform Respons, Aksi, dan Bina Upaya Tuberkulosis</p>
        </div>
        <nav aria-label="Tautan informasi">
          <Link href="/kenali-tb">Kenali TB</Link>
          <Link href="/kenali-tb#tanya-jawab">Tanya jawab</Link>
          <Link href="/panduan">Panduan Pengguna</Link>
        </nav>
        <section className="footer-clinic" aria-labelledby="footer-clinic-title">
          <h2 id="footer-clinic-title">Poli TB Puskesmas Driyorejo</h2>
          <div className="footer-clinic-details">
            <div>
              <h3>Jadwal Poli TB</h3>
              <dl className="footer-hours">
                <div><dt>{clinic.weekday}</dt><dd>{clinic.hours}</dd></div>
                {clinic.villageDays.map((day) => (
                  <div key={day}><dt>{day}</dt><dd>{clinic.villageHours}</dd></div>
                ))}
              </dl>
              <a href={clinic.source} target="_blank" rel="noreferrer">Jadwal resmi Puskesmas <ArrowUpRight size={15} aria-hidden="true" /></a>
            </div>
            <div>
              <h3>Alamat</h3>
              <address>{clinic.address}</address>
              <a href={clinic.map} target="_blank" rel="noreferrer">Lokasi Puskesmas <ArrowUpRight size={15} aria-hidden="true" /></a>
            </div>
            <div>
              <h3>Kontak</h3>
              <ul className="footer-contact">
                {clinic.phones.map(({ label, href }) => <li key={href}><a href={href}>{label}</a></li>)}
                <li><a href={`mailto:${clinic.email}`}>{clinic.email}</a></li>
              </ul>
            </div>
          </div>
        </section>
        <div className="footer-partnership">
          <p>Hasil pengembangan tim PRABU TB, sebuah kolaborasi Fakultas Kedokteran Universitas Katolik Widya Mandala dengan Puskesmas Driyorejo Gresik</p>
          <ul className="footer-partners" aria-label="Mitra PRABU TB">
            {partners.map(({ logo, name, width, height }) => (
              <li key={logo}><Image src={logo} alt={name} width={width} height={height} unoptimized /></li>
            ))}
          </ul>
        </div>
        <p className="footer-creator">© 2026 PRABU TB · Aplikasi web dikembangkan oleh <a href="https://verneylmavt.com/" target="_blank" rel="noreferrer">@verneylmavt</a></p>
      </div>
    </footer>
  );
}
