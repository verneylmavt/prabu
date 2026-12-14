import {
  ArrowDownRight, ArrowLeft, ChevronDown, FlaskConical, HandHeart, House, LogOut,
  MapPin, Moon, Phone, RefreshCw, SlidersHorizontal, Stethoscope, Sun, UserRound,
} from "lucide-react";
import Link from "next/link";
import Image from "next/image";
import { questions } from "@/lib/server/calendar";
import { medicationVideoEnabled } from "@/lib/server/medication-video";
import { recoveryEnabled } from "@/lib/server/recovery";
import styles from "./guide.module.css";

const introduction = "Cara mengisi skrining, mencatat pengobatan, dan menindaklanjuti hasil pemeriksaan.";

export function GuideContent({ panel = false }: { panel?: boolean }) {
  const hasVideo = medicationVideoEnabled();
  const hasRecovery = recoveryEnabled();
  const contents = [
    { id: "mulai", label: "Beranda dan akun", Icon: House },
    { id: "warga", label: "Warga", Icon: UserRound },
    { id: "kader", label: "Kader Desa", Icon: HandHeart },
    { id: "petugas", label: "Petugas PKM", Icon: Stethoscope },
    ...(hasVideo || hasRecovery ? [{ id: "preview", label: "Fitur Preview", Icon: FlaskConical }] : []),
  ];
  const anchor = (id: string) => panel ? `panduan-panel-${id}` : id;
  const heading = (id: string) => panel ? anchor(`${id}-judul`) : `panduan-${id}`;
  const linkProps = panel ? { target: "_blank", rel: "noreferrer", title: "Buka di tab baru" } : {};

  return (
    <>
      {panel
        ? <p className={styles.panelIntro}>{introduction}</p>
        : <header className={styles.intro}>
          <div>
            <h1>Panduan Pengguna PRABU TB</h1>
            <p>{introduction}</p>
          </div>
          <Image className={styles.introIcon} src="/book.svg" width={138} height={138} alt="" />
        </header>}

      <div className={panel ? styles.panelLayout : styles.layout}>
        <nav id={anchor("isi")} className={styles.contents} aria-labelledby={heading("isi")} tabIndex={-1}>
          <h2 id={heading("isi")}>Daftar isi</h2>
          <ul>
            {contents.map(({ id, label, Icon }) => (
              <li key={id}>
                <a href={`#${anchor(id)}`}>
                  <Icon size={18} aria-hidden="true" />
                  <span>{label}</span>
                  <ArrowDownRight size={16} aria-hidden="true" />
                </a>
              </li>
            ))}
          </ul>
        </nav>

        <div className={styles.chapters}>
          <section id={anchor("mulai")} className={styles.chapter} aria-labelledby={heading("mulai")} tabIndex={-1}>
            <h2 id={heading("mulai")}>Beranda dan akun</h2>
            <h3>Menemukan layanan</h3>
            <ul>
              <li>Di <Link href="/" {...linkProps}>Beranda</Link>, buka <strong>Skrining mandiri</strong> untuk mulai sebelum masuk. <strong>Obat</strong> dan <strong>Kontak erat</strong> memerlukan akun Warga dengan rekam perawatan yang tertaut.</li>
              <li>Buka <Link href="/kenali-tb" {...linkProps}>Kenali TB</Link> di bagian atas atau bawah halaman. Di Beranda, pilih <strong>Panduan warga</strong> untuk membuka daftar topik, termasuk <Link href="/kenali-tb#tanya-jawab" {...linkProps}>Tanya jawab PRABU TB</Link>.</li>
              <li>Di ringkasan <strong>Poli TB</strong>, gunakan ikon <strong className={styles.control}><Phone aria-hidden="true" />Telepon</strong> untuk menelepon atau <strong className={styles.control}><MapPin aria-hidden="true" />Lokasi</strong> untuk membuka peta. Poli buka Senin–Kamis, 07.30–12.00 WIB. Jumat dan Sabtu, petugas berkegiatan di desa. Buka <strong>Poli TB Puskesmas Driyorejo</strong> di bawah halaman untuk melihat jadwal, alamat, dan kontak.</li>
            </ul>

            <h3>Mengubah tampilan</h3>
            <p>Pilih <strong className={styles.control}><Sun aria-hidden="true" /><Moon aria-hidden="true" />Tema</strong> di bagian atas halaman, lalu pilih <strong>Terang</strong> atau <strong>Gelap</strong>. Tema awal adalah Terang. Pilihan tersimpan di peramban yang sama.</p>

            <h3>Masuk, daftar, dan keluar</h3>
            <ol>
              <li>Pilih <Link href="/masuk" {...linkProps}>Masuk</Link>, lalu pilih peran akun Anda. Masukkan email dan kata sandi. Akun <strong>Kader Desa</strong> dan <strong>Petugas PKM</strong> disiapkan sesuai peran.</li>
              <li>Untuk membuat akun <strong>Warga</strong>, pilih <strong>Daftar akun warga</strong>. Isi <strong>Data diri</strong> dengan nama lengkap, NIK 16 digit, jenis kelamin dan tanggal lahir. Berat dan tinggi badan opsional. Pilih <strong>Lanjut</strong> untuk mengisi nomor HP, desa dan alamat di <strong>Kontak dan alamat</strong>. Di langkah <strong>Akun</strong>, masukkan email dan kata sandi minimal 8 karakter, lalu pilih <strong>Daftar akun</strong>.</li>
              <li>Di demo, pilih <strong>Coba dengan akun contoh</strong> untuk masuk sebagai Warga. Untuk mencoba sebagai kader atau petugas, pilih peran itu pada layar masuk. Gunakan data fiktif, misalnya nama <strong>Warga Uji</strong>.</li>
            </ol>
            <p>Perbaiki kolom yang ditandai, lalu kirim lagi. Jika email atau NIK sudah terdaftar, gunakan akun yang ada. Jika gagal masuk, periksa email, kata sandi, dan peran.</p>
            <p>Jika membuka <strong>Obat</strong> atau <strong>Kontak erat</strong> sebelum masuk, Anda langsung melihat halaman masuk Warga. Pilih <strong>Ganti peran</strong> untuk memilih peran lain. Jika masuk dari skrining, gunakan <strong className={styles.control}><ArrowLeft aria-hidden="true" />Kembali ke skrining mandiri</strong> untuk kembali ke pertanyaan.</p>
            <p>Di ruang layanan, pilih <strong className={styles.control}><RefreshCw aria-hidden="true" />Muat ulang data</strong> untuk melihat perubahan terbaru. Jika data gagal dimuat, pilih <strong>Coba lagi</strong> atau <strong>Muat ulang</strong> saat muncul. Pilih <strong className={styles.control}><LogOut aria-hidden="true" />Keluar</strong> untuk mengakhiri sesi.</p>
          </section>

          <section id={anchor("warga")} className={styles.chapter} aria-labelledby={heading("warga")} tabIndex={-1}>
            <h2 id={heading("warga")}>Warga</h2>
            <p>Setelah masuk, navigasi tetap menyediakan <strong>Beranda</strong>, <strong>Skrining</strong>, <strong>Obat</strong>, <strong>Kontak erat</strong>, dan <strong>Kenali TB</strong>.</p>
            <h3>Mengisi skrining</h3>
            <ol>
              <li>Buka <strong>Skrining</strong>. Jika belum pernah mengirim skrining, pertanyaan pertama langsung terbuka. Jika sudah pernah, buka <strong>Isi skrining baru</strong> dari <strong>Riwayat skrining</strong>.</li>
              <li>Jawab <strong>Ya</strong> atau <strong>Tidak</strong> untuk semua {questions.length} pertanyaan. Petunjuk singkat ada di pertanyaan pertama. Jika memilih Ya, Anda boleh menambah <strong>Keterangan</strong>. Pilih <strong>Lanjut</strong> atau ikon <strong className={styles.control}><ArrowLeft aria-hidden="true" />Kembali</strong>.</li>
              <li>Jika mulai sebagai pengunjung, pilih <strong>Masuk</strong> saat mengisi atau <strong>Masuk untuk mengirim</strong> di akhir. Masuk atau pilih <strong>Daftar akun warga</strong> di tab yang sama untuk melanjutkan draf. Menutup tab atau memuat ulang seluruh halaman dapat menghapus draf. Jika data gagal dimuat, gunakan <strong>Muat ulang</strong> di formulir.</li>
              <li>Jika ingin memeriksa isian sebelum mengirim, pilih <strong>Periksa jawaban</strong>. Pilih <strong>Ubah</strong> pada pertanyaan yang ingin diperbaiki, lalu <strong>Terapkan</strong> atau <strong>Batal</strong>. Pilih <strong>Kembali ke persetujuan</strong>.</li>
              <li>Centang persetujuan agar petugas Puskesmas dan kader desa Anda dapat melihat jawaban serta data kontak sesuai peran mereka. Jika mengubah jawaban atau keterangan, centang lagi persetujuan. Pilih <strong>Kirim skrining</strong> untuk mengirim.</li>
            </ol>
            <details className={styles.questions}>
              <summary>Lihat {questions.length} pertanyaan skrining</summary>
              <ol>{questions.map(({ id, text }) => <li key={id}>{text}</li>)}</ol>
            </details>
            <h3>Melihat riwayat skrining</h3>
            <p>Pilih <strong>Lihat jawaban</strong> di <strong>Riwayat skrining</strong> untuk membaca pertanyaan, jawaban, dan keterangan saat skrining itu dikirim. Setiap kiriman tercatat terpisah.</p>
            <p>Saat mengisi skrining baru, pilih ikon <strong className={styles.control}><ArrowLeft aria-hidden="true" />Kembali ke riwayat</strong> pada pertanyaan pertama untuk kembali ke daftar. Pilih <strong>Lanjutkan skrining</strong> jika Anda sudah mengisi jawaban.</p>
            <dl className={styles.statuses}>
              <div><dt>Terduga TB</dt><dd>Kiriman diterima. Petugas PKM meninjau dan menentukan tindak lanjut.</dd></div>
              <div><dt>Menunggu hasil</dt><dd>Hasil pemeriksaan masih ditunggu.</dd></div>
              <div><dt>Negatif</dt><dd>Hasil pemeriksaan negatif.</dd></div>
              <div><dt>Positif TB-SO</dt><dd>Hasil positif TB sensitif obat.</dd></div>
              <div><dt>Positif TB-RO</dt><dd>Hasil positif TB resistan obat.</dd></div>
              <div><dt>Belum diklasifikasikan</dt><dd>Petugas masih perlu menggolongkan hasil positif lama. Jawaban lama dapat dibuka.</dd></div>
            </dl>
            <p>Sambil menunggu, periksa <strong>Status skrining</strong> atau <strong>Riwayat skrining</strong>. Ikuti arahan Puskesmas. Petugas PKM menentukan diagnosis berdasarkan pemeriksaan.</p>

            <h3>Mengaktifkan kalender obat</h3>
            <ol>
              <li>Buka <strong>Obat</strong> untuk terapi obat antituberkulosis (OAT) atau <strong>Kontak erat</strong> untuk terapi pencegahan TB (TPT). Jika rekam perawatan belum tampil, minta Puskesmas memeriksa kecocokan NIK, nomor telepon, dan desa.</li>
              <li>Di <strong>Aktifkan pemantauan</strong>, masukkan <strong>Nomor Obat</strong> dari petugas, lalu pilih <strong>Aktifkan</strong>. Jika formulir tertutup, pilih <strong>Aktifkan nomor obat lain</strong>. Jika belum punya nomor atau nomor ditolak, tanyakan nomor, jenis perawatan, dan tanggal mulai ke petugas.</li>
              <li>Di <strong>Status kontak erat</strong>, lihat <strong>Hasil pemeriksaan</strong> dan <strong>Status TPT</strong>. Hasil positif menjeda pemantauan TPT sambil menunggu tindak lanjut. Hubungi petugas Puskesmas untuk arahan.</li>
            </ol>
            <p>Kalender memakai WIB. Jadwal OAT berlangsung 180 hari dan TPT 90 hari dari dosis pertama yang tercatat. Lihat <strong>Status pemantauan</strong> serta tanggal mulai dan selesai di halaman perawatan.</p>
            <ul>
              <li><strong>Menunggu aktivasi</strong> berarti nomor obat sudah ada dan perlu diaktifkan.</li>
              <li><strong>Belum mulai</strong> atau <strong>Belum dimulai</strong> berarti dosis pertama belum tercatat.</li>
              <li><strong>On treatment</strong> berarti pengobatan berjalan.</li>
              <li><strong>Tuntas</strong> berarti Petugas PKM sudah menandai pengobatan selesai.</li>
            </ul>

            <h3>Mencatat dosis dan membuka riwayat</h3>
            <ol>
              <li>Di <strong>Beranda</strong>, pilih tanggal atau baris status di catatan tujuh hari untuk membuka kalender pengobatan yang sesuai. Membuka tanggal tidak mencatat dosis. Tanda centang berarti dosis sudah dicatat.</li>
              <li>Setelah minum obat, pilih hari ini di <strong>Kalender minum obat</strong>, lalu pilih <strong>Tandai sudah minum</strong>. Jika tersedia, gunakan <strong>Catat minum obat</strong> pada kartu <strong>Obat hari ini</strong>. Untuk memperbaiki catatan hari ini, pilih <strong>Batalkan tanda</strong> di kalender.</li>
              <li>Gunakan <strong>Bulan sebelumnya</strong> atau <strong>Bulan berikutnya</strong> untuk melihat tanggal lain. Keterangan simbol membedakan dosis terjadwal, diminum, belum tercatat, siap dicatat setelah verifikasi, dan terlewat menurut petugas. Pilih tanggal untuk membuka catatannya.</li>
              <li>Jika dosis terjadwal belum tercatat pada 00.00 WIB hari berikutnya, status dapat berubah menjadi <strong>Mengulang</strong>. Hubungi Petugas PKM. Jika petugas mengonfirmasi dosis sudah diminum, pilih tanggalnya dan simpan catatan. Jika petugas memastikan dosis terlewat, petugas menyiapkan pengobatan baru.</li>
              <li>Saat <strong>Loss to follow up</strong>, pencatatan dosis dan pengingat obat dijeda. Jadwal kontrol yang masih terjadwal tetap muncul. Hubungi petugas untuk memeriksa dosis terkait. Jika semua dosis tersebut sudah diminum, petugas dapat membuka kembali pengobatan yang sama.</li>
              <li>Gunakan <strong>Periode pengobatan</strong> untuk membuka <strong>Riwayat</strong>. Anda dapat membaca dosis, jadwal, dan pemantauan periode lama atau yang sudah <strong>Tuntas</strong>. Jika kontak erat menjadi pasien, riwayat TPT tetap tersedia. Pilih <strong>Lihat terapi OAT</strong> jika rekam pasien sudah tertaut.</li>
            </ol>

            <h3>Membaca pengingat dan jadwal kontrol</h3>
            <ul>
              <li>Pengingat rutin tertutup saat <strong>Beranda</strong> dibuka. Pilih ikon <strong className={styles.control}><ChevronDown aria-hidden="true" />Tampilkan pengingat</strong> untuk melihat rinciannya, lalu pilih <strong>Tandai dibaca</strong> setelah membacanya.</li>
              <li>Pada hari yang memenuhi syarat, pengingat obat muncul mulai 08.00 WIB hingga dosis hari itu dicatat. Jika muncul <strong>Dosis belum tercatat</strong>, periksa kalender dan hubungi Puskesmas bila perlu.</li>
              <li>Pengingat kontrol muncul tiga hari dan satu hari sebelum kunjungan (H-3 dan H-1). Pengingat untuk hari yang telah lewat sebelum jadwal dibuat atau diubah dilewati.</li>
              <li><strong>Dosis belum tercatat</strong> dan <strong>Jadwal kontrol diubah</strong> langsung terlihat. Untuk perubahan jadwal, lihat tanggal dan jam baru, lokasi, dan catatan. Pilih <strong>Lihat jadwal kontrol</strong> jika tautan itu muncul.</li>
              <li>Lihat <strong>Kontrol hari ini</strong> atau <strong>Kontrol berikutnya</strong> di Beranda. Untuk lokasi, catatan, dan status kunjungan, buka <strong>Jadwal kontrol</strong> di <strong>Obat</strong> atau <strong>Kontak erat</strong>. Jika jadwal belum tampil, pilih <strong>Muat ulang data</strong> setelah petugas menyimpannya. Hubungi Puskesmas jika jadwal belum jelas.</li>
            </ul>

            <h3>Melaporkan efek samping</h3>
            <p>Setelah dosis pertama tercatat, buka <strong>Laporkan efek samping</strong> pada pengobatan yang dipantau. Isi <strong>Gejala yang dialami</strong> dan pilih <strong>Tanggal mulai gejala</strong> dari tanggal dosis pertama sampai hari ini. Pilih <strong>Kirim laporan</strong>. Anda masih dapat melapor saat <strong>Loss to follow up</strong>.</p>
            <p>Lihat status di <strong>Efek samping</strong>. Laporan dapat berstatus <strong>Menunggu tindak lanjut</strong>, <strong>Ditinjau</strong>, atau <strong>Selesai ditindaklanjuti</strong>.</p>
          </section>

          <section id={anchor("kader")} className={styles.chapter} aria-labelledby={heading("kader")} tabIndex={-1}>
            <h2 id={heading("kader")}>Kader Desa</h2>
            <ol>
              <li>Di <strong>Dasbor kader</strong>, lihat ringkasan, <strong>Perlu ditindaklanjuti</strong>, <strong>Skrining masuk</strong>, dan <strong>Kontrol terdekat</strong> untuk desa yang ditugaskan kepada Anda.</li>
              <li>Di <strong>Skrining</strong>, <strong>Pasien</strong>, atau <strong>Kontak erat</strong>, gunakan <strong>Cari data</strong> untuk mencari nama, NIK, atau telepon. Buka ikon <strong className={styles.control}><SlidersHorizontal aria-hidden="true" />Filter</strong> untuk menyaring status dan tanggal. Skrining memakai tanggal kirim. Di daftar perawatan, pilih <strong>Dasar periode</strong> sebelum mengisi rentang tanggal.</li>
              <li>Di <strong>Skrining</strong> dan <strong>Pasien TB</strong>, saring berdasarkan <strong>Usia 0–14 tahun</strong>, <strong>Dewasa</strong> (15–60 tahun), <strong>Lansia</strong> (61 tahun ke atas), atau <strong>Belum diketahui</strong>. Usia dihitung dari ulang tahun terakhir dalam WIB, pada tanggal kirim untuk Skrining dan hari ini untuk Pasien TB.</li>
              <li>Pilih baris untuk membuka rekam. Ringkasan <strong>Biodata</strong> menampilkan desa, empat digit terakhir NIK, dan kelompok usia untuk skrining serta pasien. Buka <strong>Biodata</strong> untuk melihat informasi yang tersedia bagi peran Anda.</li>
              <li>Di layar lebar, daftar, rekam dan hasil tampil berdampingan. Jika hanya dua kolom yang muat, Kader Desa melihat daftar dan rekam, sedangkan Petugas PKM melihat rekam dan hasil. Pilih <strong>Perluas detail</strong> untuk menyembunyikan daftar. Tekan <strong>Escape</strong> atau pilih <strong>Tampilkan daftar</strong> atau <strong>Tampilkan antrean</strong> untuk kembali.</li>
              <li>Kader Desa dapat membaca rekam dan status, termasuk status laporan efek samping. Hasil HIV dan diabetes, isi laporan efek samping, serta data skrining khusus petugas hanya tersedia bagi Petugas PKM. Hubungi Petugas PKM untuk memperbarui rekam.</li>
              <li>Jika daftar kosong, longgarkan pencarian dan filter, lalu muat ulang data.</li>
            </ol>
            {hasVideo && <p>Di Preview, <strong>Video diunggah</strong> menunjukkan bahwa video sudah tersedia bagi peran yang berhak memutarnya. Kader Desa hanya melihat status unggahan.</p>}
          </section>

          <section id={anchor("petugas")} className={styles.chapter} aria-labelledby={heading("petugas")} tabIndex={-1}>
            <h2 id={heading("petugas")}>Petugas PKM</h2>

            <h3>Menemukan dan meninjau rekam</h3>
            <ol>
              <li>Di <strong>Dasbor Puskesmas</strong>, gunakan <strong>Filter desa</strong> untuk memilih <strong>Semua desa</strong> atau satu desa. Buka rekam dari antrean tindak lanjut, ringkasan, atau daftar. Pilih <strong>Biodata</strong> untuk membuka rincian identitas.</li>
              <li>Gunakan <strong>Cari data</strong> untuk mencari nama, NIK, atau telepon. Buka ikon <strong className={styles.control}><SlidersHorizontal aria-hidden="true" />Filter</strong> untuk memilih status, <strong>Dari tanggal</strong>, dan <strong>Sampai tanggal</strong>. Skrining memakai tanggal kirim. Di daftar perawatan, <strong>Dasar periode</strong> bisa memakai tanggal pendaftaran, dosis pertama, atau masa pengobatan. Periksa urutan tanggal atau kosongkan filter jika hasil pencarian belum sesuai.</li>
              <li>Di <strong>Skrining</strong>, pilih salah satu dari lima status pemeriksaan atau <strong>Belum diklasifikasikan</strong> untuk hasil positif lama. Di <strong>Pasien TB</strong>, filter <strong>Status pasien</strong> dan <strong>Status pengobatan</strong> tersedia terpisah.</li>
              <li>Filter usia memakai kelompok yang sama seperti di <a href={`#${anchor("kader")}`}>Kader Desa</a>. Skrining memakai tanggal lahir dari akun Warga. Pasien TB memakai <strong>Tanggal lahir</strong> di <strong>Profil pasien</strong>, atau tanggal lahir dari akun Warga jika profil kosong. Jika keduanya kosong, usia <strong>Belum diketahui</strong>. Setelah mengubah tanggal lahir, pilih <strong>Simpan profil pasien</strong>.</li>
              <li>Filter <strong>HIV</strong> dan <strong>Diabetes</strong> memakai jawaban pada kiriman Skrining dan nilai yang dikonfirmasi petugas pada rekam Pasien TB. Pilih <strong>Ya</strong> atau <strong>Tidak</strong> untuk nilai yang sesuai, atau <strong>Belum diketahui</strong> jika jawaban atau konfirmasi belum tersedia.</li>
            </ol>
            <ul>
              <li><strong>Status pasien</strong> mencakup Terdiagnosis klinis, TB-SO, TB-RO, dan Belum diklasifikasikan.</li>
              <li><strong>Status pengobatan</strong> mencakup Belum mulai, On treatment, Tuntas, Mengulang, Loss to follow up, dan Perlu verifikasi. Salah satu filter <strong>Mengulang</strong> atau <strong>Perlu verifikasi</strong> menemukan rekam yang memiliki kedua status tersebut.</li>
            </ul>

            <h3>Menyimpan pemeriksaan dan membuat rekam pasien</h3>
            <ol>
              <li>Buka kiriman di <strong>Skrining</strong> dan baca biodata, jawaban, dan keterangan. Di <strong>Hasil pemeriksaan</strong>, pilih <strong>Status pemeriksaan</strong> dan isi <strong>Keterangan</strong> bila perlu. <strong>Simpan hasil</strong> mencatat hasil pada skrining.</li>
              <li>Untuk skrining <strong>Terduga TB</strong> atau <strong>Menunggu hasil</strong> dengan diagnosis klinis, centang konfirmasi diagnosis klinis, lalu pilih <strong>Tambah pasien</strong>. Rekam baru berstatus <strong>Terdiagnosis klinis</strong>.</li>
              <li>Untuk hasil positif yang belum tertaut, simpan <strong>Positif TB-SO</strong> atau <strong>Positif TB-RO</strong>, lalu pilih <strong>Tambah pasien</strong>. Rekam baru berstatus <strong>TB-SO</strong> atau <strong>TB-RO</strong> sesuai hasil.</li>
              <li>Untuk pasien yang sudah tertaut, simpan hasil positif pada skrining, centang pembaruan diagnosis, lalu pilih <strong>Konfirmasi diagnosis pasien</strong>. Gunakan urutan ini untuk hasil positif yang datang setelah diagnosis klinis atau untuk koreksi hasil positif. Klasifikasi berubah setelah konfirmasi dan riwayat perawatan tersimpan pada rekam yang sama.</li>
              <li>Untuk membuat rekam langsung, pilih <strong>Tambah pasien</strong> di <strong>Pasien TB</strong>. Isi identitas, pilih klasifikasi yang sudah dikonfirmasi, lalu pilih <strong>Simpan pasien</strong>. Kosongkan tanggal lahir jika belum tersedia. Pilih <strong>Belum diketahui</strong> jika HIV atau diabetes belum dikonfirmasi.</li>
              <li>Buka <strong>Skrining terkait</strong> untuk membaca jawaban Warga. Ubah nilai terkonfirmasi di <strong>Profil pasien</strong>, lalu pilih <strong>Simpan profil pasien</strong>.</li>
              <li>Jika rekam sudah ada atau identitas berbeda, periksa NIK, telepon, desa, dan tautan akun. Perbarui rekam yang sesuai agar riwayat tetap pada pasien yang sama. Tinjau hasil positif dan rekam lama berstatus <strong>Belum diklasifikasikan</strong>. Jika diagnosis pasien lama sudah terkonfirmasi, pilih <strong>Konfirmasi diagnosis pasien</strong> di <strong>Profil pasien</strong>.</li>
            </ol>

            <h3>Mengelola kontak erat</h3>
            <ol>
              <li>Pilih <strong>Tambah kontak erat</strong> di <strong>Kontak erat</strong>. Isi identitas kontak serumah dan pilih pasien sumber jika tersedia. Pilih <strong>Simpan kontak erat</strong>. Gunakan <strong>Ubah pasien sumber</strong> jika tautan perlu diperbarui.</li>
              <li>Pilih <strong>Tautkan akun Warga</strong> jika NIK, nomor telepon, dan desa cocok. Jika data kontak yang belum tertaut keliru, buka <strong>Koreksi data untuk penautan</strong>, periksa data, lalu pilih <strong>Simpan koreksi</strong>.</li>
              <li>Pada rekam lama yang memenuhi syarat, pilih <strong>Tautkan rekam pasien</strong> untuk menghubungkan rekam pasien yang sesuai dengan akun kontak yang sudah tertaut.</li>
              <li>Pilih hasil di <strong>Status pemeriksaan</strong>, lalu pilih <strong>Simpan pemeriksaan</strong>. Setelah hasil positif tersimpan dan diagnosis terkonfirmasi, pilih <strong>Tambah pasien</strong>. Tindakan ini menutup pemantauan TPT, menyimpan riwayatnya, dan membatalkan jadwal TPT mendatang yang terkait.</li>
            </ol>

            <h3>Mengelola pengobatan dan verifikasi dosis</h3>
            <ol>
              <li>Pada rekam yang memenuhi syarat, pilih <strong>Atur Nomor Obat dan tanggal mulai</strong> atau <strong>Ubah pengaturan pengobatan</strong>. Isi <strong>Nomor Obat</strong> dengan 4–20 angka dan tentukan <strong>Tanggal mulai</strong>. Pilih <strong>Simpan pengobatan</strong>, lalu berikan nomor kepada Warga untuk aktivasi. Tanggal mulai terkunci setelah dosis pertama tercatat.</li>
              <li>Jika <strong>Perlu verifikasi</strong> muncul, buka tindak lanjut dosis. Hubungi Warga atau pendamping minum obat. Pilih <strong>Tanggal yang perlu diverifikasi</strong> dan <strong>Hasil verifikasi</strong>, yaitu <strong>Sudah diminum</strong> atau <strong>Dosis terlewat</strong>. Isi <strong>Catatan tindak lanjut</strong> dan pilih <strong>Simpan verifikasi dosis</strong>. Warga dapat mencatat dosis yang diverifikasi <strong>Sudah diminum</strong> saat pencatatan tersedia.</li>
              <li>Setelah meninjau kasus, buka <strong>Loss to follow up</strong>, centang konfirmasi, lalu pilih <strong>Tandai Loss to follow up</strong>. Pencatatan dan pengingat obat dijeda. Pengingat kontrol H-3 dan H-1 tetap berlaku untuk kunjungan terjadwal. Verifikasi dosis terkait. Jika semua sudah diminum, pilih <strong>Lanjutkan pengobatan</strong> untuk membuka periode dengan tanggal semula.</li>
              <li>Jika dosis dipastikan terlewat, buka <strong>Atur pengobatan ulang</strong>. Isi <strong>Tanggal mulai pengobatan baru</strong> dengan hari ini atau setelahnya, lalu pilih <strong>Mulai pengobatan baru</strong>. Periode lama masuk riwayat dan jadwal kontrol mendatangnya dibatalkan. Nomor dan akses kalender mengikuti perawatan aktif.</li>
              <li>Pilih <strong>Tandai Tuntas</strong> setelah hari terakhir tercapai dan semua dosis terjadwal sudah tercatat sesuai hasil verifikasi.</li>
            </ol>
            <p>Dari dosis pertama, jadwal OAT berlangsung 180 hari untuk Terdiagnosis klinis, TB-SO, dan TB-RO. Jadwal TPT berlangsung 90 hari.</p>

            <h3>Mengelola kontrol dan laporan</h3>
            <ul>
              <li>Di rekam perawatan, buka <strong>Tambah jadwal kontrol</strong>. Isi <strong>Tanggal kontrol</strong>, <strong>Jam kontrol</strong>, lokasi, dan catatan sesuai kebutuhan. Pilih <strong>Simpan jadwal</strong>.</li>
              <li>Buka <strong>Ubah jadwal atau kehadiran</strong> untuk mengubah tanggal, jam, atau <strong>Status kehadiran</strong>, lalu pilih <strong>Simpan perubahan</strong>. Jadwal baru memberi tahu Warga dan menyesuaikan pengingat H-3 dan H-1.</li>
              <li>Baca keluhan di laporan efek samping, lalu buka <strong>Tindak lanjuti laporan</strong>. Pilih <strong>Status laporan</strong> dan isi <strong>Catatan internal</strong> bila perlu. Pilih <strong>Simpan tindak lanjut</strong>. Warga dapat melihat perubahan status. Kader Desa dapat melihat status laporan dari desa yang ditugaskan.</li>
            </ul>

            <h3>Mengarsipkan skrining atau menghapus rekam perawatan</h3>
            <ul>
              <li>Pilih <strong>Arsipkan skrining</strong>, lalu <strong>Ya, arsipkan</strong> untuk menyembunyikan kiriman dari daftar aktif. Rekam pasien yang tertaut tetap tersedia.</li>
              <li>Pilih <strong>Hapus pasien</strong> atau <strong>Hapus kontak erat</strong>. Periksa dampaknya, centang konfirmasi, lalu pilih <strong>Hapus permanen</strong>. Tindakan ini menghapus rekam perawatan, jadwal, dosis, tindak lanjut, laporan efek samping, dan video terkait, serta menghentikan pengingatnya. Akun, profil, dan riwayat skrining Warga tetap tersimpan. Rekam kontak erat yang terkait tetap tersimpan dan tautannya pada rekam yang dihapus dilepas.</li>
            </ul>
          </section>

          {(hasVideo || hasRecovery) && (
            <section id={anchor("preview")} className={styles.chapter} aria-labelledby={heading("preview")} tabIndex={-1}>
              <h2 id={heading("preview")}>Fitur Preview</h2>
              <p>Masuk ke Preview dengan akses yang diberikan. Gunakan data fiktif.</p>
              {hasVideo && <>
                <h3>Video minum obat</h3>
                <ol>
                  <li>Sebagai Warga, buka periode berjalan dan pilih dosis yang sudah tercatat hari ini atau pada tanggal sebelumnya dalam jadwal. Dosis yang memenuhi syarat masih dapat menerima unggahan saat periode berstatus <strong>Tuntas</strong> atau <strong>Loss to follow up</strong>.</li>
                  <li>Di <strong>Video minum obat</strong>, pilih <strong>Pilih video</strong> dan pilih satu file MP4 maksimal 2 MB. Pilih <strong>Unggah video</strong>. Video bersifat opsional dan tersimpan pada tanggal yang dipilih.</li>
                  <li>Jika file ditolak, periksa format dan ukuran. Jika video sudah diunggah atau masih diproses, periksa tanggal dan muat ulang. Jika tombol unggah belum tampil, periksa catatan dosis dan pilih tanggal yang memenuhi syarat.</li>
                  <li>Warga dapat memutar video sendiri. Petugas PKM dapat memutar video dari rekam yang ditinjau. Kader Desa melihat status <strong>Video diunggah</strong> atau <strong>Video belum diunggah</strong> pada rekam yang dapat dibaca.</li>
                </ol>
              </>}
              {hasRecovery && <>
                <h3>Memulihkan akun uji Warga</h3>
                <ol>
                  <li>Di halaman masuk Warga, pilih <strong>Lupa kata sandi</strong>. Masukkan email akun uji yang terdaftar, pilih <strong>Kirim tautan</strong>, lalu pilih <strong>Buka kotak masuk uji (tab baru)</strong>.</li>
                  <li>Isi <strong>Email akun uji</strong> dan <strong>Kode tester</strong> untuk akun itu. Pilih <strong>Buka kotak masuk</strong>, lalu <strong>Atur ulang kata sandi</strong>. Tautan berlaku 15 menit dan dapat dipakai sekali.</li>
                  <li>Isi dan ulangi kata sandi baru (8–120 karakter). Pilih <strong>Simpan kata sandi</strong> untuk mengakhiri sesi lama. Pilih <strong>Masuk sebagai Warga</strong> dengan kata sandi baru.</li>
                  <li>Jika kotak masuk kosong, periksa kecocokan email akun dan kotak masuk. Jika tautan sudah terpakai, kedaluwarsa, atau hilang setelah memuat ulang, minta tautan baru lewat <strong>Lupa kata sandi</strong>.</li>
                </ol>
              </>}
            </section>
          )}
        </div>
      </div>
    </>
  );
}
