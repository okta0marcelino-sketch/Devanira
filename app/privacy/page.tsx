import { InfoPage } from "../info";
export const metadata = {
  title: "Kebijakan privasi · Devanira",
  description:
    "Data apa yang disimpan Devanira, ke mana data dikirim, dan cara menghapusnya.",
};
export default function Privacy() {
  return (
    <InfoPage title="Kebijakan privasi">
      <p>Berlaku mulai 22 Desember 2026. English summary below.</p>
      <h2>Siapa yang mengelola data</h2>
      <p>
        Devanira berjalan di server milik pengelola ruang kerja ini. Pengelola
        itulah yang bertanggung jawab atas data di dalamnya.
      </p>
      <h2>Yang disimpan di server</h2>
      <ul>
        <li>Permintaan, lampiran teks, hasil, proyek, memori, dan jadwal.</li>
        <li>Arsip percakapan, kalau Anda mengimpornya.</li>
        <li>Profil bisnis dan pengaturan.</li>
        <li>
          Nama perangkat yang masuk, waktu terakhir aktif, dan catatan
          aktivitas. Alamat IP tidak disimpan oleh aplikasi; server web bisa
          mencatatnya di log.
        </li>
        <li>Biaya setiap permintaan AI.</li>
      </ul>
      <p>
        PDF, Word, Excel, dan PowerPoint yang Anda lampirkan dibaca di perangkat
        Anda. Yang dikirim ke server hanya teksnya.
      </p>
      <h2>Yang dikirim ke pihak lain</h2>
      <ul>
        <li>
          <strong>AI Kilatin</strong>, hanya kalau AI dinyalakan: permintaan
          Anda, hasil atau lampiran yang disertakan, profil bisnis untuk staf,
          dan cuplikan arsip kalau Anda mengizinkannya. Memori tidak dikirim.
        </li>
        <li>
          <strong>Layanan notifikasi</strong> dari browser atau ponsel Anda,
          kalau notifikasi dinyalakan: jumlah tugas dan jenisnya, bukan isinya.
        </li>
      </ul>
      <p>
        Devanira tidak memakai pelacak iklan atau analitik, tidak menjual data,
        dan tidak melatih model AI dengan data Anda. Pemrosesan oleh Kilatin dan
        penyedia modelnya mengikuti kebijakan mereka.
      </p>
      <h2>Kendali Anda</h2>
      <ul>
        <li>Unduh semua data di Pengaturan › Data Anda.</li>
        <li>
          Hapus satu tugas, atur penghapusan otomatis, atau hapus seluruh isi
          ruang kerja.
        </li>
        <li>
          Setelah penghapusan, catatan biaya bulan berjalan tetap disimpan tanpa
          isi tugas supaya batas biaya tidak kembali nol. Catatan aktivitas juga
          tetap ada, tanpa isi tugas.
        </li>
        <li>
          Cadangan yang dibuat pengelola sebelum penghapusan masih memuat data
          lama sampai cadangan itu dihapus.
        </li>
      </ul>
      <section lang="en">
        <h2>English summary</h2>
        <p>
          Your work is stored on the server run by this workspace&apos;s
          operator. AI requests go to Kilatin only when AI is on, with the
          request, included results, the business profile and, if you allow it,
          archive excerpts. Memory is never sent. There are no advertising or
          analytics trackers, and your data is not used by Devanira to train
          models. You can export or erase everything in Settings. Cost records
          for the current month and a content-free activity log remain.
        </p>
      </section>
    </InfoPage>
  );
}
