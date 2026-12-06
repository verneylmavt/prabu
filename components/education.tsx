"use client";

import { ArrowRight, ArrowUpRight, ChevronDown } from "lucide-react";
import Link from "next/link";
import Image from "next/image";
import { useEffect } from "react";
import "./access-education.css";

const topics = [
  { id: "tentang", title: "Apa itu TB?", answer: "Tuberkulosis (TB) adalah penyakit menular yang disebabkan oleh bakteri. TB paling sering menyerang paru-paru dan bisa diobati." },
  { id: "gejala", title: "Apa saja gejala yang perlu diperhatikan?", answer: "Batuk yang berlangsung lama, demam, keringat malam, dan penurunan berat badan tanpa sebab dapat menjadi tanda TB. Jika Anda mengalami gejala atau sering berinteraksi dengan pasien TB, hubungi Puskesmas untuk penilaian." },
  { id: "penularan", title: "Bagaimana TB menular?", answer: "TB paru dapat menular melalui udara saat orang dengan TB menular batuk atau bersin. Sirkulasi udara yang baik dan kebiasaan menutup mulut saat batuk membantu mengurangi penyebaran." },
  { id: "kontak-erat", title: "Apa yang perlu dilakukan oleh kontak erat?", answer: "Beri tahu petugas Puskesmas jika Anda tinggal serumah atau sering berinteraksi dengan pasien TB. Petugas dapat menilai apakah Anda perlu pemeriksaan atau pengobatan pencegahan." },
  { id: "pengobatan", title: "Bagaimana menjalani pengobatan?", answer: "Ikuti jadwal dan aturan obat dari petugas. Jika Anda melewatkan dosis atau mengalami efek samping, hubungi petugas sebelum mengubah cara minum obat." },
];

export function Education({ embedded = false }: { embedded?: boolean }) {
  useEffect(() => {
    function openLinkedTopic() {
      const target = document.getElementById(window.location.hash.slice(1));
      if (target instanceof HTMLDetailsElement && target.classList.contains("guide-question")) {
        target.open = true;
        target.scrollIntoView({ block: "start" });
      }
    }
    openLinkedTopic();
    window.addEventListener("hashchange", openLinkedTopic);
    window.addEventListener("popstate", openLinkedTopic);
    return () => {
      window.removeEventListener("hashchange", openLinkedTopic);
      window.removeEventListener("popstate", openLinkedTopic);
    };
  }, []);

  return (
    <section className="tb-guide" aria-labelledby="education-title">
      <header className="guide-intro">
        <div className="guide-intro-copy">
          <h1 id="education-title">Kenali TB</h1>
          <p>Pahami gejala, cara penularan, dan langkah untuk mendapatkan bantuan.</p>
          <Link className="button button-primary guide-start" href={embedded ? "/ruang?tab=screening" : "/masuk?tujuan=screening"}>
            Mulai skrining <ArrowRight size={17} aria-hidden="true" />
          </Link>
        </div>
        <Image className="guide-anatomy" src="/media/lungs.webp" width={960} height={960} sizes="(max-width: 600px) 30vw, 175px" alt="Ilustrasi paru-paru" />
      </header>
      <div className="guide-content">
        <section className="guide-questions" aria-label="Pertanyaan tentang TB">
          {topics.map(({ id, title, answer }, index) => (
            <details id={id} className="guide-question" open={index === 0 ? true : undefined} key={title}>
              <summary><span>{title}</span><ChevronDown size={19} className="guide-toggle" aria-hidden="true" /></summary>
              <p>{answer}</p>
            </details>
          ))}
        </section>
        <aside className="guide-sources">
          <h2>Sumber bacaan</h2>
          <div>
            <a href="https://ayosehat.kemkes.go.id/topik-penyakit/kesehatan-lainnya/tuberkulosis" target="_blank" rel="noreferrer">Ayo Sehat Kemenkes <ArrowUpRight size={15} aria-hidden="true" /></a>
            <a href="https://www.who.int/news-room/fact-sheets/detail/tuberculosis" target="_blank" rel="noreferrer">World Health Organization <ArrowUpRight size={15} aria-hidden="true" /></a>
          </div>
        </aside>
      </div>
    </section>
  );
}
