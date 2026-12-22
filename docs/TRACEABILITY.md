# Matriks 250 rekomendasi audit

Sumber: Devanira Master Audit 2027–2036. Keadaan: versi 1.1.0, 22 Desember 2026.

| Prioritas | IMPLEMENTED | PARTIALLY IMPLEMENTED | NOT IMPLEMENTED | BLOCKED | DEFERRED WITH JUSTIFICATION | NOT APPLICABLE | Jumlah |
|---|---:|---:|---:|---:|---:|---:|---:|
| P0 | 70 | 36 | 4 | 1 | 0 | 2 | 113 |
| P1 | 26 | 45 | 18 | 18 | 1 | 1 | 109 |
| P2 | 1 | 9 | 5 | 2 | 9 | 1 | 27 |
| P3 | 0 | 0 | 0 | 0 | 0 | 1 | 1 |
| Semua | 97 | 90 | 27 | 21 | 10 | 5 | 250 |

## Cara membaca

- **Prioritas** bertanda * tidak ada di audit dan ditetapkan di sini.
- **IMPLEMENTED** berarti ada kode atau dokumen yang berfungsi untuk satu pemilik ruang kerja. Ini bukan bukti siap untuk jumlah pengguna tertentu.
- **PARTIALLY IMPLEMENTED** berarti sebagian berfungsi. Kolom sisa menjelaskan kekurangannya.
- **Hasil tes PASSED** hanya mencakup bagian yang ada di kolom tes. NOT EXECUTED berarti tidak ada tes.
- Tes AI otomatis memakai jawaban tiruan. Uji dengan model sungguhan dijalankan terpisah di server: lihat [TEST-REPORT](TEST-REPORT.md).
- Kriteria terima setiap butir: kalimat rekomendasinya terpenuhi, tes di kolom tes lulus, dan kolom sisa kosong.

## Penghalang utama

| Kode | Penghalang | Yang dibutuhkan |
|---|---|---|
| B1 | Hermes belum bisa menjalankan pekerjaan. Adapter hanya membaca status dan menghentikan, dan tugas sengaja ditolak | Akses ke Hermes di server, lalu bukti bahwa setiap panggilannya bisa diukur dan dibatasi biayanya |
| B2 | Kualitas AI nyata baru diukur sekali: 8 dari 8 kasus lulus aturan dengan deepseek/deepseek-v4-flash, 22 Desember 2026 | Penilaian orang atas isi jawaban, model untuk tugas sulit, dan kasus dari pekerjaan nyata |
| B3 | Integrasi Google, Microsoft, GitHub, Slack, Discord, Telegram, WhatsApp | Aplikasi dan izin OAuth atas nama pemilik |
| B4 | Tim, paket berbayar, dan pembayaran | Keputusan bisnis, akun multi-pengguna, dan merchant |
| B5 | iPhone, iPad, dan Apple Watch | Mac, akun Apple Developer, dan perangkat |
| B6 | Staging dan uji beban di server | Akses server atau subdomain terpisah |
| B7 | GitHub Actions | Masalah tagihan akun GitHub diselesaikan |

## Matriks

