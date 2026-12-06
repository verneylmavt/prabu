import { BookOpenText, ClipboardPlus, Pill, UsersRound } from "lucide-react";
import Link from "next/link";

const services = [
  { label: "Skrining", tab: "screening", icon: ClipboardPlus },
  { label: "Obat", tab: "treatment", icon: Pill },
  { label: "Kontak erat", tab: "contacts", icon: UsersRound },
  { label: "Edukasi", tab: "education", icon: BookOpenText },
] as const;

export function ServiceShortcuts({ workspace = false }: { workspace?: boolean }) {
  return (
    <nav className="service-shortcuts" aria-label="Layanan warga">
      {services.map(({ label, tab, icon: Icon }) => {
        const href = workspace ? `/ruang?tab=${tab}` : tab === "education" ? "/kenali-tb" : `/masuk?tujuan=${tab}`;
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
