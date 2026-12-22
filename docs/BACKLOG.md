# Backlog

Dibuat dari [matriks 250 rekomendasi](TRACEABILITY.md). Butir selesai tidak dicantumkan.

## Batch berikutnya

1. Cara mencocokkan biaya yang masih ditahan dari aplikasi. Biaya itu tidak hilang saat bulan berganti, jadi lama-lama menghabiskan batas US$5. Lalu tambah kasus evaluasi dari pekerjaan nyata (B2).
2. Streaming jawaban, setelah Kilatin terbukti melaporkan pemakaian saat streaming (102).
3. Enkripsi kunci Kilatin di database dan cadangan di luar server (92, 95, 110).
4. Memori untuk AI dengan izin per ruang kerja, dan riwayat percakapan (31, 32, 182).
5. Hermes dengan pengukuran biaya per panggilan (33, 41, 42, 48).
6. Uji di ponsel Android dan pembaca layar sungguhan (21, 124, 242).

## P0 · PARTIALLY IMPLEMENTED

- **008** Tampilkan contoh pekerjaan nyata pada landing page. Sisa: Tampilkan contoh hasil di halaman publik
- **021** Optimalkan tampilan aplikasi Android. Sisa: Belum diuji di ponsel fisik atau emulator
- **022** Optimalkan tampilan aplikasi iPhone. Sisa: Butuh Mac, akun Apple, dan iPhone untuk membangun dan menguji
- **026** Sinkronkan percakapan dan task antarperangkat. Sisa: Tidak ada push langsung antarperangkat; daftar disegarkan saat halaman dibuka
- **030** Pastikan aplikasi nyaman pada perangkat berspesifikasi rendah. Sisa: Belum diuji di ponsel murah sungguhan
- **031** AI memahami konteks percakapan yang panjang. Sisa: Belum ada riwayat percakapan panjang atau ringkasan konteks
- **032** AI mengingat preferensi dengan persetujuan pengguna. Sisa: Memori belum dipakai AI; perlu izin per ruang kerja
- **033** AI dapat menyelesaikan tugas bertahap. Sisa: Bergantung pada orkestrasi Hermes
- **039** AI harus mengakui jika tidak mengetahui suatu informasi. Sisa: Baru satu kasus diuji dengan model nyata
- **042** Agent menggunakan tools sesuai kebutuhan pekerjaan. Sisa: Pemilihan alat oleh AI menunggu Hermes
- **047** Gunakan approval sebelum tindakan sensitif. Sisa: Mesin approval umum menunggu alat yang mengubah data luar
- **054** AI dapat membaca dan membuat PDF. Sisa: Pindaian (OCR) dan aksara Arab, Thai, India di PDF belum didukung
- **068** Sediakan code diff sebelum perubahan diterapkan. Sisa: Tidak ada penerapan otomatis, jadi tidak ada layar persetujuan
- **090** Sediakan execution logs dan failure notifications. Sisa: Notifikasi gagal ikut pengaturan push
- **092** Enkripsi data saat dikirim dan disimpan. Sisa: Database dan cadangan belum dienkripsi saat disimpan
- **094** Sediakan pengaturan penggunaan data untuk training AI. Sisa: Kebijakan Kilatin dan penyedia model belum dikonfirmasi
- **095** Simpan API key dengan secret management yang aman. Sisa: Kunci Kilatin tersimpan polos di database
- **096** Terapkan proteksi prompt injection. Sisa: Baru satu serangan diuji ke model nyata
- **097** Terapkan isolasi data antar-workspace. Sisa: Hanya ada satu ruang kerja per server
- **099** Buat Privacy Policy dan Terms of Service. Sisa: Perlu ditinjau ahli hukum
- **100** Lakukan security testing, dependency scanning, dan penetration testing berkala. Sisa: Penetration test independen belum dilakukan
- **109** Lakukan load testing secara bertahap. Sisa: Belum diuji di server Contabo
- **118** Tampilkan riwayat transaksi dan penggunaan kredit. Sisa: Tidak ada transaksi pembayaran
- **124** Pastikan kompatibilitas dengan screen reader. Sisa: Belum diuji dengan TalkBack, VoiceOver, atau NVDA
- **171** AI mampu memahami tujuan, bukan sekadar instruksi literal. Sisa: Belum dinilai dengan model nyata
- **172** AI mampu menentukan tool yang sesuai dengan pekerjaan. Sisa: Lihat butir 42
- **173** AI dapat memverifikasi hasil pekerjaannya sendiri. Sisa: AI belum memeriksa jawabannya sendiri
- **178** Cegah AI mengarang sumber, tautan, dan hasil pekerjaan. Sisa: Tidak bisa menjamin
- **201** Pisahkan web server, API, agent orchestrator, dan worker secara modular. Sisa: API menyatu dengan web, cukup untuk beban sekarang
- **210** Uji disaster recovery sebelum ekspansi besar. Sisa: Belum dilatih di server lain
- **212** Pisahkan data, memory, file, dan credentials setiap pengguna. Sisa: Satu pemilik per server
- **214** Terapkan mitigasi direct dan indirect prompt injection. Sisa: Lihat butir 96
- **215** Agent tidak boleh mengirim data sensitif tanpa izin. Sisa: Belum ada penyaring data sensitif di teks permintaan
- **221** Hitung biaya aktual setiap task sampai selesai. Sisa: Biaya server per tugas belum dihitung
- **244** Terapkan AI output evaluation, bukan hanya UI testing. Sisa: Baru delapan kasus, satu model, satu kali jalan
- **250** Jangan merilis fitur yang memiliki critical bug atau risiko kebocoran data. Sisa: Penetration test independen belum ada

