import { ArrowRight, Pill, UsersRound } from "lucide-react";
import Image from "next/image";
import Link from "next/link";

export function ServiceShortcuts() {
  return (
    <nav className="home-services" aria-label="Layanan warga">
      <Link className="screening-invite" href="/masuk?tujuan=screening">
        <span className="screening-invite-label">
          <span>Skrining mandiri</span>
          <span className="screening-invite-arrow"><ArrowRight size={21} aria-hidden="true" /></span>
        </span>
        <Image src="/screening.svg" alt="" width={210} height={186} loading="eager" />
      </Link>
      <Link className="home-service home-service-treatment" href="/masuk?tujuan=treatment">
        <Pill size={23} aria-hidden="true" /> Obat
      </Link>
      <Link className="home-service home-service-contacts" href="/masuk?tujuan=contacts">
        <UsersRound size={23} aria-hidden="true" /> Kontak erat
      </Link>
    </nav>
  );
}
