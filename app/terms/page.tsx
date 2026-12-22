import { InfoPage } from "../info";
export const metadata = {
  title: "Ketentuan penggunaan · Devanira",
  description: "Ketentuan singkat untuk memakai ruang kerja Devanira.",
};
export default function Terms() {
  return (
    <InfoPage title="Ketentuan penggunaan">
      <p>Berlaku mulai 22 Desember 2026. English summary below.</p>
      <h2>Hasil kerja AI</h2>
      <p>
        Jawaban AI bisa salah. Periksa fakta, harga, tautan, dan janji kepada
        pelanggan sebelum memakainya. Devanira menandai angka, tautan, dan
        kontak yang tidak ada di permintaan Anda, tetapi tidak bisa memastikan
        kebenarannya. Jangan jadikan jawaban AI sebagai pengganti nasihat hukum,
        medis, atau keuangan.
      </p>
      <h2>Biaya</h2>
      <p>
        AI memakai saldo Kilatin milik pengelola. Permintaan berhenti saat batas
        harian atau bulanan tercapai. Tidak ada pembayaran atau langganan di
        dalam Devanira.
      </p>
      <h2>Penggunaan yang wajar</h2>
      <ul>
        <li>Jaga kunci ruang kerja dan nyalakan verifikasi dua langkah.</li>
        <li>
          Masukkan hanya data yang berhak Anda gunakan, termasuk data pelanggan.
        </li>
        <li>
          Jangan memakai Devanira untuk penipuan, spam, atau pelanggaran hukum.
        </li>
      </ul>
      <h2>Ketersediaan</h2>
      <p>
        Layanan diberikan apa adanya, tanpa jaminan selalu tersedia. Unduh data
        penting secara berkala.
      </p>
      <h2>Kepemilikan</h2>
      <p>Isi yang Anda masukkan dan hasil yang Anda buat tetap milik Anda.</p>
      <section lang="en">
        <h2>English summary</h2>
        <p>
          AI answers can be wrong, so check them before use. AI spending stops
          at the daily and monthly limits, and Devanira itself sells nothing.
          Use only data you are entitled to use, and do not use the service for
          fraud, spam or unlawful purposes. The service is provided as is. Your
          content and results remain yours.
        </p>
      </section>
    </InfoPage>
  );
}
