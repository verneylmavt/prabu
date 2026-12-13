import { ArrowDownRight, BookOpenText, FlaskConical, HandHeart, House, Stethoscope, UserRound } from "lucide-react";
import Link from "next/link";
import { questions } from "@/lib/server/calendar";
import { medicationVideoEnabled } from "@/lib/server/medication-video";
import { recoveryEnabled } from "@/lib/server/recovery";
import styles from "./guide.module.css";

const introduction = "Pelajari cara mengisi skrining, mencatat pengobatan, dan menindaklanjuti hasil pemeriksaan sesuai peran Anda.";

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
          <div className={styles.introIcon}><BookOpenText size={27} aria-hidden="true" /></div>
          <h1>Panduan Pengguna PRABU TB</h1>
          <p>{introduction}</p>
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
              <li>Buka <Link href="/" {...linkProps}>Beranda</Link> dan pilih <strong>Skrining</strong>, <strong>Obat</strong>, <strong>Kontak erat</strong>, atau <strong>Edukasi</strong>. Anda bisa mulai menjawab skrining sebelum masuk. Pemantauan obat dan kontak erat memerlukan akun Warga dan rekam perawatan yang sesuai.</li>
              <li>Buka <Link href="/kenali-tb" {...linkProps}>Kenali TB</Link> untuk membaca informasi TB atau <Link href="/kenali-tb#tanya-jawab" {...linkProps}>Tanya jawab PRABU TB</Link> untuk mengetahui cara kerja layanan.</li>
              <li>Lihat ringkasan <strong>Poli TB</strong> di bawah pintasan pada Beranda. Pilih <strong>Telepon</strong> untuk membuka pemanggil telepon atau <strong>Lokasi</strong> untuk membuka peta. Bagian bawah halaman memuat alamat, jadwal lengkap, nomor telepon, dan email. Poli TB buka Senin–Kamis pukul 07.30–12.00 WIB. Pada Jumat dan Sabtu, petugas berkegiatan di desa.</li>
            </ul>

            <h3>Mengubah tampilan</h3>
            <p>Pilih <strong>Tema</strong> di bagian atas halaman, lalu pilih <strong>Terang</strong> atau <strong>Gelap</strong>. PRABU TB memakai Terang saat belum ada pilihan tersimpan. Pilihan tersimpan di peramban yang sama saat Anda berpindah halaman atau memuat ulang.</p>

            <h3>Masuk, daftar, dan keluar</h3>
            <ol>
              <li>Pilih <Link href="/masuk" {...linkProps}>Masuk</Link>, lalu pilih <strong>Warga</strong>, <strong>Kader Desa</strong>, atau <strong>Petugas PKM</strong>. Gunakan email dan kata sandi akun dengan peran yang sesuai.</li>
              <li>Jika belum punya akun Warga, pilih <strong>Daftar akun</strong>. Isi nama lengkap, NIK 16 digit, nomor HP, jenis kelamin, tanggal lahir, desa, alamat, email, dan kata sandi minimal 8 karakter. Berat dan tinggi badan opsional. Pilih desa tempat Anda tinggal dari daftar. Pilih <strong>Daftar akun</strong> untuk mengirim formulir.</li>
              <li>Di versi demo, pilih <strong>Coba dengan akun contoh</strong> untuk masuk sebagai Warga atau pilih peran Kader Desa atau Petugas PKM pada layar pilihan peran. Gunakan data fiktif di versi demo. Contoh nama untuk latihan adalah <strong>Warga Uji</strong>.</li>
              <li>Setelah masuk, gunakan <strong>Muat ulang data</strong> bila perubahan dari Warga atau petugas belum terlihat. Jika pemuatan gagal, pilih <strong>Coba lagi</strong> atau <strong>Muat ulang</strong> ketika muncul. Untuk mengakhiri sesi, pilih <strong>Keluar</strong> di kepala ruang layanan.</li>
            </ol>
            <p>Jika formulir menandai kolom, perbaiki kolom tersebut dan kirim lagi. Jika email atau NIK sudah terdaftar, masuk lewat akun yang ada. Jika gagal masuk, periksa email, kata sandi, dan peran yang dipilih. Akun petugas disiapkan untuk peran masing-masing.</p>
          </section>

          <section id={anchor("warga")} className={styles.chapter} aria-labelledby={heading("warga")} tabIndex={-1}>
            <h2 id={heading("warga")}>Warga</h2>
            <h3>Mengisi dan membaca skrining</h3>
            <ol>
              <li>Pilih <strong>Skrining</strong> dan jawab <strong>Ya</strong> atau <strong>Tidak</strong> untuk setiap pertanyaan. Setelah memilih Ya, Anda dapat mengisi <strong>Keterangan</strong>. Kolom ini opsional. Pilih <strong>Lanjut</strong> untuk ke pertanyaan berikutnya atau <strong>Kembali</strong> untuk memeriksa jawaban.</li>
              <li>Jika mulai sebagai pengunjung, pilih <strong>Masuk</strong> saat mengisi formulir atau <strong>Masuk untuk mengirim</strong> setelah menjawab semua pertanyaan. Masuk atau pilih <strong>Daftar akun</strong> di tab yang sama. Jawaban terbawa ke ruang layanan. Memuat ulang halaman secara penuh atau menutup tab sebelum pengiriman dapat menghapus draf. Jika pemuatan data gagal, pilih <strong>Muat ulang</strong> di formulir untuk mencoba lagi.</li>
              <li>Periksa jawaban sebelum mengirim. Lengkapi semua pilihan Ya atau Tidak, centang persetujuan untuk mengirim jawaban ke Puskesmas, lalu pilih <strong>Kirim skrining</strong>. Jika belum lengkap, kembali ke pertanyaan yang terlewat atau periksa persetujuannya.</li>
              <li>Setelah pengiriman, buka <strong>Riwayat skrining</strong> dan pilih <strong>Lihat jawaban</strong> untuk membuka pertanyaan, jawaban, dan keterangan saat skrining itu dikirim. Pilih <strong>Isi skrining baru</strong> untuk mengulang pemeriksaan mandiri. Skrining baru tercatat terpisah dari riwayat sebelumnya.</li>
            </ol>
            <details className={styles.questions}>
              <summary>Lihat {questions.length} pertanyaan skrining</summary>
              <ol>{questions.map(({ id, text }) => <li key={id}>{text}</li>)}</ol>
            </details>
            <dl className={styles.statuses}>
              <div><dt>Terduga TB</dt><dd>Skrining baru diterima. Petugas PKM meninjau kiriman dan menentukan tindak lanjut.</dd></div>
              <div><dt>Menunggu hasil</dt><dd>Petugas mencatat bahwa hasil pemeriksaan masih ditunggu.</dd></div>
              <div><dt>Negatif</dt><dd>Petugas mencatat hasil pemeriksaan negatif.</dd></div>
              <div><dt>Positif TB-SO</dt><dd>Petugas mencatat hasil positif TB sensitif obat.</dd></div>
              <div><dt>Positif TB-RO</dt><dd>Petugas mencatat hasil positif TB resistan obat.</dd></div>
              <div><dt>Belum diklasifikasikan</dt><dd>Petugas masih perlu menggolongkan hasil positif lama. Riwayat pertanyaan dan jawaban tetap dapat dibuka.</dd></div>
            </dl>
            <p>Sambil menunggu, periksa <strong>Status skrining</strong> atau <strong>Riwayat skrining</strong>. Ikuti arahan pemeriksaan dari Puskesmas. Petugas PKM menentukan diagnosis berdasarkan pemeriksaan.</p>

            <h3>Mengaktifkan kalender obat</h3>
            <ol>
              <li>Buka <strong>Obat</strong> untuk terapi OAT atau <strong>Kontak erat</strong> untuk pemantauan terapi pencegahan TB (TPT). Rekam perawatan perlu terhubung ke akun Warga. Jika rekam belum tampil, hubungi Puskesmas untuk memeriksa kecocokan NIK, nomor telepon, dan desa.</li>
              <li>Di <strong>Aktifkan pemantauan</strong>, masukkan <strong>Nomor Obat</strong> dari petugas lalu pilih <strong>Aktifkan</strong>. Jika formulir tertutup, buka lewat <strong>Aktifkan nomor obat lain</strong>. Jika nomor ditolak, periksa angka, jenis perawatan, dan tanggal mulai bersama petugas. Bila belum menerima nomor, minta nomor obat ke petugas yang menangani perawatan Anda.</li>
              <li>Di <strong>Status kontak erat</strong>, baca <strong>Hasil pemeriksaan</strong> dan <strong>Status TPT</strong> secara terpisah. Hasil positif menjeda pemantauan TPT sambil menunggu tindak lanjut. Hubungi petugas Puskesmas untuk arahan.</li>
              <li>Kalender memakai WIB. Jadwal OAT berlangsung 180 hari dan TPT 90 hari, dihitung dari dosis pertama yang tercatat. Lihat <strong>Status pemantauan</strong> dan jadwal mulai atau selesai pada halaman perawatan. <strong>Menunggu aktivasi</strong> muncul bila sudah ada nomor obat yang belum diaktifkan. <strong>Belum mulai</strong> atau <strong>Belum dimulai</strong> menunjukkan bahwa dosis pertama belum tercatat. <strong>On treatment</strong> menunjukkan bahwa pengobatan berjalan. <strong>Tuntas</strong> muncul setelah Petugas PKM menandai pengobatan selesai.</li>
            </ol>

            <h3>Mencatat dosis dan membuka riwayat</h3>
            <ol>
              <li>Gunakan <strong>Bulan sebelumnya</strong> atau <strong>Bulan berikutnya</strong> pada <strong>Kalender minum obat</strong> untuk melihat tanggal lain. Keterangan simbol di bawah kalender menunjukkan kapan dosis terjadwal, sudah diminum, belum tercatat, siap dicatat setelah verifikasi, atau dikonfirmasi terlewat. Pilih tanggal untuk membaca catatannya.</li>
              <li>Pilih hari ini pada kalender dan tekan <strong>Tandai sudah minum</strong> setelah minum obat. Jika tersedia, Anda juga dapat memilih <strong>Catat minum obat</strong> pada kartu <strong>Obat hari ini</strong>. Pilih <strong>Batalkan tanda</strong> di kalender untuk memperbaiki catatan hari ini.</li>
              <li>Jika dosis terjadwal belum dicatat pada 00.00 WIB hari berikutnya, perawatan dapat menunjukkan <strong>Mengulang</strong> dan tanggal perlu diperiksa. Hubungi Petugas PKM. Setelah petugas memverifikasi bahwa dosis diminum, pilih tanggal tersebut dan simpan catatannya. Jika petugas memastikan dosis terlewat, petugas menyiapkan pengobatan baru.</li>
              <li>Saat status <strong>Loss to follow up</strong>, pencatatan dosis dan pengingat obat dijeda. Hubungi petugas agar dosis yang terdampak dapat diperiksa. Jadwal kontrol yang masih terjadwal tetap muncul. Jika semua dosis terdampak dikonfirmasi telah diminum, petugas dapat membuka kembali pengobatan yang sama.</li>
              <li>Gunakan <strong>Periode pengobatan</strong> saat ada beberapa periode. Pilih periode berlabel <strong>Riwayat</strong> untuk melihat dosis, jadwal, dan informasi pemantauan lama. Perawatan yang sudah <strong>Tuntas</strong> dan riwayat pengobatan lama dapat dibaca. Jika kontak erat menjadi pasien, riwayat TPT tetap tersedia dan tautan <strong>Lihat terapi OAT</strong> muncul jika ada rekam pasien yang tertaut.</li>
            </ol>

            <h3>Membaca pengingat dan jadwal kontrol</h3>
            <p>Di Beranda ruang layanan, lihat <strong>Pengingat</strong> dan <strong>Kontrol berikutnya</strong>. Pada hari yang memenuhi syarat, pengingat obat muncul mulai 08.00 WIB sampai dosis hari itu dicatat. Pesan <strong>Ada catatan obat yang belum diisi</strong> mengarahkan Anda untuk memeriksa kalender dan menghubungi Puskesmas bila perlu.</p>
            <p>Pengingat kontrol mengikuti H-3 dan H-1, yaitu tiga hari dan satu hari sebelum kunjungan. Hari pengingat yang sudah lewat sebelum jadwal dibuat atau diubah tidak ditambahkan. Perubahan jadwal menghasilkan pemberitahuan dengan tanggal dan jam baru. Di halaman <strong>Obat</strong> atau <strong>Kontak erat</strong>, lihat <strong>Jadwal kontrol</strong> untuk mengetahui lokasi, catatan, dan status kunjungan. Pilih <strong>Tandai dibaca</strong> setelah meninjau pemberitahuan.</p>
            <p>Jika jadwal belum tampil, periksa kembali setelah petugas menyimpannya atau gunakan <strong>Muat ulang data</strong>. Konfirmasi ketidakjelasan jadwal bersama Puskesmas.</p>

            <h3>Melaporkan efek samping</h3>
            <p>Setelah dosis pertama tercatat, buka <strong>Laporkan efek samping</strong> pada pengobatan yang sedang dipantau. Isi <strong>Gejala yang dialami</strong> dan <strong>Tanggal mulai gejala</strong>, lalu pilih <strong>Kirim laporan</strong>. Pilih tanggal dari dosis pertama sampai hari ini. Di <strong>Efek samping</strong>, lihat apakah laporan berstatus <strong>Menunggu tindak lanjut</strong>, <strong>Ditinjau</strong>, atau <strong>Selesai ditindaklanjuti</strong>. Pelaporan tetap tersedia saat <strong>Loss to follow up</strong>.</p>
          </section>

          <section id={anchor("kader")} className={styles.chapter} aria-labelledby={heading("kader")} tabIndex={-1}>
            <h2 id={heading("kader")}>Kader Desa</h2>
            <ol>
              <li>Masuk sebagai <strong>Kader Desa</strong>. Pada <strong>Dasbor kader</strong>, baca ringkasan, <strong>Perlu ditindaklanjuti</strong>, <strong>Skrining masuk</strong>, dan <strong>Kontrol terdekat</strong>. Data berasal dari desa yang ditugaskan kepada akun Anda.</li>
              <li>Buka <strong>Skrining</strong>, <strong>Pasien</strong>, atau <strong>Kontak erat</strong>. Gunakan <strong>Cari data</strong> untuk mencari nama, NIK, atau telepon. Gunakan status dan tanggal yang tersedia. Pada Skrining, periode memakai tanggal kirim. Pada daftar perawatan, pilih dasar periode yang sesuai sebelum memasukkan rentang.</li>
              <li>Gunakan filter usia di Skrining dan <strong>Pasien TB</strong>. Pilih <strong>Usia 0–14 tahun</strong>, <strong>Dewasa</strong> (15–60 tahun), <strong>Lansia</strong> (61 tahun ke atas), atau <strong>Belum diketahui</strong>. Usia dihitung dari ulang tahun terakhir dalam WIB, pada tanggal kirim untuk Skrining dan pada hari ini untuk Pasien TB.</li>
              <li>Buka baris untuk membaca data yang tersedia. Kader Desa membaca rekam dan status, termasuk status laporan efek samping. Hasil HIV dan diabetes, isi laporan efek samping, serta data skrining yang hanya diizinkan untuk Petugas PKM tetap berada di ruang peran yang berhak.</li>
              <li>Saat daftar kosong, longgarkan pencarian, status, dan rentang tanggal lalu muat ulang data. Sampaikan informasi yang perlu diperbarui kepada Petugas PKM, yang berwenang menyimpan perubahan.</li>
            </ol>
            {hasVideo && <p>Di Preview, <strong>Video diunggah</strong> menunjukkan bahwa video sudah tersedia bagi peran yang berhak memutarnya. Kader Desa hanya melihat status unggahan.</p>}
          </section>

          <section id={anchor("petugas")} className={styles.chapter} aria-labelledby={heading("petugas")} tabIndex={-1}>
            <h2 id={heading("petugas")}>Petugas PKM</h2>

            <h3>Menemukan dan meninjau rekam</h3>
            <ol>
              <li>Masuk sebagai <strong>Petugas PKM</strong>. Buka <strong>Dasbor Puskesmas</strong> dan pilih <strong>Semua desa</strong> atau satu desa. Buka baris dari antrean tindak lanjut, ringkasan, atau daftar yang sesuai.</li>
              <li>Gunakan <strong>Cari data</strong>, status, <strong>Dari tanggal</strong>, dan <strong>Sampai tanggal</strong>. Di Skrining, penyaring tanggal memakai tanggal kirim. Di daftar perawatan, <strong>Dasar periode</strong> dapat memakai tanggal pendaftaran, dosis pertama, atau masa pengobatan. Periksa urutan tanggal atau kosongkan filter bila daftar tidak sesuai.</li>
              <li>Di <strong>Skrining</strong>, saring berdasarkan lima status pemeriksaan atau <strong>Belum diklasifikasikan</strong> untuk hasil Positif lama. Di <strong>Pasien TB</strong>, saring <strong>Status pasien</strong> dan <strong>Status pengobatan</strong> secara terpisah. Status pasien meliputi <strong>Terdiagnosis klinis</strong>, <strong>TB-SO</strong>, <strong>TB-RO</strong>, dan <strong>Belum diklasifikasikan</strong>. Status pengobatan meliputi <strong>Belum mulai</strong>, <strong>On treatment</strong>, <strong>Tuntas</strong>, <strong>Mengulang</strong>, <strong>Loss to follow up</strong>, dan <strong>Perlu verifikasi</strong>. Baris yang menampilkan Mengulang dan Perlu verifikasi ditemukan lewat salah satu dari kedua filter tersebut.</li>
              <li>Filter usia dan batas kelompoknya sama dengan yang dijelaskan pada <a href={`#${anchor("kader")}`}>Kader Desa</a>. Pasien TB memakai <strong>Tanggal lahir</strong> di <strong>Profil pasien</strong> atau tanggal lahir pada akun Warga yang tertaut jika kolom profil kosong. Jika keduanya belum tersedia, usianya <strong>Belum diketahui</strong>. Pilih <strong>Simpan profil pasien</strong> setelah memperbarui tanggal lahir. Skrining memakai tanggal lahir dari akun Warga.</li>
              <li>Di Skrining, filter <strong>HIV</strong> dan <strong>Diabetes</strong> membaca jawaban pada kiriman itu. Di Pasien TB, kedua filter membaca nilai yang telah dikonfirmasi petugas untuk rekam pasien. <strong>Ya</strong> dan <strong>Tidak</strong> hanya menampilkan nilai yang sesuai. Gunakan <strong>Belum diketahui</strong> saat jawaban atau konfirmasi belum tersedia.</li>
            </ol>

            <h3>Menyimpan pemeriksaan dan membuat rekam pasien</h3>
            <ol>
              <li>Buka kiriman pada <strong>Skrining</strong> dan baca informasi Warga, jawaban, serta Keterangan yang tersedia. Pada <strong>Hasil pemeriksaan</strong>, pilih <strong>Status pemeriksaan</strong>, tambahkan <strong>Keterangan</strong> bila perlu, dan pilih <strong>Simpan hasil</strong>.</li>
              <li>Bila pasien sudah terdiagnosis secara klinis dan skrining berstatus <strong>Terduga TB</strong> atau <strong>Menunggu hasil</strong>, centang konfirmasi diagnosis klinis lalu pilih <strong>Tambah pasien</strong>. Status pasien menjadi <strong>Terdiagnosis klinis</strong>. Untuk hasil positif yang belum tertaut, simpan <strong>Positif TB-SO</strong> atau <strong>Positif TB-RO</strong>, lalu pilih <strong>Tambah pasien</strong> agar rekam pasien menjadi <strong>TB-SO</strong> atau <strong>TB-RO</strong>. Menyimpan hasil saja mencatat hasil pada skrining.</li>
              <li>Bila pasien <strong>Terdiagnosis klinis</strong> sudah tertaut dan hasil positif datang belakangan, simpan hasil pada skrining, centang pembaruan diagnosis, lalu pilih <strong>Konfirmasi diagnosis pasien</strong>. Gunakan urutan yang sama untuk memperbaiki hasil positif yang sudah tertaut. Simpan dulu hasil yang benar, <strong>Positif TB-SO</strong> atau <strong>Positif TB-RO</strong>, lalu konfirmasi diagnosis yang sesuai pada pasien. Klasifikasi pasien berubah setelah konfirmasi. Riwayat perawatan tetap tersimpan pada rekam yang sama.</li>
              <li>Untuk membuat rekam langsung, buka <strong>Pasien TB</strong> dan pilih <strong>Tambah pasien</strong>. Isi identitas, pilih klasifikasi yang sudah dikonfirmasi, dan pilih <strong>Simpan pasien</strong>. Kosongkan tanggal lahir jika belum tersedia. Untuk HIV atau diabetes yang belum dikonfirmasi, pilih <strong>Belum diketahui</strong>. Buka <strong>Skrining terkait</strong> untuk meninjau jawaban Warga. Di <strong>Profil pasien</strong>, pilih nilai yang sudah dikonfirmasi lalu pilih <strong>Simpan profil pasien</strong>.</li>
              <li>Jika rekam sudah ada atau identitas tidak cocok, periksa NIK, telepon, desa, dan tautan akun. Buka dan perbarui rekam yang sesuai agar riwayat perawatan tetap berada pada pasien yang sama. Periksa kembali hasil Positif lama dan pasien lama berlabel <strong>Belum diklasifikasikan</strong>. Jika diagnosis pasien lama sudah terkonfirmasi, gunakan <strong>Konfirmasi diagnosis pasien</strong> pada <strong>Profil pasien</strong>.</li>
            </ol>

            <h3>Mengelola kontak erat</h3>
            <ol>
              <li>Buka <strong>Kontak erat</strong> dan pilih <strong>Tambah kontak erat</strong>. Isi identitas kontak serumah, pilih pasien sumber bila tersedia, lalu pilih <strong>Simpan kontak erat</strong>. Gunakan <strong>Ubah pasien sumber</strong> bila tautan pasien sumber perlu diperbarui.</li>
              <li>Buka rekam kontak dan pilih <strong>Tautkan akun Warga</strong> bila NIK, nomor telepon, dan desa cocok. Jika data pada kontak yang belum tertaut salah, buka <strong>Koreksi data untuk penautan</strong> dan pilih <strong>Simpan koreksi</strong> setelah diperiksa. Pada rekam lama yang memenuhi syarat, <strong>Tautkan rekam pasien</strong> menyambungkan rekam pasien yang sesuai ke akun kontak yang sudah terhubung.</li>
              <li>Pada <strong>Status pemeriksaan</strong>, pilih hasil dan simpan melalui <strong>Simpan pemeriksaan</strong>. Setelah hasil positif tersimpan, pilih <strong>Tambah pasien</strong> sesuai diagnosis terkonfirmasi. Pemantauan TPT ditutup setelah konversi, riwayat TPT tersimpan, dan jadwal TPT mendatang yang relevan dibatalkan.</li>
            </ol>

            <h3>Mengelola pengobatan dan verifikasi dosis</h3>
            <ol>
              <li>Pada rekam pasien atau kontak yang memenuhi syarat, buka <strong>Atur Nomor Obat dan tanggal mulai</strong> atau <strong>Ubah pengaturan pengobatan</strong>. Isi <strong>Nomor Obat</strong> dengan 4–20 angka, tentukan <strong>Tanggal mulai</strong>, lalu pilih <strong>Simpan pengobatan</strong>. Beri Warga nomor untuk mengaktifkan pemantauan. Setelah dosis pertama dicatat, tanggal mulai terkunci. Jadwal OAT memakai 180 hari dari dosis pertama untuk Terdiagnosis klinis, TB-SO, dan TB-RO. Jadwal TPT berjalan 90 hari dari dosis pertama.</li>
              <li>Jika <strong>Perlu verifikasi</strong> muncul, buka tindak lanjut dosis. Hubungi Warga atau pendamping minum obat, pilih <strong>Tanggal yang perlu diverifikasi</strong>, pilih <strong>Hasil verifikasi</strong> yaitu <strong>Sudah diminum</strong> atau <strong>Dosis terlewat</strong>, isi <strong>Catatan tindak lanjut</strong>, lalu pilih <strong>Simpan verifikasi dosis</strong>. Warga dapat mencatat tanggal yang telah diverifikasi <strong>Sudah diminum</strong> saat pencatatan tersedia. Dosis yang dipastikan terlewat memerlukan pengobatan baru.</li>
              <li>Setelah meninjau kasus, buka <strong>Loss to follow up</strong>, centang konfirmasi, lalu pilih <strong>Tandai Loss to follow up</strong>. Pencatatan dan pengingat obat dijeda. Lakukan verifikasi untuk tanggal yang terdampak. Setelah semua dosis terdampak terkonfirmasi telah diminum, pilih <strong>Lanjutkan pengobatan</strong> untuk membuka kembali pengobatan dengan tanggal semula. Pengingat kontrol H-3 dan H-1 tetap berlaku untuk kunjungan yang masih terjadwal.</li>
              <li>Jika dosis dipastikan terlewat, buka <strong>Atur pengobatan ulang</strong>. Tentukan <strong>Tanggal mulai pengobatan baru</strong> pada hari ini atau setelahnya, lalu pilih <strong>Mulai pengobatan baru</strong>. Periode lama masuk riwayat dan jadwal kontrol mendatang periode lama dibatalkan. Nomor dan akses kalender mengikuti perawatan yang aktif. Pilih <strong>Tandai Tuntas</strong> setelah hari terakhir tercapai dan semua dosis terjadwal sudah tercatat sesuai hasil verifikasi.</li>
            </ol>

            <h3>Mengelola kontrol dan laporan</h3>
            <ul>
              <li>Di rekam perawatan, buka <strong>Tambah jadwal kontrol</strong>. Isi <strong>Tanggal kontrol</strong>, <strong>Jam kontrol</strong>, lokasi, dan catatan sesuai kebutuhan, lalu pilih <strong>Simpan jadwal</strong>. Untuk mengubah kunjungan, buka <strong>Ubah jadwal atau kehadiran</strong>. Ubah tanggal, waktu, atau <strong>Status kehadiran</strong>, lalu pilih <strong>Simpan perubahan</strong>. Jadwal yang dipindahkan memberi pemberitahuan baru kepada Warga dan menyesuaikan tanggal H-3 dan H-1.</li>
              <li>Di bagian laporan efek samping, tinjau keluhan dan buka <strong>Tindak lanjuti laporan</strong>. Pilih <strong>Status laporan</strong>, isi <strong>Catatan internal</strong> bila diperlukan, lalu pilih <strong>Simpan tindak lanjut laporan</strong>. Warga dapat mengikuti perubahan status. Kader Desa melihat status laporan di desa yang ditugaskan.</li>
            </ul>

            <h3>Mengarsipkan skrining atau menghapus rekam perawatan</h3>
            <ul>
              <li>Pada skrining, buka <strong>Arsipkan skrining</strong> dan pilih <strong>Ya, arsipkan</strong>. Kiriman disembunyikan dari daftar aktif. Rekam pasien yang sudah tertaut tetap tersedia.</li>
              <li>Pada pasien atau kontak erat, buka <strong>Hapus pasien</strong> atau <strong>Hapus kontak erat</strong>. Periksa dampaknya, centang konfirmasi, lalu pilih <strong>Hapus permanen</strong>. Tindakan ini menghapus rekam perawatan, jadwal, dosis, tindak lanjut, laporan efek samping, dan video terkait. Pengingat rekam itu berhenti. Akun, profil, dan riwayat skrining Warga tetap tersimpan. Rekam kontak erat terkait tetap tersimpan dengan tautan pada rekam yang dihapus dilepas.</li>
            </ul>
          </section>

          {(hasVideo || hasRecovery) && (
            <section id={anchor("preview")} className={styles.chapter} aria-labelledby={heading("preview")} tabIndex={-1}>
              <h2 id={heading("preview")}>Fitur Preview</h2>
              <p>Bagian ini berlaku pada lingkungan uji Preview yang terlindungi. Masuk dengan akses yang diberikan untuk Preview dan gunakan data fiktif.</p>
              {hasVideo && <>
                <h3>Video minum obat</h3>
                <ol>
                  <li>Sebagai Warga, buka periode berjalan dan pilih dosis yang sudah tercatat pada hari ini atau tanggal sebelumnya dalam jadwal. Unggahan untuk dosis yang memenuhi syarat tetap tersedia pada periode tersebut saat berstatus <strong>Tuntas</strong> atau <strong>Loss to follow up</strong>. Pada <strong>Video minum obat</strong>, pilih <strong>Pilih video</strong>, pilih satu file MP4 paling besar 2 MB, lalu pilih <strong>Unggah video</strong>. Unggahan bersifat opsional dan tersimpan pada tanggal yang dipilih.</li>
                  <li>Jika file ditolak, periksa format dan ukuran. Jika video sudah diunggah atau masih diproses, periksa tanggal yang dipilih dan muat ulang sebelum mencoba lagi. Saat kontrol unggah tidak muncul, periksa apakah dosis sudah tercatat dan tanggal masih memenuhi syarat untuk pengobatan tersebut.</li>
                  <li>Warga dapat memutar video miliknya. Petugas PKM dapat memutar video dari rekam yang ditinjau. Kader Desa hanya melihat <strong>Video diunggah</strong> atau <strong>Video belum diunggah</strong> pada rekam yang dapat dibacanya.</li>
                </ol>
              </>}
              {hasRecovery && <>
                <h3>Memulihkan akun uji Warga</h3>
                <ol>
                  <li>Pada halaman masuk Warga, pilih <strong>Lupa kata sandi</strong>. Masukkan email akun Warga uji yang terdaftar, pilih <strong>Kirim tautan</strong>, lalu pilih <strong>Buka kotak masuk uji (tab baru)</strong>.</li>
                  <li>Masukkan <strong>Email akun uji</strong> dan <strong>Kode tester</strong> yang diberikan untuk akun itu. Pilih <strong>Buka kotak masuk</strong>, lalu <strong>Atur ulang kata sandi</strong>. Tautan berlaku 15 menit dan dapat dipakai sekali.</li>
                  <li>Isi dan ulangi kata sandi baru. Pilih <strong>Simpan kata sandi</strong>, lalu <strong>Masuk sebagai Warga</strong> dengan kata sandi baru. Kata sandi baru harus berisi 8–120 karakter. Pengaturan ulang mengakhiri sesi lama pada akun uji.</li>
                  <li>Jika kotak masuk kosong, periksa apakah email akun dan kotak masuk cocok. Bila tautan sudah dipakai, kedaluwarsa, atau hilang setelah memuat ulang halaman pengaturan, buka kembali <strong>Lupa kata sandi</strong> untuk meminta tautan baru.</li>
                </ol>
              </>}
            </section>
          )}
        </div>
      </div>
    </>
  );
}
