import { ArrowRight, ArrowUpRight, BookOpen, ChevronDown, ClipboardCheck, HeartHandshake, ShieldPlus, Wind } from "lucide-react";
import Link from "next/link";

const topics = [
  { title: "Apa itu TB?", icon: BookOpen, answer: "Tuberkulosis (TB) adalah penyakit menular yang disebabkan oleh bakteri. TB paling sering menyerang paru-paru dan bisa diobati." },
  { title: "Apa saja gejala yang perlu diperhatikan?", icon: ClipboardCheck, answer: "Batuk yang berlangsung lama, demam, keringat malam, dan penurunan berat badan tanpa sebab dapat menjadi tanda TB. Jika Anda mengalami gejala atau sering berinteraksi dengan pasien TB, hubungi Puskesmas untuk penilaian." },
  { title: "Bagaimana TB menular?", icon: Wind, answer: "TB paru dapat menular melalui udara saat orang dengan TB menular batuk atau bersin. Sirkulasi udara yang baik dan kebiasaan menutup mulut saat batuk membantu mengurangi penyebaran." },
  { title: "Apa yang perlu dilakukan oleh kontak erat?", icon: ShieldPlus, answer: "Beri tahu petugas Puskesmas jika Anda tinggal serumah atau sering berinteraksi dengan pasien TB. Petugas dapat menilai apakah Anda perlu pemeriksaan atau pengobatan pencegahan." },
  { title: "Bagaimana menjalani pengobatan?", icon: HeartHandshake, answer: "Ikuti jadwal dan aturan obat dari petugas. Jika Anda melewatkan dosis atau mengalami efek samping, hubungi petugas sebelum mengubah cara minum obat." },
];

export function Education({ embedded = false }: { embedded?: boolean }) {
  return (
    <section className="education" aria-labelledby="education-title">
      <div className="education-intro">
        <span className="service-icon blue"><BookOpen size={25} aria-hidden="true" /></span>
        <h1 id="education-title">Kenali TB</h1>
        <p>Pahami gejala, cara penularan, dan langkah untuk mendapatkan bantuan.</p>
      </div>
      <div className="education-body">
        <section className="topic-list" aria-label="Pertanyaan tentang TB">
          {topics.map(({ title, icon: Icon, answer }, index) => (
            <details className="topic" open={index === 0 ? true : undefined} key={title}>
              <summary><Icon size={21} aria-hidden="true" /> <span>{title}</span> <ChevronDown size={19} className="topic-chevron" aria-hidden="true" /></summary>
              <p>{answer}</p>
            </details>
          ))}
        </section>
        <aside className="education-sources">
          <h2>Sumber bacaan</h2>
          <a href="https://ayosehat.kemkes.go.id/topik-penyakit/kesehatan-lainnya/tuberkulosis" target="_blank" rel="noreferrer">Ayo Sehat Kemenkes <ArrowUpRight size={16} aria-hidden="true" /></a>
          <a href="https://www.who.int/news-room/fact-sheets/detail/tuberculosis" target="_blank" rel="noreferrer">World Health Organization <ArrowUpRight size={16} aria-hidden="true" /></a>
          <Link className="button button-primary" href={embedded ? "/ruang?tab=screening" : "/masuk?tujuan=screening"}>
            Mulai skrining <ArrowRight size={17} aria-hidden="true" />
          </Link>
        </aside>
      </div>
    </section>
  );
}
