import { ArrowUpRight, LogIn } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import prabuMark from "@/app/icon.svg";

const partners = [
  { logo: "/branding/fk-wm.webp", name: "Fakultas Kedokteran Universitas Katolik Widya Mandala", width: 126, height: 160 },
  { logo: "/branding/wm.webp", name: "Universitas Katolik Widya Mandala", width: 141, height: 160 },
  { logo: "/branding/puskesmas-driyorejo.webp", name: "Puskesmas Driyorejo Gresik", width: 163, height: 160 },
];

export function Wordmark({ workspace = false }: { workspace?: boolean }) {
  return (
    <Link className="wordmark" href={workspace ? "/ruang" : "/"} aria-label="Beranda PRABU TB">
      <Image src={prabuMark} width={34} height={34} alt="" loading="eager" />
      <span>PRABU TB</span>
    </Link>
  );
}

export function PublicHeader({ current }: { current?: "home" | "education" | "login" | "screening" }) {
  return (
    <header className="public-header">
      <div className="site-width public-header-inner">
        <Wordmark />
        <nav className="public-nav" aria-label="Navigasi utama">
          <Link href="/" aria-current={current === "home" ? "page" : undefined}>Beranda</Link>
          <Link href="/kenali-tb" aria-current={current === "education" ? "page" : undefined}>Kenali TB</Link>
        </nav>
        {current !== "screening" && <Link href="/masuk" className="button button-header" aria-current={current === "login" ? "page" : undefined}>
          <LogIn size={17} aria-hidden="true" /> Masuk
        </Link>}
      </div>
    </header>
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
          <a href="https://www.google.com/maps/search/?api=1&query=Puskesmas+Driyorejo+Gresik" target="_blank" rel="noreferrer">
            Lokasi Puskesmas <ArrowUpRight size={15} aria-hidden="true" />
          </a>
        </nav>
        <div className="footer-partnership">
          <p>Hasil pengembangan tim PRABU TB, sebuah kolaborasi Fakultas Kedokteran Universitas Katolik Widya Mandala dengan Puskesmas Driyorejo Gresik</p>
          <ul className="footer-partners" aria-label="Mitra PRABU TB">
            {partners.map(({ logo, name, width, height }) => (
              <li key={logo}><Image src={logo} alt={name} width={width} height={height} unoptimized /></li>
            ))}
          </ul>
        </div>
      </div>
    </footer>
  );
}
