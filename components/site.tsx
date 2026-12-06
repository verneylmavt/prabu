import { ArrowUpRight, HeartPulse, LogIn } from "lucide-react";
import Link from "next/link";

export function Wordmark({ workspace = false }: { workspace?: boolean }) {
  return (
    <Link className="wordmark" href={workspace ? "/ruang" : "/"} aria-label="Beranda Teman TB">
      <span className="brand-icon"><HeartPulse aria-hidden="true" size={22} strokeWidth={2.15} /></span>
      <span>Teman<span className="wordmark-accent">TB</span></span>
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
          <p>Skrining dan pendampingan TB untuk warga Driyorejo.</p>
        </div>
        <nav aria-label="Tautan informasi">
          <Link href="/kenali-tb">Kenali TB</Link>
          <a href="https://www.google.com/maps/search/?api=1&query=Puskesmas+Driyorejo+Gresik" target="_blank" rel="noreferrer">
            Lokasi Puskesmas <ArrowUpRight size={15} aria-hidden="true" />
          </a>
        </nav>
      </div>
    </footer>
  );
}
