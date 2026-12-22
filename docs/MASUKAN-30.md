# 30 masukan untuk Devanira v1.0

Disusun dari tiga sudut pandang: customer success (masalahnya apa), product manager (seberapa penting) dan software engineer (apa yang dibangun).

**Sumber masukan.** Belum ada wawancara pelanggan. *Nyata* berarti kendala atau permintaan pemilik saat memasang dan memakai Devanira pada 21–22 Desember 2026. *Dugaan* berarti kebutuhan umum UMKM yang masih harus dicek ke pelanggan.

## Sudah ada sebelum v1.0

| # | Masukan | Sumber | Jawaban produk |
|---|---|---|---|
| 1 | "Kunci salah, tapi tidak ada pesan apa pun." | Nyata | Pesan kunci tidak cocok dan pilihan Tampilkan kunci |
| 2 | "Kunci terlalu susah diketik di HP." | Nyata | Kunci baru hanya berisi 0–9 dan a–f, serta `ops/reset-key.sh` |
| 3 | "Saya cuma punya HP untuk memasang server." | Nyata | Installer satu perintah dan PANDUAN-HP.md |
| 4 | "Jangan sampai aplikasi lain di server saya mati." | Nyata | Mode `--coexist` |
| 5 | "Mengatur AI lewat terminal terlalu rumit." | Nyata | Pengaturan › AI Kilatin |
| 6 | "AI mati, tapi saya tidak tahu kenapa." | Nyata | Alasan AI mati ditampilkan |
| 7 | "Hasil harus terlihat tanpa di-share dulu." | Nyata | Pratinjau checklist, tabel, website, gambar dan video |
| 8 | "Saya butuh staf IT, CS dan Marketing." | Nyata | Menu Kantor dan tombol Promosikan |
| 9 | "AI harus belajar dari karya lama saya." | Nyata | Impor arsip ChatGPT, Claude dan Gemini |
| 10 | "Buat sesuatu yang bisa dibagikan." | Nyata | Kartu rekap mingguan Jejak Rubah |

## Baru di v1.0

| # | Masukan | Sumber | Fitur |
|---|---|---|---|
| 11 | "Staf tidak tahu bisnis saya apa." | Dugaan | Profil bisnis, diisi sekali dan dibaca semua staf |
| 12 | "Saya mau langsung tempel ke WhatsApp." | Dugaan | Tombol Salin teks di setiap hasil |
| 13 | "Jawabannya hampir pas, tinggal dipendekkan." | Dugaan | Lanjutkan dengan staf yang sama, lengkap dengan konteks jawaban sebelumnya |
| 14 | "Jawaban yang bagus harus diingat." | Nyata | Penilaian Membantu. Jawaban yang disukai masuk ke arsip sebagai contoh |
| 15 | "Beri tahu saya kalau staf sudah selesai." | Dugaan | Notifikasi saat jawaban staf siap |
| 16 | "Tugas lama susah dicari." | Dugaan | Pencarian tugas menurut isi, status dan staf |
| 17 | "Server saya sehat atau tidak?" | Nyata | Pengaturan › Status sistem dan `/api/v1/health` |
| 18 | "Saya butuh orang untuk mengetes." | Nyata | Staf QA Tester di Kantor |
| 19 | "Harus ada agen testing sebelum rilis." | Nyata | `npm run release:check` dengan putusan GO atau NO-GO |
| 20 | "Deploy jangan dianggap sukses kalau aplikasinya rusak." | Dugaan | Deploy memeriksa database dan worker, lalu kembali ke versi lama kalau gagal |
| 21 | "Biaya AI tidak boleh lewat dari cadangan." | Nyata | Cadangan menghitung seluruh teks yang dikirim, termasuk arahan staf dan profil bisnis |
| 22 | "Setiap perubahan harus dicek otomatis." | Dugaan | Gerbang rilis di GitHub Actions untuk setiap pull request |
| 23 | "Staf juga harus ada di aplikasi Android." | Dugaan | Pilihan staf di beranda aplikasi |
| 24 | "Data saya harus bisa saya bawa." | Dugaan | Pengaturan › Unduh semua data (JSON) |

## Ditunda, dengan alasannya

| # | Masukan | Sumber | Kenapa belum |
|---|---|---|---|
| 25 | "Pasang dari Play Store." | Dugaan | Butuh kunci tanda tangan rilis dan akun Play Console milik pemilik |
| 26 | "Notifikasi di aplikasi Android." | Nyata | Kodenya siap. Butuh proyek Firebase milik pemilik |
| 27 | "Edit hasil langsung di aplikasi." | Dugaan | Butuh riwayat versi supaya hasil asli tidak hilang |
| 28 | "Marketing bisa membaca foto produk." | Dugaan | Gateway baru menerima teks, dan biaya gambar belum bisa dicadangkan |
| 29 | "Akun untuk tim saya." | Dugaan | Butuh pemisahan data dan hak akses per orang. Saat ini satu pemilik per server |
| 30 | "Langsung posting ke Instagram atau WhatsApp." | Dugaan | Tindakan ke luar perlu persetujuan per posting dan izin dari tiap platform |

## Langkah validasi

Tanyakan butir *Dugaan* ke lima pemilik UMKM sebelum menambah fitur baru: mana yang mereka pakai dalam minggu pertama, dan apa yang membuat mereka berhenti. Urutan pekerjaan setelah v1.0 mengikuti jawaban itu.
