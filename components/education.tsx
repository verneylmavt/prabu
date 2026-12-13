"use client";

import { ArrowRight, ArrowUpRight, BookOpenText, ChevronDown, Pill, Stethoscope, UsersRound, Wind, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useEffect } from "react";
import "./access-education.css";

const topics = [
  { id: "tentang", icon: BookOpenText, title: "Apa itu TB?", answer: "Tuberkulosis (TB) adalah penyakit menular yang disebabkan oleh bakteri. TB paling sering menyerang paru-paru dan bisa diobati." },
  { id: "gejala", icon: Stethoscope, title: "Apa saja gejala yang perlu diperhatikan?", answer: "Batuk yang berlangsung lama, demam, keringat malam, dan penurunan berat badan tanpa sebab dapat menjadi tanda TB. Jika Anda mengalami gejala atau sering berinteraksi dengan pasien TB, hubungi Puskesmas untuk penilaian." },
  { id: "penularan", icon: Wind, title: "Bagaimana TB menular?", answer: "TB paru dapat menular melalui udara saat orang dengan TB menular batuk atau bersin. Sirkulasi udara yang baik dan kebiasaan menutup mulut saat batuk membantu mengurangi penyebaran." },
  { id: "kontak-erat", icon: UsersRound, title: "Apa yang perlu dilakukan oleh kontak erat?", answer: "Beri tahu petugas Puskesmas jika Anda tinggal serumah atau sering berinteraksi dengan pasien TB. Petugas dapat menilai apakah Anda perlu pemeriksaan atau pengobatan pencegahan." },
  { id: "pengobatan", icon: Pill, title: "Bagaimana menjalani pengobatan?", answer: "Ikuti jadwal dan aturan obat dari petugas. Jika Anda melewatkan dosis atau mengalami efek samping, hubungi petugas sebelum mengubah cara minum obat." },
];

const serviceQuestions = [
  { id: "cara-daftar", title: "Bagaimana cara mendaftar?", answer: "Pilih Masuk lalu Daftar akun. Isi data diri, pilih desa tempat tinggal, lalu masukkan email dan buat kata sandi." },
  { id: "cara-skrining", title: "Bagaimana cara mengirim skrining?", answer: "Pilih Skrining dan jawab pertanyaan gejala. Setelah selesai, masuk atau daftar, lalu beri persetujuan untuk mengirim jawaban. Petugas meninjau jawaban Anda dan dapat meminta pemeriksaan untuk memastikan diagnosis." },
  { id: "nomor-obat", title: "Di mana saya mendapatkan Nomor Obat?", answer: "Petugas Puskesmas yang menangani Anda memberikan Nomor Obat. Masukkan nomor itu di menu Obat untuk membuka kalender obat dan jadwal kontrol. Jika Anda menjalani terapi pencegahan TB, buka menu Kontak erat." },
  { id: "pengingat-kontrol", title: "Di mana saya melihat pengingat jadwal kontrol?", answer: "Setelah masuk, lihat bagian Pengingat di Beranda. Jadwal yang sudah dibuat petugas juga tampil di bagian Jadwal kontrol pada menu Obat atau Kontak erat, sesuai perawatan Anda." },
];

function GuideQuestion({ id, title, answer, icon: Icon, initiallyOpen }: (typeof serviceQuestions)[number] & { icon?: LucideIcon; initiallyOpen?: boolean }) {
  return (
    <details id={id} className="guide-question" open={initiallyOpen}>
      <summary>
        {Icon && <Icon size={20} className="guide-topic-icon" aria-hidden="true" />}
        <span>{title}</span>
        <ChevronDown size={19} className="guide-toggle" aria-hidden="true" />
      </summary>
      <p>{answer}</p>
    </details>
  );
}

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
        <BookOpenText className="guide-hero-book" aria-hidden="true" strokeWidth={1.45} />
      </header>
      <div className="guide-content">
        <section className="guide-questions" aria-label="Pertanyaan tentang TB">
          {topics.map((topic, index) => (
            <GuideQuestion key={topic.id} {...topic} initiallyOpen={index === 0 || undefined} />
          ))}
        </section>
        <aside className="guide-sources">
          <h2>Sumber bacaan</h2>
          <div>
            <a href="https://ayosehat.kemkes.go.id/topik-penyakit/kesehatan-lainnya/tuberkulosis" target="_blank" rel="noreferrer">Ayo Sehat Kemenkes <ArrowUpRight size={15} aria-hidden="true" /></a>
            <a href="https://www.who.int/news-room/fact-sheets/detail/tuberculosis" target="_blank" rel="noreferrer">World Health Organization <ArrowUpRight size={15} aria-hidden="true" /></a>
          </div>
        </aside>
        <section className="education-faq" id="tanya-jawab" aria-labelledby="guide-faq-title">
          <h2 id="guide-faq-title">Tanya jawab PRABU TB</h2>
          {serviceQuestions.map((question) => <GuideQuestion key={question.id} {...question} />)}
        </section>
      </div>
    </section>
  );
}