| ID | Rekomendasi | Prioritas | Yang ada sekarang | Sisa dan rencana | Ketergantungan | Tes | Hasil tes | Status |
|---|---|---|---|---|---|---|---|---|
| 001 | Hilangkan sisa branding Letsngoffice dari Devanira | P0 | Nama Letsngoffice hilang dari web, metadata, manifest, aplikasi mobile, Windows, dan macOS | ID paket com.letsngoffice.devanira sengaja dipertahankan: menggantinya memutus pembaruan aplikasi | - | npm run test:agent | PASSED | IMPLEMENTED |
| 002 | Buat identitas brand yang konsisten di semua perangkat | P0 | Logo, warna, dan huruf berasal dari design/tokens.json untuk web, Flutter, dan watch | Watch dan iOS belum dibangun di Mac | - | npm run test:agent | PASSED | IMPLEMENTED |
| 003 | Buat mascot Devanira yang mudah dikenali | P1 | Rubah tetap menjadi maskot di Rekap Mingguan | Pose lain belum dibuat | - | npm run test:agent | PASSED | IMPLEMENTED |
| 004 | Pertahankan identitas warna hijau dan maroon | P1 | #194638 dan #803347 menjadi warna utama dan aksen | - | - | npm run test:agent | PASSED | IMPLEMENTED |
| 005 | Sediakan light mode, dark mode, dan system mode | P0 | Terang, gelap, dan ikuti sistem | - | - | npm run test:agent | PASSED | IMPLEMENTED |
| 006 | Buat favicon profesional | P0 | favicon.svg adaptif, favicon.ico, dan ikon 180 sampai 1024 px | - | - | Pemeriksaan manual | PASSED (manual) | IMPLEMENTED |
| 007 | Buat tagline yang menjelaskan fungsi AI agent | P0 | Intelligence that works. di halaman masuk dan gambar Open Graph | Belum diuji ke pengguna nyata | - | npm run test:agent | PASSED | IMPLEMENTED |
| 008 | Tampilkan contoh pekerjaan nyata pada landing page | P0 | Halaman masuk menjelaskan kemampuan nyata; contoh tugas tersedia setelah masuk | Tampilkan contoh hasil di halaman publik | - | npm run test:agent | PASSED | PARTIALLY IMPLEMENTED |
| 009 | Sediakan video demo produk berdurasi 30–60 detik | P1 | Belum ada video demo | Rekam alur nyata 30-60 detik setelah versi ini berjalan di server | - | - | NOT EXECUTED | NOT IMPLEMENTED |
| 010 | Hindari tampilan generik yang terkesan AI slop | P0 | Tanpa ikon sparkle, gradient dekoratif, glow, atau hero maskot | Penilaian selera tetap perlu orang | - | Pemeriksaan manual | PASSED (manual) | IMPLEMENTED |
| 011 | Sederhanakan navigasi utama agar tidak membingungkan | P0 | Lima halaman di mode Sederhana, sepuluh di mode Lengkap | - | - | npm run test:agent | PASSED | IMPLEMENTED |
| 012 | Sidebar dapat diperbesar dan diperkecil | P1 | Sidebar bisa disembunyikan; lebarnya tidak bisa digeser | - | - | npm run e2e | PASSED | IMPLEMENTED |
| 013 | Gunakan desain minimalis tanpa gradient berlebihan | P0 | Permukaan datar, bayangan ringan, tanpa gradient di antarmuka | - | - | Pemeriksaan manual | PASSED (manual) | IMPLEMENTED |
| 014 | Gunakan whitespace yang konsisten | P0 | Skala jarak rem yang seragam | - | - | Pemeriksaan manual | PASSED (manual) | IMPLEMENTED |
| 015 | Perbaiki hierarki ukuran font | P0 | Manrope untuk judul, Inter untuk isi | - | - | Pemeriksaan manual | PASSED (manual) | IMPLEMENTED |
| 016 | Gunakan ikon dengan gaya seragam | P1 | Satu keluarga ikon Lucide | - | - | Pemeriksaan manual | PASSED (manual) | IMPLEMENTED |
| 017 | Tambahkan tooltip pada ikon yang kurang familiar | P1 | Tombol ikon punya title dan nama aksesibel | - | - | npm run test:agent | PASSED | IMPLEMENTED |
| 018 | Sediakan global search untuk seluruh workspace | P1 | Tugas, isi hasil, proyek, memori, agen, dan arsip dalam satu pencarian | - | - | npm test, npm run test:agent | PASSED | IMPLEMENTED |
| 019 | Buat command palette dengan Ctrl + K atau Cmd + K | P1 | Ctrl atau Cmd+K, panah, dan Enter | - | - | npm run test:agent | PASSED | IMPLEMENTED |
| 020 | Sediakan dashboard yang dapat dipersonalisasi | P2 | Beranda belum bisa disusun ulang | Tunggu bukti kebutuhan | - | - | NOT EXECUTED | NOT IMPLEMENTED |
| 021 | Optimalkan tampilan aplikasi Android | P0 | APK 1.1.0 arm64 berhasil dibangun | Belum diuji di ponsel fisik atau emulator | - | flutter test | PASSED | PARTIALLY IMPLEMENTED |
| 022 | Optimalkan tampilan aplikasi iPhone | P0 | PWA dan kode Flutter iOS tersedia | Butuh Mac, akun Apple, dan iPhone untuk membangun dan menguji | - | - | NOT EXECUTED | PARTIALLY IMPLEMENTED |
| 023 | Buat layout khusus iPad dan Android tablet | P1 | Dua panel di tablet lewat web dan Flutter | Belum diuji di iPad fisik | - | npm run customers, flutter test | PASSED | PARTIALLY IMPLEMENTED |
| 024 | Dukung perubahan ukuran layar pada HP foldable | P1 | Layout mengikuti engsel; draf bertahan saat lipatan berubah | Belum diuji di perangkat lipat fisik | - | flutter test, npm run customers | PASSED | PARTIALLY IMPLEMENTED |
| 025 | Gunakan bottom navigation yang mudah dijangkau | P0 | Navigasi bawah berisi empat tombol di ponsel | - | - | npm run test:agent, npm run customers | PASSED | IMPLEMENTED |
| 026 | Sinkronkan percakapan dan task antarperangkat | P0 | Semua perangkat membaca data server yang sama | Tidak ada push langsung antarperangkat; daftar disegarkan saat halaman dibuka | - | npm run test:http | PASSED | PARTIALLY IMPLEMENTED |
| 027 | Sediakan notifikasi penyelesaian pekerjaan | P1 | Web Push dan FCM tersedia saat tugas staf selesai | Butuh kunci VAPID dan Firebase pemilik; belum diuji di perangkat | - | npm test | PASSED | PARTIALLY IMPLEMENTED |
| 028 | Buat aplikasi Windows dan macOS jika kebutuhan terbukti | P2 | Kode Flutter Windows, macOS, dan Linux ada; PWA bisa dipasang | Belum dibangun; tunggu kebutuhan | - | - | NOT EXECUTED | PARTIALLY IMPLEMENTED |
| 029 | Dukung Apple Watch dan Wear OS untuk notifikasi serta approval | P2 | Kode watchOS ada; Wear OS meniru notifikasi ponsel | Belum dibangun; approval dari jam belum ada | - | - | NOT EXECUTED | PARTIALLY IMPLEMENTED |
| 030 | Pastikan aplikasi nyaman pada perangkat berspesifikasi rendah | P0 | 255 KB muatan awal; LCP 2,3 detik di simulasi CPU 4x lebih lambat dan 1,6 Mbps | Belum diuji di ponsel murah sungguhan | - | Pemeriksaan manual | PASSED (manual) | PARTIALLY IMPLEMENTED |
| 031 | AI memahami konteks percakapan yang panjang | P0 | Tugas lanjutan membawa hasil sebelumnya | Belum ada riwayat percakapan panjang atau ringkasan konteks | - | npm test | PASSED | PARTIALLY IMPLEMENTED |
| 032 | AI mengingat preferensi dengan persetujuan pengguna | P0 | Memori hanya disimpan kalau pengguna menulisnya | Memori belum dipakai AI; perlu izin per ruang kerja | - | npm run test:agent | PASSED | PARTIALLY IMPLEMENTED |
| 033 | AI dapat menyelesaikan tugas bertahap | P0 | Alat lokal berjalan bertahap; staf AI menjawab dalam satu langkah | Bergantung pada orkestrasi Hermes | - | npm test | PASSED | PARTIALLY IMPLEMENTED |
| 034 | Sediakan smart model routing | P0 | Model murah untuk tugas biasa, model kuat untuk tugas sulit | Kualitas pilihan belum diukur dengan model nyata | - | npm test | PASSED | IMPLEMENTED |
| 035 | Sediakan fallback ketika provider AI mengalami gangguan | P0 | Satu percobaan ke model cadangan dengan reservasi biaya sendiri | Belum ada penyedia selain Kilatin | - | npm test | PASSED | IMPLEMENTED |
| 036 | AI dapat memberikan sumber untuk jawaban faktual | P0 | AI tidak punya akses web, jadi tidak mengklaim sumber | Butuh riset web dan anggaran | - | - | NOT EXECUTED | NOT IMPLEMENTED |
| 037 | AI mampu melakukan web research | P1 | Tidak ada akses web | Butuh API pencarian berbayar atau alat Hermes yang terukur | - | - | NOT EXECUTED | NOT IMPLEMENTED |
| 038 | Sediakan mode Quick, Smart, dan Deep Research | P1 | Mode Hemat, Otomatis, dan Ahli | Deep Research menunggu butir 37 | Butir 37 | npm test | PASSED | PARTIALLY IMPLEMENTED |
| 039 | AI harus mengakui jika tidak mengetahui suatu informasi | P0 | Instruksi meminta AI mengakui ketidaktahuan; ada kasus evaluasi | Baru satu kasus diuji dengan model nyata | - | npm run eval (fixture) | PASSED | PARTIALLY IMPLEMENTED |
| 040 | AI dapat mempelajari gaya komunikasi melalui personalisasi | P1 | Profil bisnis berisi nada bicara; jawaban yang dinilai baik menjadi contoh | Belum ada gaya per pengguna | - | npm run test:agent | PASSED | PARTIALLY IMPLEMENTED |
| 041 | Agent menyusun rencana berdasarkan tujuan pengguna | P0 | Agen menjalankan satu alat yang dipilih pengguna | Hermes: lihat blocker B1 | - | - | NOT EXECUTED | NOT IMPLEMENTED |
| 042 | Agent menggunakan tools sesuai kebutuhan pekerjaan | P0 | Pemilih alat berdasarkan aturan | Pemilihan alat oleh AI menunggu Hermes | - | npm test | PASSED | PARTIALLY IMPLEMENTED |
| 043 | Tampilkan progres pekerjaan secara real-time | P0 | Status langsung lewat server-sent events | - | - | npm run test:http | PASSED | IMPLEMENTED |
| 044 | Tampilkan histori tindakan agent | P0 | Riwayat status di setiap tugas dan catatan aktivitas | - | - | npm run test:http, npm test | PASSED | IMPLEMENTED |
| 045 | Sediakan pause, resume, dan cancel task | P0 | Jeda, lanjutkan, batalkan | - | - | npm test | PASSED | IMPLEMENTED |
| 046 | Agent menjalankan pekerjaan di background melalui worker | P1 | Worker terpisah dari web | - | - | npm test | PASSED | IMPLEMENTED |
| 047 | Gunakan approval sebelum tindakan sensitif | P0 | Tidak ada tindakan keluar tanpa klik pengguna | Mesin approval umum menunggu alat yang mengubah data luar | - | npm test | PASSED | PARTIALLY IMPLEMENTED |
| 048 | Agent membagi pekerjaan menjadi beberapa subtugas | P1 | Belum ada subtugas | Menunggu Hermes | - | - | NOT EXECUTED | NOT IMPLEMENTED |
| 049 | Agent melakukan retry dan recovery ketika gagal | P0 | Retry terbatas untuk pekerjaan lokal; panggilan AI tidak dikirim ulang otomatis | - | - | npm test | PASSED | IMPLEMENTED |
| 050 | Sediakan agent khusus yang bekerja sama dalam satu proyek | P2 | Staf bekerja sendiri-sendiri; hasil bisa diteruskan manual | Setelah butir 41 dan 48 | Butir 41 | - | NOT EXECUTED | NOT IMPLEMENTED |
| 051 | AI dapat membuat dan mengedit dokumen Word | P1 | Ekspor ke Word dan baca teks .docx | Mengedit file Word asli sambil menjaga format belum ada | - | npm test, npm run test:agent | PASSED | PARTIALLY IMPLEMENTED |
| 052 | AI dapat membuat spreadsheet Excel dengan formula | P1 | Excel dengan rumus SUM dan sel bertipe | Baru rumus total | - | npm test | PASSED | PARTIALLY IMPLEMENTED |
| 053 | AI dapat membuat presentasi PowerPoint | P1 | PowerPoint dari hasil teks | Belum ada template atau gambar | - | npm test, npm run test:agent | PASSED | PARTIALLY IMPLEMENTED |
| 054 | AI dapat membaca dan membuat PDF | P0 | Baca teks PDF di perangkat dan buat PDF | Pindaian (OCR) dan aksara Arab, Thai, India di PDF belum didukung | - | npm test, npm run test:agent | PASSED | PARTIALLY IMPLEMENTED |
| 055 | Integrasi Google Drive dan Google Docs | P1 | - | Butuh OAuth Google milik Anda dan verifikasi aplikasi | Pihak luar | - | BLOCKED | BLOCKED |
| 056 | Integrasi Gmail dan Outlook | P1 | - | Butuh OAuth Google dan Microsoft | Pihak luar | - | BLOCKED | BLOCKED |
| 057 | Integrasi kalender dengan approval untuk perubahan jadwal | P1 | - | Butuh OAuth dan mesin approval | Pihak luar | - | BLOCKED | BLOCKED |
| 058 | Sediakan AI meeting notes dan action items | P1 | Ringkasan catatan dan staf Penulis Dokumen | Belum ada rekaman atau transkrip rapat | - | npm run eval (fixture) | PASSED | PARTIALLY IMPLEMENTED |
| 059 | Sediakan invoice dan proposal generator | P1 | Staf Penulis Dokumen dengan ekspor Word, Excel, PDF | Nomor invoice dan pajak otomatis belum ada; belum diuji dengan model nyata | - | npm run eval (fixture) | PASSED | PARTIALLY IMPLEMENTED |
| 060 | Sediakan CV, cover letter, dan job application assistant | P1 | Staf Penulis Dokumen menyusun CV dan surat lamaran | Belum ada pelacak lamaran | - | - | NOT EXECUTED | PARTIALLY IMPLEMENTED |
| 061 | Sediakan AI coding agent | P1 | Staf Developer untuk kode yang ditempel | Tidak membuka repo dan tidak menjalankan kode | - | npm run eval (fixture) | PASSED | PARTIALLY IMPLEMENTED |
| 062 | Integrasi GitHub dan GitLab | P1 | - | Butuh GitHub App atau OAuth milik Anda | Pihak luar | - | BLOCKED | BLOCKED |
| 063 | Sediakan terminal dalam sandbox terisolasi | P1 | - | Butuh host sandbox terisolasi; tidak aman di VPS bersama | Pihak luar | - | BLOCKED | BLOCKED |
| 064 | AI dapat membuat website dengan live preview | P1 | Pembuat situs dari template dengan pratinjau terisolasi | Kode situs dari AI belum ditampilkan | - | npm run test:agent | PASSED | PARTIALLY IMPLEMENTED |
| 065 | AI dapat melakukan code review | P1 | Staf Developer meninjau kode | Belum terhubung ke pull request | - | - | NOT EXECUTED | PARTIALLY IMPLEMENTED |
| 066 | AI dapat membuat unit test dan automation test | P1 | QA Tester dan Developer menulis tes | Tes tidak dijalankan | - | npm run eval (fixture) | PASSED | PARTIALLY IMPLEMENTED |
| 067 | AI dapat membantu debugging error | P1 | Staf Developer membantu mencari penyebab error | Kode tidak dijalankan | - | npm run eval (fixture) | PASSED | PARTIALLY IMPLEMENTED |
| 068 | Sediakan code diff sebelum perubahan diterapkan | P0 | Developer diminta memberi unified diff | Tidak ada penerapan otomatis, jadi tidak ada layar persetujuan | - | - | NOT EXECUTED | PARTIALLY IMPLEMENTED |
| 069 | Sediakan rollback terhadap perubahan kode | P0 | Devanira tidak mengubah kode pengguna | Berlaku setelah butir 62 | Butir 62 | - | UNTESTABLE | NOT APPLICABLE |
| 070 | AI membantu deployment dengan persetujuan pengguna | P2 | - | Setelah butir 62 dan 63 | Butir 62 | - | NOT EXECUTED | NOT IMPLEMENTED |
| 071 | Sediakan AI image generator | P1 | Poster dibuat dari template lokal, bukan AI | Butuh model gambar dan izin biaya | - | - | NOT EXECUTED | NOT IMPLEMENTED |
| 072 | Sediakan AI video generator melalui provider eksternal | P2 | Video lokal dengan narasi tersedia | Provider video terlalu mahal untuk batas US$5 per bulan | - | - | NOT EXECUTED | DEFERRED WITH JUSTIFICATION |
| 073 | Sediakan image editor | P1 | - | Mulai dari potong dan ubah ukuran di browser | - | - | NOT EXECUTED | NOT IMPLEMENTED |
| 074 | Sediakan background remover | P1 | - | Model lokal di browser perlu diukur ukurannya | - | - | NOT EXECUTED | NOT IMPLEMENTED |
| 075 | Sediakan AI voice-over generator | P2 | Narasi lokal berbahasa Inggris di pembuat video | Suara Indonesia butuh mesin atau layanan lain | - | npm test | PASSED | PARTIALLY IMPLEMENTED |
| 076 | Sediakan automatic subtitle generator | P1 | - | Butuh pengenal suara | - | - | NOT EXECUTED | NOT IMPLEMENTED |
| 077 | Sediakan social media content generator | P1 | Staf Marketing untuk Instagram, WhatsApp, dan Threads | Belum diuji dengan model nyata | - | npm test | PASSED | IMPLEMENTED |
| 078 | Sediakan generator thumbnail dan poster | P1 | Poster PNG dan SVG | Ukuran thumbnail khusus belum ada | - | npm test | PASSED | PARTIALLY IMPLEMENTED |
| 079 | Sediakan brand kit untuk logo, font, dan warna | P1 | Profil bisnis hanya teks | Simpan logo dan warna, lalu pakai di poster | - | - | NOT EXECUTED | NOT IMPLEMENTED |
| 080 | Sediakan content calendar serta publishing dengan approval | P2 | - | Butuh API media sosial dan approval | Pihak luar | - | BLOCKED | BLOCKED |
| 081 | Sediakan recurring task harian, mingguan, dan bulanan | P1 | Sekali, harian, hari kerja, mingguan | Bulanan belum ada | - | npm test | PASSED | PARTIALLY IMPLEMENTED |
| 082 | Sediakan visual workflow builder | P2 | - | Tunggu bukti kebutuhan | - | - | NOT EXECUTED | NOT IMPLEMENTED |
| 083 | Sediakan webhook trigger | P1 | - | Butuh token per webhook dan batas laju | - | - | NOT EXECUTED | NOT IMPLEMENTED |
| 084 | Integrasi Telegram Bot | P1 | - | Butuh token bot milik Anda | Pihak luar | - | BLOCKED | BLOCKED |
| 085 | Integrasi Slack dan Discord | P1 | - | Butuh aplikasi Slack dan Discord milik Anda | Pihak luar | - | BLOCKED | BLOCKED |
| 086 | Integrasi WhatsApp melalui API resmi | P2 | Tombol kirim ke WhatsApp dengan klik pengguna | API resmi butuh akun Meta Business dan biaya | Pihak luar | - | BLOCKED | BLOCKED |
| 087 | Integrasi layanan AI melalui API | P1 | AI Kilatin lewat API kompatibel OpenAI | Panggilan nyata belum dilakukan | - | npm test | PASSED | IMPLEMENTED |
| 088 | Sediakan custom tools dan dukungan MCP | P1 | Server MCP untuk tim QA | Alat MCP untuk pengguna belum ada | - | npm run customers | PASSED | PARTIALLY IMPLEMENTED |
| 089 | Sediakan workflow template siap digunakan | P1 | Contoh tugas dan rutinitas siap pakai | Belum ada pustaka template | - | npm run test:agent | PASSED | PARTIALLY IMPLEMENTED |
| 090 | Sediakan execution logs dan failure notifications | P0 | Log per tugas dan status gagal | Notifikasi gagal ikut pengaturan push | - | npm test, npm run test:agent | PASSED | PARTIALLY IMPLEMENTED |
| 091 | Terapkan multi-factor authentication | P0 | Kode TOTP dan delapan kode pemulihan; berlaku untuk web dan aplikasi | Aplikasi 1.0 berhenti terhubung setelah diaktifkan | - | npm test, npm run test:agent | PASSED | IMPLEMENTED |
| 092 | Enkripsi data saat dikirim dan disimpan | P0 | HTTPS lewat nginx; rahasia 2FA dienkripsi | Database dan cadangan belum dienkripsi saat disimpan | - | npm test | PASSED | PARTIALLY IMPLEMENTED |
| 093 | Sediakan penghapusan akun dan data sesuai kebijakan retensi | P0 | Hapus tugas, hapus seluruh ruang kerja, dan retensi otomatis | Cadangan lama harus dihapus pengelola | - | npm test, npm run test:agent | PASSED | IMPLEMENTED |
| 094 | Sediakan pengaturan penggunaan data untuk training AI | P0 | Kebijakan privasi menyatakan data tidak dipakai melatih model oleh Devanira | Kebijakan Kilatin dan penyedia model belum dikonfirmasi | - | - | NOT EXECUTED | PARTIALLY IMPLEMENTED |
| 095 | Simpan API key dengan secret management yang aman | P0 | Kunci tidak ada di repo, unduhan, log, atau browser | Kunci Kilatin tersimpan polos di database | - | npm run test:http, npm run test:agent | PASSED | PARTIALLY IMPLEMENTED |
| 096 | Terapkan proteksi prompt injection | P0 | Lampiran ditandai sebagai data; AI tidak punya alat yang bisa disalahgunakan | Baru satu serangan diuji ke model nyata | - | npm run eval (fixture) | PASSED | PARTIALLY IMPLEMENTED |
| 097 | Terapkan isolasi data antar-workspace | P0 | Semua query dibatasi per pemilik dan diuji silang | Hanya ada satu ruang kerja per server | - | npm test | PASSED | PARTIALLY IMPLEMENTED |
| 098 | Sediakan login history dan pengelolaan sesi perangkat | P1 | Daftar perangkat, keluarkan satu atau semua, dan riwayat masuk | - | - | npm test, npm run test:agent | PASSED | IMPLEMENTED |
| 099 | Buat Privacy Policy dan Terms of Service | P0 | Halaman /privacy dan /terms | Perlu ditinjau ahli hukum | - | npm run test:agent | PASSED | PARTIALLY IMPLEMENTED |
| 100 | Lakukan security testing, dependency scanning, dan penetration testing berkala | P0 | npm audit 0 temuan; tes keamanan otomatis | Penetration test independen belum dilakukan | - | npm test, Pemeriksaan manual | PASSED | PARTIALLY IMPLEMENTED |
| 101 | Optimalkan loading awal website | P0 | LCP 2,3 detik dan CLS 0,00 di simulasi ponsel lambat | Data lapangan p75 belum ada | - | Pemeriksaan manual | PASSED (manual) | IMPLEMENTED |
| 102 | Gunakan streaming response untuk jawaban AI | P0 | Status tampil langsung, jawaban AI tampil sekaligus | Pastikan Kilatin melaporkan pemakaian saat streaming | - | - | NOT EXECUTED | NOT IMPLEMENTED |
| 103 | Gunakan caching yang memperhatikan privasi data | P0 | Service worker hanya menyimpan kerangka aplikasi, tidak data | - | - | npm run e2e | PASSED | IMPLEMENTED |
| 104 | Gunakan job queue untuk pekerjaan berat | P0 | Antrean PostgreSQL dengan SKIP LOCKED | - | - | npm test | PASSED | IMPLEMENTED |
| 105 | Sediakan status page untuk gangguan layanan | P1 | Halaman /status | Berada di server yang sama, jadi ikut mati kalau server mati | - | npm run test:agent | PASSED | IMPLEMENTED |
| 106 | Terapkan rate limiting dan abuse protection | P0 | Batas masuk di nginx, batas kode, 240 tulis per menit, antrean 100 | - | - | npm test, Pemeriksaan manual | PASSED | IMPLEMENTED |
| 107 | Terapkan autosave pada draft dan percakapan | P0 | Draf tersimpan di perangkat | - | - | npm run e2e | PASSED | IMPLEMENTED |
| 108 | Sediakan graceful degradation saat provider gagal | P0 | Alat lokal tetap jalan saat AI mati | - | - | npm test | PASSED | IMPLEMENTED |
| 109 | Lakukan load testing secara bertahap | P0 | 600 permintaan, 30 bersamaan, tanpa kegagalan di mesin uji | Belum diuji di server Contabo | - | npm run test:load | PASSED | PARTIALLY IMPLEMENTED |
| 110 | Sediakan backup database dan pengujian pemulihan data | P0 | Cadangan harian dipasang installer; latihan pemulihan otomatis | Cadangan masih di server yang sama; simpan salinan di luar server | - | restore-drill.sh | PASSED | IMPLEMENTED |
| 111 | Sediakan paket gratis dengan kuota terbatas | P0 | Devanira tidak dijual; satu server satu pemilik | Berlaku kalau layanan publik dibuka | - | - | UNTESTABLE | NOT APPLICABLE |
| 112 | Sediakan paket bulanan dan tahunan | P1 | - | Butuh keputusan bisnis, akun pembayaran, dan multi-pengguna | Pihak luar | - | BLOCKED | BLOCKED |
| 113 | Tampilkan estimasi kredit sebelum pekerjaan berat dijalankan | P0 | Biaya terburuk tampil sebelum dikirim | - | - | npm test | PASSED | IMPLEMENTED |
| 114 | Sediakan top-up kredit tambahan | P1 | - | Lihat butir 112 | Pihak luar | - | BLOCKED | BLOCKED |
| 115 | Dukung QRIS dan virtual account untuk Indonesia | P1 | - | Butuh merchant gateway Indonesia | Pihak luar | - | BLOCKED | BLOCKED |
| 116 | Dukung pembayaran internasional | P1 | - | Butuh merchant internasional | Pihak luar | - | BLOCKED | BLOCKED |
| 117 | Integrasikan billing App Store dan Google Play sesuai aturan platform | P1 | - | Butuh akun Apple dan Google Play | Pihak luar | - | BLOCKED | BLOCKED |
| 118 | Tampilkan riwayat transaksi dan penggunaan kredit | P0 | Biaya per tugas dan per staf | Tidak ada transaksi pembayaran | - | npm run test:http | PASSED | PARTIALLY IMPLEMENTED |
| 119 | Sediakan batas maksimal pengeluaran AI per pengguna | P0 | Batas per tugas, per hari, dan US$5 per bulan | - | - | npm test | PASSED | IMPLEMENTED |
| 120 | Jangan menjual paket unlimited tanpa batas biaya terukur | P0 | Tidak ada paket unlimited | - | - | - | NOT EXECUTED | IMPLEMENTED |
| 121 | Sediakan bahasa Indonesia dan Inggris sejak awal | P0 | Indonesia dan Inggris di seluruh aplikasi | Halaman hukum: Inggris berupa ringkasan | - | npm run test:agent | PASSED | IMPLEMENTED |
| 122 | Tambahkan bahasa lain berdasarkan permintaan pengguna | P1 | - | Tunggu permintaan | - | - | NOT EXECUTED | NOT IMPLEMENTED |
| 123 | Dukung navigasi menggunakan keyboard | P0 | Tab, Escape, tautan lewati, pintasan | - | - | npm run e2e, npm run test:agent | PASSED | IMPLEMENTED |
| 124 | Pastikan kompatibilitas dengan screen reader | P0 | Nama aksesibel dan axe tanpa pelanggaran | Belum diuji dengan TalkBack, VoiceOver, atau NVDA | - | npm run test:agent | PASSED | PARTIALLY IMPLEMENTED |
| 125 | Terapkan target kontras warna WCAG 2.2 AA | P0 | Diuji axe di empat ukuran dan dua tema | - | - | npm run test:agent, npm run e2e | PASSED | IMPLEMENTED |
| 126 | Sediakan pengaturan ukuran teks | P1 | Tiga ukuran teks | - | - | npm run customers | PASSED | IMPLEMENTED |
| 127 | Dukung bahasa right-to-left seperti Arab | P2 | Arah RTL | Terjemahan Arab tidak ada | - | npm run e2e, npm run customers | PASSED | IMPLEMENTED |
| 128 | Sediakan pengaturan mata uang dan zona waktu | P1 | Zona waktu perangkat dipakai di jadwal | Mata uang antarmuka tetap dolar | - | npm test | PASSED | PARTIALLY IMPLEMENTED |
| 129 | Gunakan bahasa antarmuka yang mudah dipahami pengguna awam | P0 | Teks singkat tanpa istilah teknis | Belum diuji ke pengguna nyata | - | npm run customers | PASSED | IMPLEMENTED |
| 130 | Sediakan voice input dan text-to-speech | P1 | Dikte lewat browser | Pembacaan hasil dengan suara belum ada | - | - | NOT EXECUTED | PARTIALLY IMPLEMENTED |
| 131 | Sediakan onboarding interaktif bagi pengguna baru | P0 | Langkah awal yang mengikuti kemajuan nyata | - | - | npm run customers | PASSED | IMPLEMENTED |
| 132 | Buat template berdasarkan profesi pengguna | P1 | Contoh permintaan per staf | Belum ada paket per profesi | - | npm run test:agent | PASSED | PARTIALLY IMPLEMENTED |
| 133 | Sediakan tombol report bug | P0 | Laporkan masalah di Bantuan, tersimpan di ruang kerja | Tidak terkirim ke tim di luar | - | Pemeriksaan manual | PASSED (manual) | IMPLEMENTED |
| 134 | Sediakan fitur request fitur baru | P1 | Pilihan Ide di formulir yang sama | - | - | Pemeriksaan manual | PASSED (manual) | IMPLEMENTED |
| 135 | Sediakan help center dan dokumentasi | P0 | Bantuan, tanya jawab, dan panduan | - | - | npm run customers | PASSED | IMPLEMENTED |
| 136 | Sediakan changelog publik | P1 | Halaman /changelog | - | - | npm run test:agent | PASSED | IMPLEMENTED |
| 137 | Sediakan program referral dengan batas biaya | P2 | - | Berlaku setelah ada paket berbayar | - | - | NOT EXECUTED | DEFERRED WITH JUSTIFICATION |
| 138 | Buat landing page khusus developer, kreator, UMKM, dan pekerja kantoran | P1 | - | Butuh keputusan pemasaran | - | - | NOT EXECUTED | NOT IMPLEMENTED |
| 139 | Tampilkan studi kasus dan testimoni pelanggan asli | P1 | - | Butuh pelanggan nyata; tidak boleh dikarang | Pihak luar | - | BLOCKED | BLOCKED |
| 140 | Optimalkan SEO website dan ASO aplikasi | P1 | Judul, deskripsi, dan gambar Open Graph | Sitemap dan ASO setelah ada halaman publik | - | Pemeriksaan manual | PASSED (manual) | PARTIALLY IMPLEMENTED |
| 141 | Sediakan personal dan team workspace | P1 | Satu pemilik per server | Butuh akun multi-pengguna: fase besar | - | - | NOT EXECUTED | NOT IMPLEMENTED |
| 142 | Sediakan shared project dan shared files | P1 | - | Setelah butir 141 | Butir 141 | - | NOT EXECUTED | NOT IMPLEMENTED |
| 143 | Sediakan role-based access control | P0 | - | Setelah butir 141 | Butir 141 | - | NOT EXECUTED | NOT IMPLEMENTED |
| 144 | Sediakan collaborative document editing | P2 | - | Setelah butir 141 | Butir 141 | - | NOT EXECUTED | NOT IMPLEMENTED |
| 145 | Sediakan approval workflow untuk tim | P1 | - | Setelah butir 141 | Butir 141 | - | NOT EXECUTED | NOT IMPLEMENTED |
| 146 | Sediakan enterprise knowledge base dengan RAG | P2 | Arsip dengan pencarian teks dan cuplikan untuk AI | Belum ada embedding atau hak akses | - | npm test | PASSED | PARTIALLY IMPLEMENTED |
| 147 | Sediakan admin dashboard untuk penggunaan AI | P1 | Halaman Penggunaan | Tidak ada pengguna lain untuk dikelola | - | npm run test:agent | PASSED | PARTIALLY IMPLEMENTED |
| 148 | Sediakan audit logs yang terlindungi dari manipulasi | P0 | Rantai hash, hanya-tambah, dan tombol periksa | Orang dengan akses penuh database bisa menulis ulang seluruh rantai | - | npm test | PASSED | IMPLEMENTED |
| 149 | Sediakan SSO/SAML untuk pelanggan enterprise | P2 | - | Setelah butir 141 dan pelanggan enterprise | Butir 141 | - | NOT EXECUTED | DEFERRED WITH JUSTIFICATION |
| 150 | Sediakan API, SDK, dan developer portal untuk ekosistem Devanira | P2 | OpenAPI yang selalu sama dengan kode | SDK dan portal belum ada | - | npm run test:http | PASSED | PARTIALLY IMPLEMENTED |
| 151 | Tetapkan Continuum D sebagai arah master logo | P0* | Continuum D dipakai di semua permukaan | - | - | Pemeriksaan manual | PASSED (manual) | IMPLEMENTED |
| 152 | Buat custom wordmark Devanira, bukan hanya tulisan dari font standar | P0* | Wordmark berbentuk path dengan potongan khusus pada huruf d | Bentuk dasarnya turunan Manrope (OFL) | - | Pemeriksaan manual | PASSED (manual) | IMPLEMENTED |
| 153 | Gunakan Manrope, Inter, dan JetBrains Mono secara konsisten | P0* | Ketiga huruf dihosting sendiri | - | - | Pemeriksaan manual | PASSED (manual) | IMPLEMENTED |
| 154 | Pertahankan forest green #194638 dan maroon #803347 | P0* | Sesuai | - | - | Pemeriksaan manual | PASSED (manual) | IMPLEMENTED |
| 155 | Hilangkan gradient, glow, glassmorphism, dan dekorasi tidak perlu | P0* | Sesuai di antarmuka dan kartu rekap | - | - | Pemeriksaan manual | PASSED (manual) | IMPLEMENTED |
| 156 | Buat design tokens terpusat untuk seluruh aplikasi | P0* | design/tokens.json menghasilkan CSS, Dart, dan Swift | - | - | npm run test:agent | PASSED | IMPLEMENTED |
| 157 | Buat brand guideline resmi 2027–2036 | P1* | docs/BRAND-GUIDELINES.md | - | - | - | NOT EXECUTED | IMPLEMENTED |
| 158 | Pisahkan identitas mascot dari logo perusahaan | P1* | Logo dan rubah terpisah | - | - | - | NOT EXECUTED | IMPLEMENTED |
| 159 | Terapkan visual regression testing terhadap perubahan desain | P1* | Tangkapan layar pembanding dibuat | Perbandingan piksel otomatis belum menjadi gerbang | - | Pemeriksaan manual | PASSED (manual) | PARTIALLY IMPLEMENTED |
| 160 | Lakukan pemeriksaan merek dagang dan pengujian pengenalan logo | P1* | - | Butuh pemeriksaan merek di DJKI dan uji pengenalan logo | Pihak luar | - | BLOCKED | BLOCKED |
| 161 | Pengguna baru memahami fungsi Devanira dalam 5 detik (target uji) | P1* | - | Butuh pengguna nyata | Pihak luar | - | BLOCKED | BLOCKED |
| 162 | Targetkan penyelesaian pekerjaan sederhana pertama dalam 60 detik | P1* | Tugas lokal selesai dalam hitungan detik di tes otomatis | Belum diukur dengan pengguna nyata | - | npm run test:agent | PASSED | PARTIALLY IMPLEMENTED |
| 163 | Jangan mewajibkan pengguna memahami prompt engineering | P0* | Contoh dan chip siap klik | - | - | npm run test:agent | PASSED | IMPLEMENTED |
| 164 | Sediakan guided task berdasarkan profesi pengguna | P1* | Contoh per staf | Lihat butir 132 | Butir 132 | npm run test:agent | PASSED | PARTIALLY IMPLEMENTED |
| 165 | Sediakan simple mode dan advanced mode | P1* | Sederhana dan Lengkap | - | - | npm run test:agent | PASSED | IMPLEMENTED |
| 166 | Jangan tampilkan terlalu banyak pilihan AI model kepada pengguna awam | P1* | Pengguna memilih Hemat, Otomatis, atau Ahli; nama model hanya di Pengaturan | - | - | npm run test:agent | PASSED | IMPLEMENTED |
| 167 | Terapkan progressive disclosure untuk fitur kompleks | P1* | Pengaturan berisiko berada di bagian yang dibuka sendiri | - | - | npm run test:agent | PASSED | IMPLEMENTED |
| 168 | Sediakan undo untuk tindakan yang dapat dibatalkan | P1* | Batalkan untuk memori dan jadwal | Hapus proyek, agen, dan tugas permanen dengan konfirmasi | - | npm run test:agent | PASSED | PARTIALLY IMPLEMENTED |
| 169 | Jangan menghilangkan draft ketika koneksi internet terputus | P0* | Draf tetap ada saat luring | - | - | npm run e2e | PASSED | IMPLEMENTED |
| 170 | Pastikan pengguna mengetahui langkah pemulihan ketika terjadi error | P0* | Pesan error menyebut langkah berikutnya | - | - | npm run customers, npm run test:agent | PASSED | IMPLEMENTED |
| 171 | AI mampu memahami tujuan, bukan sekadar instruksi literal | P0* | Instruksi staf meminta tujuan yang jelas | Belum dinilai dengan model nyata | - | npm run eval (fixture) | PASSED | PARTIALLY IMPLEMENTED |
| 172 | AI mampu menentukan tool yang sesuai dengan pekerjaan | P0* | Aturan memilih alat lokal | Lihat butir 42 | Butir 42 | npm test | PASSED | PARTIALLY IMPLEMENTED |
| 173 | AI dapat memverifikasi hasil pekerjaannya sendiri | P0* | File hasil divalidasi; jawaban AI diperiksa aturan | AI belum memeriksa jawabannya sendiri | - | npm test | PASSED | PARTIALLY IMPLEMENTED |
| 174 | Gunakan model murah untuk pekerjaan sederhana | P0* | Sesuai | - | - | npm test | PASSED | IMPLEMENTED |
| 175 | Gunakan model reasoning untuk pekerjaan kompleks | P0* | Sesuai kalau model untuk tugas sulit dipilih | - | - | npm test | PASSED | IMPLEMENTED |
| 176 | AI mampu mendeteksi informasi yang belum terverifikasi | P0* | Tautan, harga, persen, dan kontak yang tidak ada di permintaan ditandai | Tidak menilai kebenaran | - | npm test | PASSED | IMPLEMENTED |
| 177 | Sediakan sumber informasi yang dapat diperiksa pengguna | P1* | - | Lihat butir 36 | Butir 36 | - | NOT EXECUTED | NOT IMPLEMENTED |
| 178 | Cegah AI mengarang sumber, tautan, dan hasil pekerjaan | P0* | Instruksi dan penanda pemeriksaan | Tidak bisa menjamin | - | npm test, npm run eval (fixture) | PASSED | PARTIALLY IMPLEMENTED |
| 179 | Buat benchmark internal untuk setiap kategori pekerjaan | P1* | Delapan kasus evaluasi | Tambah kasus dari pekerjaan nyata | - | npm run eval (fixture) | PASSED | PARTIALLY IMPLEMENTED |
| 180 | Lakukan regression evaluation setiap kali mengganti model AI | P1* | npm run eval -- --live siap dipakai | Belum dijalankan: butuh izin biaya | - | npm run eval (fixture) | PASSED | PARTIALLY IMPLEMENTED |
| 181 | Agent memiliki working memory untuk setiap task | P1* | Tugas menyimpan lampiran, sumber, dan hasil | Belum ada catatan kerja agen | - | npm test | PASSED | PARTIALLY IMPLEMENTED |
| 182 | Agent memiliki long-term memory yang dapat dikelola pengguna | P1* | Memori bisa dikelola | Belum dipakai AI | - | npm run test:agent | PASSED | PARTIALLY IMPLEMENTED |
| 183 | Pengguna dapat melihat, memperbaiki, dan menghapus memory | P1* | Lihat, ubah, hapus, batalkan | - | - | npm run test:agent | PASSED | IMPLEMENTED |
| 184 | Agent dapat melanjutkan pekerjaan setelah restart server | P0* | Tugas dilanjutkan setelah worker mati | - | - | npm test | PASSED | IMPLEMENTED |
| 185 | Agent menyimpan checkpoint setelah tahapan penting | P1* | Status disimpan di setiap tahap | Belum ada checkpoint isi untuk pekerjaan panjang | - | npm test | PASSED | PARTIALLY IMPLEMENTED |
| 186 | Agent meminta persetujuan hanya saat diperlukan | P0* | Konfirmasi hanya untuk penghapusan dan pengiriman suara | - | - | npm run customers | PASSED | IMPLEMENTED |
| 187 | Agent tidak boleh menjalankan tindakan di luar izin pengguna | P0* | AI tidak punya alat di luar menjawab teks | - | - | npm test | PASSED | IMPLEMENTED |
| 188 | Agent dapat melakukan recovery ketika tool gagal | P0* | Retry terbatas dan status gagal yang jelas | - | - | npm test | PASSED | IMPLEMENTED |
| 189 | Agent mempunyai batas biaya, waktu, dan jumlah iterasi | P0* | Batas biaya, 100 detik, dan jumlah percobaan | - | - | npm test | PASSED | IMPLEMENTED |
| 190 | Agent wajib memberikan hasil pekerjaan, bukan sekadar mengklaim selesai | P0* | Selesai hanya kalau file hasil lolos validasi | - | - | npm test | PASSED | IMPLEMENTED |
| 191 | Sinkronisasi task dan percakapan lintas perangkat | P1* | Lihat butir 26 | Lihat butir 26 | Butir 26 | npm run test:http | PASSED | PARTIALLY IMPLEMENTED |
| 192 | Dukung HP Android kelas entry-level | P1* | Lihat butir 30 | Lihat butir 30 | Butir 30 | Pemeriksaan manual | PASSED (manual) | PARTIALLY IMPLEMENTED |
| 193 | Optimalkan penggunaan RAM dan baterai aplikasi | P1* | Penghemat data menurunkan frekuensi pengecekan | Pemakaian RAM dan baterai belum diukur | - | - | NOT EXECUTED | NOT IMPLEMENTED |
| 194 | Buat layout adaptif khusus tablet dan foldable | P1* | Lihat butir 23 dan 24 | Lihat butir 23 dan 24 | Butir 23 | flutter test, npm run customers | PASSED | PARTIALLY IMPLEMENTED |
| 195 | Dukung keyboard shortcut pada desktop | P1* | /, Ctrl atau Cmd+K, Ctrl atau Cmd+Enter | - | - | npm run test:agent, npm run customers | PASSED | IMPLEMENTED |
| 196 | Dukung voice command dan screen reader | P1* | Dikte dan nama aksesibel | Perintah suara belum ada; lihat butir 124 | Butir 124 | npm run test:agent | PASSED | PARTIALLY IMPLEMENTED |
| 197 | Sediakan low-bandwidth mode | P1* | Penghemat data di Pengaturan | - | - | Pemeriksaan manual | PASSED (manual) | IMPLEMENTED |
| 198 | Sediakan offline drafts dan akses hasil yang telah disimpan | P1* | Draf luring | Hasil belum disimpan untuk dibaca luring | - | npm run e2e | PASSED | PARTIALLY IMPLEMENTED |
| 199 | Terapkan accessibility testing dengan target WCAG 2.2 AA | P0* | axe WCAG 2.2 AA di gerbang rilis | Audit manual belum dilakukan | - | npm run test:agent | PASSED | IMPLEMENTED |
| 200 | Batasi smartwatch pada interaksi singkat, notifikasi, dan approval | P2* | Kode jam hanya notifikasi dan status | Belum dibangun; approval belum ada | - | - | NOT EXECUTED | PARTIALLY IMPLEMENTED |
| 201 | Pisahkan web server, API, agent orchestrator, dan worker secara modular | P0* | Web dan worker terpisah | API menyatu dengan web, cukup untuk beban sekarang | - | npm test | PASSED | PARTIALLY IMPLEMENTED |
| 202 | Gunakan durable queue untuk pekerjaan asynchronous | P0* | Antrean tersimpan di PostgreSQL | - | - | npm test | PASSED | IMPLEMENTED |
| 203 | Terapkan horizontal scaling berdasarkan beban aktual | P2* | - | Tunggu beban nyata; worker sudah aman dijalankan lebih dari satu | - | - | NOT EXECUTED | DEFERRED WITH JUSTIFICATION |
| 204 | Gunakan CDN untuk distribusi static assets | P2* | - | Tunggu trafik nyata; aset sudah ber-hash | - | - | NOT EXECUTED | DEFERRED WITH JUSTIFICATION |
| 205 | Pisahkan object storage dari filesystem server aplikasi | P2* | File disimpan di PostgreSQL | Pindah ke object storage kalau data membesar | - | - | NOT EXECUTED | DEFERRED WITH JUSTIFICATION |
| 206 | Terapkan database connection pooling | P0* | Kolam koneksi postgres.js | - | - | npm run test:load | PASSED | IMPLEMENTED |
| 207 | Terapkan circuit breaker untuk setiap AI provider | P0* | Tiga kegagalan mengistirahatkan model lima menit | - | - | npm test | PASSED | IMPLEMENTED |
| 208 | Terapkan backpressure agar lonjakan task tidak membuat sistem mati | P0* | Antrean penuh menjawab 429 | - | - | npm test, npm run test:load | PASSED | IMPLEMENTED |
| 209 | Gunakan idempotency untuk mencegah pekerjaan dan pembayaran ganda | P0* | requestId dan ID panggilan unik | Pembayaran tidak ada | - | npm test, npm run test:http | PASSED | IMPLEMENTED |
| 210 | Uji disaster recovery sebelum ekspansi besar | P0* | Latihan pemulihan di database uji | Belum dilatih di server lain | - | restore-drill.sh | PASSED | PARTIALLY IMPLEMENTED |
| 211 | Terapkan least-privilege access pada setiap tool agent | P0* | Alat lokal tidak punya akses jaringan atau shell bebas | - | - | npm test | PASSED | IMPLEMENTED |
| 212 | Pisahkan data, memory, file, dan credentials setiap pengguna | P0* | Data dibatasi per pemilik | Satu pemilik per server | - | npm test | PASSED | PARTIALLY IMPLEMENTED |
| 213 | Gunakan sandbox terisolasi untuk menjalankan kode | P0* | Kode pengguna tidak dijalankan | Lihat butir 63 | Pihak luar | - | BLOCKED | BLOCKED |
| 214 | Terapkan mitigasi direct dan indirect prompt injection | P0* | Lihat butir 96 | Lihat butir 96 | Butir 96 | npm run eval (fixture) | PASSED | PARTIALLY IMPLEMENTED |
| 215 | Agent tidak boleh mengirim data sensitif tanpa izin | P0* | Memori tidak pernah dikirim; arsip hanya dengan izin | Belum ada penyaring data sensitif di teks permintaan | - | npm test | PASSED | PARTIALLY IMPLEMENTED |
| 216 | Sediakan spending limit untuk tindakan yang menggunakan uang | P0* | Lihat butir 119 | - | - | npm test | PASSED | IMPLEMENTED |
| 217 | Gunakan short-lived access tokens dan rotasi credentials | P1* | Sesi web 1 hari dan aplikasi 90 hari, bisa dicabut | Rotasi kunci Kilatin manual | - | npm test | PASSED | PARTIALLY IMPLEMENTED |
| 218 | Lakukan scanning malware pada file yang diunggah | P1* | File dibaca di perangkat, teks saja yang diunggah, isi divalidasi | Tidak ada pemindai malware karena file asli tidak disimpan | - | npm run test:agent | PASSED | PARTIALLY IMPLEMENTED |
| 219 | Terapkan data retention policy dan mekanisme penghapusan data | P0* | Lihat butir 93 | - | - | npm test, npm run test:agent | PASSED | IMPLEMENTED |
| 220 | Sediakan security incident response dan vulnerability disclosure program | P2* | docs/SECURITY.md berisi langkah insiden dan cara melapor | Belum pernah dilatih | - | - | NOT EXECUTED | PARTIALLY IMPLEMENTED |
| 221 | Hitung biaya aktual setiap task sampai selesai | P0* | Biaya per tugas, termasuk percobaan gagal yang ditahan | Biaya server per tugas belum dihitung | - | npm test | PASSED | PARTIALLY IMPLEMENTED |
| 222 | Pisahkan kredit AI text, image, video, dan computer use | P2* | Hanya AI teks yang berbiaya | Berlaku kalau gambar atau video ditambahkan | - | - | UNTESTABLE | NOT APPLICABLE |
| 223 | Sediakan paket gratis yang tidak menyebabkan biaya tak terkendali | P1* | Lihat butir 111 | Lihat butir 111 | Butir 111 | - | UNTESTABLE | NOT APPLICABLE |
| 224 | Tampilkan sisa kredit secara transparan | P0* | Sisa anggaran di Penggunaan | - | - | npm run test:agent | PASSED | IMPLEMENTED |
| 225 | Sediakan peringatan sebelum kredit habis | P0* | Peringatan di 50, 75, 90, dan 100 persen | - | - | npm run test:agent | PASSED | IMPLEMENTED |
| 226 | Sediakan batas pengeluaran harian dan bulanan | P0* | Batas harian dan bulanan | - | - | npm test | PASSED | IMPLEMENTED |
| 227 | Jangan memberikan fitur video unlimited tanpa pembatasan biaya | P0* | Video AI tidak tersedia | - | - | - | NOT EXECUTED | IMPLEMENTED |
| 228 | Hitung margin kontribusi per paket berlangganan | P1* | Model biaya di docs/COST-REPORT.md | Butuh harga dan pelanggan | - | - | NOT EXECUTED | DEFERRED WITH JUSTIFICATION |
| 229 | Sediakan harga regional jika unit economics memungkinkan | P2* | - | Butuh paket berbayar | - | - | NOT EXECUTED | DEFERRED WITH JUSTIFICATION |
| 230 | Deteksi penyalahgunaan free trial, referral, dan pembayaran | P2* | - | Butuh paket berbayar | - | - | NOT EXECUTED | DEFERRED WITH JUSTIFICATION |
| 231 | Sediakan feedback langsung pada setiap hasil pekerjaan AI | P1* | Membantu atau Kurang membantu pada jawaban staf | - | - | npm run customers | PASSED | IMPLEMENTED |
| 232 | Sediakan help center berdasarkan masalah pengguna | P1* | Tanya jawab berdasarkan masalah | - | - | npm run customers | PASSED | IMPLEMENTED |
| 233 | Buat AI support dengan jalur eskalasi ke manusia | P1* | - | Butuh orang atau kanal dukungan | - | - | NOT EXECUTED | NOT IMPLEMENTED |
| 234 | Ukur retention pengguna, bukan hanya jumlah pendaftaran | P1* | Tidak ada pelacak pengguna | Butuh persetujuan pengguna dan layanan publik | - | - | NOT EXECUTED | NOT IMPLEMENTED |
| 235 | Identifikasi alasan pengguna berhenti berlangganan | P3* | Tidak ada langganan | - | - | - | UNTESTABLE | NOT APPLICABLE |
| 236 | Sediakan public product roadmap | P1* | docs/ROADMAP.md di repo publik | Belum ada halaman web | - | - | NOT EXECUTED | PARTIALLY IMPLEMENTED |
| 237 | Buat template marketplace setelah kebutuhan pengguna terbukti | P2* | - | Tunggu bukti kebutuhan | - | - | NOT EXECUTED | DEFERRED WITH JUSTIFICATION |
| 238 | Sediakan sharing hasil pekerjaan yang menjaga privasi | P1* | Kartu rekap tanpa isi tugas; berbagi hanya dengan klik | - | - | npm test, npm run test:agent | PASSED | IMPLEMENTED |
| 239 | Gunakan feature flags untuk menguji fitur baru | P1* | AI, view, dan retensi dimatikan sampai dipilih | Tidak ada sistem flag umum | - | npm test | PASSED | PARTIALLY IMPLEMENTED |
| 240 | Libatkan pengguna nyata dalam usability testing setiap bulan | P1* | 100 pelanggan simulasi bukan pengguna nyata | Butuh peserta nyata | Pihak luar | npm run customers | PASSED | BLOCKED |
| 241 | Terapkan Playwright automation untuk website | P0* | Tiga rangkaian Playwright di gerbang rilis | Hanya Chromium | - | npm run test:agent, npm run e2e, npm run customers | PASSED | IMPLEMENTED |
| 242 | Terapkan mobile E2E testing pada Android dan iOS | P1* | 9 tes widget Flutter | Butuh emulator atau perangkat; iOS butuh Mac | Pihak luar | flutter test | PASSED | BLOCKED |
| 243 | Terapkan API contract testing | P0* | OpenAPI dibangun ulang dan dibandingkan | Bentuk respons belum dijelaskan rinci | - | npm run test:http | PASSED | IMPLEMENTED |
| 244 | Terapkan AI output evaluation, bukan hanya UI testing | P0* | Aturan evaluasi diuji luring | Baru delapan kasus, satu model, satu kali jalan | - | npm run eval (fixture) | PASSED | PARTIALLY IMPLEMENTED |
| 245 | Lakukan chaos testing pada worker dan provider | P1* | Tes worker mati, provider 503, dan provider diam | Belum ada uji mati paksa di server | - | npm test | PASSED | PARTIALLY IMPLEMENTED |
| 246 | Lakukan load, stress, spike, dan endurance testing | P1* | Uji beban singkat | Stress, spike, dan endurance belum dilakukan | - | npm run test:load | PASSED | PARTIALLY IMPLEMENTED |
| 247 | Sediakan staging environment yang terpisah dari production | P1* | Gerbang memakai database sementara | Butuh server atau subdomain staging | Pihak luar | - | BLOCKED | BLOCKED |
| 248 | Gunakan canary deployment dan automatic rollback | P2* | Deploy memeriksa kesehatan dan kembali otomatis | Canary butuh lebih dari satu instance | - | - | NOT EXECUTED | PARTIALLY IMPLEMENTED |
| 249 | Terapkan enterprise audit logs dan workspace permissions | P2* | Catatan aktivitas berantai | Hak akses menunggu butir 141 | Butir 141 | npm test | PASSED | PARTIALLY IMPLEMENTED |
| 250 | Jangan merilis fitur yang memiliki critical bug atau risiko kebocoran data | P0* | Gerbang rilis menolak rilis kalau satu pemeriksaan gagal | Penetration test independen belum ada | - | npm test, npm run test:agent | PASSED | PARTIALLY IMPLEMENTED |