## P0 · NOT IMPLEMENTED

- **036** AI dapat memberikan sumber untuk jawaban faktual. Sisa: Butuh riset web dan anggaran
- **041** Agent menyusun rencana berdasarkan tujuan pengguna. Sisa: Hermes: lihat blocker B1
- **102** Gunakan streaming response untuk jawaban AI. Sisa: Pastikan Kilatin melaporkan pemakaian saat streaming
- **143** Sediakan role-based access control. Sisa: Setelah butir 141

## P0 · BLOCKED

- **213** Gunakan sandbox terisolasi untuk menjalankan kode. Sisa: Lihat butir 63

## P1 · PARTIALLY IMPLEMENTED

- **023** Buat layout khusus iPad dan Android tablet. Sisa: Belum diuji di iPad fisik
- **024** Dukung perubahan ukuran layar pada HP foldable. Sisa: Belum diuji di perangkat lipat fisik
- **027** Sediakan notifikasi penyelesaian pekerjaan. Sisa: Butuh kunci VAPID dan Firebase pemilik; belum diuji di perangkat
- **038** Sediakan mode Quick, Smart, dan Deep Research. Sisa: Deep Research menunggu butir 37
- **040** AI dapat mempelajari gaya komunikasi melalui personalisasi. Sisa: Belum ada gaya per pengguna
- **051** AI dapat membuat dan mengedit dokumen Word. Sisa: Mengedit file Word asli sambil menjaga format belum ada
- **052** AI dapat membuat spreadsheet Excel dengan formula. Sisa: Baru rumus total
- **053** AI dapat membuat presentasi PowerPoint. Sisa: Belum ada template atau gambar
- **058** Sediakan AI meeting notes dan action items. Sisa: Belum ada rekaman atau transkrip rapat
- **059** Sediakan invoice dan proposal generator. Sisa: Nomor invoice dan pajak otomatis belum ada; belum diuji dengan model nyata
- **060** Sediakan CV, cover letter, dan job application assistant. Sisa: Belum ada pelacak lamaran
- **061** Sediakan AI coding agent. Sisa: Tidak membuka repo dan tidak menjalankan kode
- **064** AI dapat membuat website dengan live preview. Sisa: Kode situs dari AI belum ditampilkan
- **065** AI dapat melakukan code review. Sisa: Belum terhubung ke pull request
- **066** AI dapat membuat unit test dan automation test. Sisa: Tes tidak dijalankan
- **067** AI dapat membantu debugging error. Sisa: Kode tidak dijalankan
- **078** Sediakan generator thumbnail dan poster. Sisa: Ukuran thumbnail khusus belum ada
- **081** Sediakan recurring task harian, mingguan, dan bulanan. Sisa: Bulanan belum ada
- **088** Sediakan custom tools dan dukungan MCP. Sisa: Alat MCP untuk pengguna belum ada
- **089** Sediakan workflow template siap digunakan. Sisa: Belum ada pustaka template
- **128** Sediakan pengaturan mata uang dan zona waktu. Sisa: Mata uang antarmuka tetap dolar
- **130** Sediakan voice input dan text-to-speech. Sisa: Pembacaan hasil dengan suara belum ada
- **132** Buat template berdasarkan profesi pengguna. Sisa: Belum ada paket per profesi
- **140** Optimalkan SEO website dan ASO aplikasi. Sisa: Sitemap dan ASO setelah ada halaman publik
- **147** Sediakan admin dashboard untuk penggunaan AI. Sisa: Tidak ada pengguna lain untuk dikelola
- **159** Terapkan visual regression testing terhadap perubahan desain. Sisa: Perbandingan piksel otomatis belum menjadi gerbang
- **162** Targetkan penyelesaian pekerjaan sederhana pertama dalam 60 detik. Sisa: Belum diukur dengan pengguna nyata
- **164** Sediakan guided task berdasarkan profesi pengguna. Sisa: Lihat butir 132
- **168** Sediakan undo untuk tindakan yang dapat dibatalkan. Sisa: Hapus proyek, agen, dan tugas permanen dengan konfirmasi
- **179** Buat benchmark internal untuk setiap kategori pekerjaan. Sisa: Tambah kasus dari pekerjaan nyata
- **180** Lakukan regression evaluation setiap kali mengganti model AI. Sisa: Belum dijalankan: butuh izin biaya
- **181** Agent memiliki working memory untuk setiap task. Sisa: Belum ada catatan kerja agen
- **182** Agent memiliki long-term memory yang dapat dikelola pengguna. Sisa: Belum dipakai AI
- **185** Agent menyimpan checkpoint setelah tahapan penting. Sisa: Belum ada checkpoint isi untuk pekerjaan panjang
- **191** Sinkronisasi task dan percakapan lintas perangkat. Sisa: Lihat butir 26
- **192** Dukung HP Android kelas entry-level. Sisa: Lihat butir 30
- **194** Buat layout adaptif khusus tablet dan foldable. Sisa: Lihat butir 23 dan 24
- **196** Dukung voice command dan screen reader. Sisa: Perintah suara belum ada; lihat butir 124
- **198** Sediakan offline drafts dan akses hasil yang telah disimpan. Sisa: Hasil belum disimpan untuk dibaca luring
- **217** Gunakan short-lived access tokens dan rotasi credentials. Sisa: Rotasi kunci Kilatin manual
- **218** Lakukan scanning malware pada file yang diunggah. Sisa: Tidak ada pemindai malware karena file asli tidak disimpan
- **236** Sediakan public product roadmap. Sisa: Belum ada halaman web
- **239** Gunakan feature flags untuk menguji fitur baru. Sisa: Tidak ada sistem flag umum
- **245** Lakukan chaos testing pada worker dan provider. Sisa: Belum ada uji mati paksa di server
- **246** Lakukan load, stress, spike, dan endurance testing. Sisa: Stress, spike, dan endurance belum dilakukan

