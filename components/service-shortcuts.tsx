import Image from "next/image";
import Link from "next/link";

const services = [
  { destination: "screening", title: "Skrining mandiri", artwork: "clipboard" },
  { destination: "treatment", title: "Obat", artwork: "medicine" },
  { destination: "contacts", title: "Kontak erat", artwork: "contacts" },
];

export function ServiceShortcuts() {
  return (
    <nav className="home-services" aria-label="Layanan warga">
      {services.map(({ destination, title, artwork }) => (
        <Link className="home-service" key={destination} href={`/masuk?tujuan=${destination}`}>
          <Image src={`/${artwork}.svg`} width={88} height={88} alt="" loading="eager" />
          <span>{title}</span>
        </Link>
      ))}
    </nav>
  );
}
