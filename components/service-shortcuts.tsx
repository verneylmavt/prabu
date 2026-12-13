import { ArrowRight, BookOpenText, ClipboardPlus, Pill, UsersRound } from "lucide-react";
import Image from "next/image";
import Link from "next/link";

const services = [
  { label: "Skrining", tab: "screening", icon: ClipboardPlus },
  { label: "Obat", tab: "treatment", icon: Pill },
  { label: "Kontak erat", tab: "contacts", icon: UsersRound },
  { label: "Edukasi", tab: "education", icon: BookOpenText },
] as const;

export function ServiceShortcuts({ workspace = false }: { workspace?: boolean }) {
  return (
    <nav className={workspace ? "service-shortcuts" : "service-shortcuts home-services"} aria-label="Layanan warga">
      {services.map(({ label, tab, icon: Icon }) => {
        const href = workspace ? `/ruang?tab=${tab}` : tab === "education" ? "/kenali-tb" : `/masuk?tujuan=${tab}`;
        if (!workspace && tab === "screening") {
          return (
            <div className="screening-invite" key={tab}>
              <div>
                <h2>Skrining mandiri</h2>
                <p>Jawab pertanyaan tentang gejala Anda.</p>
              </div>
              <Image src="/screening.svg" alt="" width={210} height={186} loading="eager" />
              <Link className="button button-primary" href={href}>
                {label} <ArrowRight size={20} aria-hidden="true" />
              </Link>
            </div>
          );
        }
        return (
          <Link href={href} key={tab} className={`service-shortcut shortcut-${tab}`}>
            <span className="shortcut-art"><Icon aria-hidden="true" size={29} strokeWidth={1.85} /></span>
            <span>{label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