## P1 · NOT IMPLEMENTED

- **009** Sediakan video demo produk berdurasi 30–60 detik. Sisa: Rekam alur nyata 30-60 detik setelah versi ini berjalan di server
- **037** AI mampu melakukan web research. Sisa: Butuh API pencarian berbayar atau alat Hermes yang terukur
- **048** Agent membagi pekerjaan menjadi beberapa subtugas. Sisa: Menunggu Hermes
- **071** Sediakan AI image generator. Sisa: Butuh model gambar dan izin biaya
- **073** Sediakan image editor. Sisa: Mulai dari potong dan ubah ukuran di browser
- **074** Sediakan background remover. Sisa: Model lokal di browser perlu diukur ukurannya
- **076** Sediakan automatic subtitle generator. Sisa: Butuh pengenal suara
- **079** Sediakan brand kit untuk logo, font, dan warna. Sisa: Simpan logo dan warna, lalu pakai di poster
- **083** Sediakan webhook trigger. Sisa: Butuh token per webhook dan batas laju
- **122** Tambahkan bahasa lain berdasarkan permintaan pengguna. Sisa: Tunggu permintaan
- **138** Buat landing page khusus developer, kreator, UMKM, dan pekerja kantoran. Sisa: Butuh keputusan pemasaran
- **141** Sediakan personal dan team workspace. Sisa: Butuh akun multi-pengguna: fase besar
- **142** Sediakan shared project dan shared files. Sisa: Setelah butir 141
- **145** Sediakan approval workflow untuk tim. Sisa: Setelah butir 141
- **177** Sediakan sumber informasi yang dapat diperiksa pengguna. Sisa: Lihat butir 36
- **193** Optimalkan penggunaan RAM dan baterai aplikasi. Sisa: Pemakaian RAM dan baterai belum diukur
- **233** Buat AI support dengan jalur eskalasi ke manusia. Sisa: Butuh orang atau kanal dukungan
- **234** Ukur retention pengguna, bukan hanya jumlah pendaftaran. Sisa: Butuh persetujuan pengguna dan layanan publik

## P1 · BLOCKED

- **055** Integrasi Google Drive dan Google Docs. Sisa: Butuh OAuth Google milik Anda dan verifikasi aplikasi
- **056** Integrasi Gmail dan Outlook. Sisa: Butuh OAuth Google dan Microsoft
- **057** Integrasi kalender dengan approval untuk perubahan jadwal. Sisa: Butuh OAuth dan mesin approval
- **062** Integrasi GitHub dan GitLab. Sisa: Butuh GitHub App atau OAuth milik Anda
- **063** Sediakan terminal dalam sandbox terisolasi. Sisa: Butuh host sandbox terisolasi; tidak aman di VPS bersama
- **084** Integrasi Telegram Bot. Sisa: Butuh token bot milik Anda
- **085** Integrasi Slack dan Discord. Sisa: Butuh aplikasi Slack dan Discord milik Anda
- **112** Sediakan paket bulanan dan tahunan. Sisa: Butuh keputusan bisnis, akun pembayaran, dan multi-pengguna
- **114** Sediakan top-up kredit tambahan. Sisa: Lihat butir 112
- **115** Dukung QRIS dan virtual account untuk Indonesia. Sisa: Butuh merchant gateway Indonesia
- **116** Dukung pembayaran internasional. Sisa: Butuh merchant internasional
- **117** Integrasikan billing App Store dan Google Play sesuai aturan platform. Sisa: Butuh akun Apple dan Google Play
- **139** Tampilkan studi kasus dan testimoni pelanggan asli. Sisa: Butuh pelanggan nyata; tidak boleh dikarang
- **160** Lakukan pemeriksaan merek dagang dan pengujian pengenalan logo. Sisa: Butuh pemeriksaan merek di DJKI dan uji pengenalan logo
- **161** Pengguna baru memahami fungsi Devanira dalam 5 detik (target uji). Sisa: Butuh pengguna nyata
- **240** Libatkan pengguna nyata dalam usability testing setiap bulan. Sisa: Butuh peserta nyata
- **242** Terapkan mobile E2E testing pada Android dan iOS. Sisa: Butuh emulator atau perangkat; iOS butuh Mac
- **247** Sediakan staging environment yang terpisah dari production. Sisa: Butuh server atau subdomain staging

## P2 · PARTIALLY IMPLEMENTED

- **028** Buat aplikasi Windows dan macOS jika kebutuhan terbukti. Sisa: Belum dibangun; tunggu kebutuhan
- **029** Dukung Apple Watch dan Wear OS untuk notifikasi serta approval. Sisa: Belum dibangun; approval dari jam belum ada
- **075** Sediakan AI voice-over generator. Sisa: Suara Indonesia butuh mesin atau layanan lain
- **146** Sediakan enterprise knowledge base dengan RAG. Sisa: Belum ada embedding atau hak akses
- **150** Sediakan API, SDK, dan developer portal untuk ekosistem Devanira. Sisa: SDK dan portal belum ada
- **200** Batasi smartwatch pada interaksi singkat, notifikasi, dan approval. Sisa: Belum dibangun; approval belum ada
- **220** Sediakan security incident response dan vulnerability disclosure program. Sisa: Belum pernah dilatih
- **248** Gunakan canary deployment dan automatic rollback. Sisa: Canary butuh lebih dari satu instance
- **249** Terapkan enterprise audit logs dan workspace permissions. Sisa: Hak akses menunggu butir 141

## P2 · NOT IMPLEMENTED

- **020** Sediakan dashboard yang dapat dipersonalisasi. Sisa: Tunggu bukti kebutuhan
- **050** Sediakan agent khusus yang bekerja sama dalam satu proyek. Sisa: Setelah butir 41 dan 48
- **070** AI membantu deployment dengan persetujuan pengguna. Sisa: Setelah butir 62 dan 63
- **082** Sediakan visual workflow builder. Sisa: Tunggu bukti kebutuhan
- **144** Sediakan collaborative document editing. Sisa: Setelah butir 141

## P2 · BLOCKED

- **080** Sediakan content calendar serta publishing dengan approval. Sisa: Butuh API media sosial dan approval
- **086** Integrasi WhatsApp melalui API resmi. Sisa: API resmi butuh akun Meta Business dan biaya
