# 100 pelanggan simulasi untuk v1.0

**Ini bukan pelanggan sungguhan.** Mereka adalah 100 persona uji, masing-masing dengan perangkat, kebutuhan dan satu harapan yang diperiksa di browser sungguhan. Perangkatnya ditiru oleh Chromium, jadi Safari di iPhone dan iPad, lipatan fisik dan sentuhan tangan belum teruji. Aplikasi Android (APK) juga tidak ikut dalam uji ini.

| | Puas | Kecewa |
|---|---|---|
| Kunjungan pertama, sebelum perbaikan | 53 | 47 |
| Setelah 47 masukan dibangun | 100 | 0 |

Para pelanggan dijalankan lewat server MCP di `customers/mcp.ts`, dengan alat `list_customers`, `visit`, `visit_many` dan `feedback`. Jalankan `npm run customers` pada ruang kerja uji yang AI-nya mati. Mereka hanya mau mengunjungi komputer sendiri (localhost) dan menolak datang kalau AI menyala, supaya tidak mengeluarkan biaya.

## 47 masukan yang menjadi fitur

| # | Pelanggan | Perangkat | Harapan | Masalah pada kunjungan pertama | Fitur di v1.0 |
|---|---|---|---|---|---|
| 2 | Bagas | iPhone 15 | Layar terpakai penuh sampai area poni | Area poni tidak dipakai | Tampilan memakai layar penuh sampai area poni |
| 3 | Citra | iPhone 15 | Layar tidak membesar sendiri saat saya mengetik | Huruf isian di home di bawah 16px: SELECT | Semua isian minimal 16px |
| 5 | Eka | iPhone 15 | Dibuka dari layar utama terasa seperti aplikasi, tanpa bilah Safari | Mode aplikasi iPhone belum diatur | Mode aplikasi iPhone |
| 6 | Fajar | iPhone SE | Ada petunjuk cara memasang di iPhone | Tidak ada petunjuk pemasangan di iPhone | Petunjuk pasang khusus iPhone dan iPad |
| 9 | Intan | iPhone 15 | Hasil bisa langsung dikirim ke WhatsApp | Tidak ada tombol kirim ke WhatsApp | Tombol Kirim ke WhatsApp |
| 10 | Joko | iPhone Pro Max | Teks hasil bisa dibagikan lewat menu Bagikan iPhone | Teks hasil tidak bisa dibagikan langsung | Tombol Bagikan untuk teks |
| 11 | Kartika | iPhone 15 | Checklist bisa dicentang dan tetap tercentang besok | Checklist hanya gambar, tidak bisa dicentang | Checklist bisa dicentang, tersimpan di perangkat |
| 13 | Maya | iPhone 15 | Huruf bisa diperbesar karena mata saya sudah tua | Ukuran huruf tidak bisa diatur | Pengaturan ukuran huruf |
| 14 | Nanda | iPhone Pro Max | Bisa bicara ke staf, tidak perlu mengetik | Staf tidak punya tombol dikte | Dikte di setiap staf |
| 16 | Putri | iPad Pro lanskap | Daftar tugas dan hasilnya tampil berdampingan | Hasil tidak tampil di samping daftar | Daftar dan hasil berdampingan |
| 17 | Qori | iPad mini | Kantor memakai dua kolom, bukan satu kolom panjang | Kartu staf hanya satu kolom | Kantor dua kolom |
| 18 | Rizky | iPad Pro lanskap | Ctrl/Cmd+Enter mengirim permintaan ke staf | Pintasan tidak mengirim apa pun | Ctrl atau Cmd+Enter mengirim |
| 19 | Sari | iPad Pro lanskap | Tekan / untuk langsung menulis | Kursor tidak pindah ke kotak tulis | Pintasan / untuk menulis |
| 20 | Teguh | iPad mini | Hasil cetak bersih tanpa menu dan tombol | header ikut tercetak | Tata letak cetak |
| 26 | Adi | iPad mini | Tekan lama ikon untuk pintasan Kantor dan tugas baru | Ikon belum punya pintasan | Pintasan di ikon aplikasi |
| 28 | Candra | Android besar | Ikon tidak terpotong di Android | Ikon bisa terpotong bentuk ikon Android | Ikon khusus bentuk Android |
| 29 | Dewi | Android besar | Bilah atas HP mengikuti warna aplikasi | Warna bilah atas tidak mengikuti mode terang dan gelap | Warna bilah atas untuk terang dan gelap |
| 31 | Fitri | Android besar | Ada tombol Pasang aplikasi | Tidak ada tombol pasang aplikasi | Tombol Pasang aplikasi |
| 32 | Galih | Android kecil | Diberi tahu saat internet saya putus | Tidak ada tanda sedang offline | Tanda sedang offline |
| 35 | Jihan | Android besar | Saring tugas yang perlu ditinjau | Tugas tidak bisa disaring menurut status | Saringan status |
| 36 | Krisna | Android besar | Saring tugas per staf | Tugas tidak bisa disaring menurut staf | Saringan staf |
| 38 | Miko | Android besar | Tabel bisa ditempel ke Excel atau Google Sheets | Tabel tidak bisa disalin | Tombol Salin tabel |
| 39 | Nisa | Android kecil | Contoh permintaan tinggal ketuk untuk tiap staf | Tidak ada contoh siap pakai | Contoh permintaan per staf |
| 40 | Oscar | Android besar | Tahu berapa karakter lagi yang boleh saya tulis | Tidak ada penghitung karakter | Penghitung karakter |
| 44 | Tono | Android besar | Aplikasi langsung berbahasa Indonesia | Pertama kali dibuka berbahasa Inggris | Bahasa mengikuti perangkat |
| 46 | Vera | HP lipat terbuka | Layar dalam menampilkan daftar dan hasil sekaligus | Hasil tidak tampil di samping daftar | Daftar dan hasil berdampingan di layar dalam |
| 52 | Bima | HP lipat tertutup | Pengaturan panjang punya daftar isi | Harus menggulir jauh untuk mencari pengaturan | Daftar isi Pengaturan |
| 55 | Elsa | Tablet Android | Kantor memanfaatkan lebar tablet | Kartu staf hanya satu kolom | Kantor dua kolom di tablet |
| 58 | Haris | Tablet Android | Hasil terakhir ada di beranda | Harus membuka Tugas untuk melihat hasil terakhir | Hasil terakhir di beranda |
| 59 | Indah | Tablet Android lanskap | Tandai tugas penting sebagai favorit | Tidak ada favorit | Favorit, sama di semua perangkat |
| 60 | Jaka | Tablet Android | Favorit bisa ditampilkan sendiri | Favorit tidak bisa disaring | Saringan Favorit |
| 61 | Kiki | Tablet Android | Ulangi permintaan yang sama tanpa mengetik lagi | Tidak ada tombol ulangi | Tombol Ulangi |
| 63 | Made | Laptop | Nama tab browser menunjukkan halamannya | Judul tab tetap "Devanira · Letsngoffice" | Judul tab per halaman |
| 64 | Nyoman | Laptop | Bisa melompati menu dengan keyboard | Tidak ada tautan lompat ke isi | Tautan lompat ke isi |
| 68 | Sinta | Laptop | Ctrl+K langsung ke pencarian | Ctrl+K tidak membuka pencarian | Ctrl atau Cmd+K untuk mencari |
| 69 | Tama | Laptop | Menu samping yang saya sembunyikan tetap tersembunyi | Pilihan menu samping lupa setelah dimuat ulang | Menu samping mengingat pilihan |
| 72 | Widya | Laptop | Tautan yang sudah tidak ada dijelaskan | Hanya muncul pesan gagal yang umum | Penjelasan tugas tidak ditemukan |
| 73 | Yusuf | Laptop | Seret file langsung ke kotak tulis | File tidak bisa diseret | Seret file ke kotak tulis |
| 75 | Aldi | Laptop | Tahu staf mana yang paling banyak memakai biaya | Biaya per staf tidak terlihat | Biaya AI per staf |
| 76 | Bunga | Laptop | Batas biaya terlihat sebelum meminta staf | Batas biaya tidak disebut di Kantor | Batas biaya di Kantor |
| 83 | Irfan | Komputer | Semua staf terlihat tanpa menggulir | Kartu staf hanya satu kolom | Kantor beberapa kolom di monitor |
| 85 | Kevin | Komputer | Ada jawaban untuk pertanyaan umum | Bantuan belum punya tanya jawab | Pertanyaan umum di Bantuan |
| 86 | Lestari | Komputer | Dipandu langkah pertama saat baru mulai | Tidak ada panduan langkah pertama | Panduan Mulai dari sini |
| 87 | Mahesa | Komputer | Tahu versi yang sedang dipakai | Nomor versi tidak terlihat | Nomor versi di Pengaturan |
| 89 | Oktavia | Komputer | Simpan hasil sebagai PDF | Tidak ada tombol cetak atau PDF | Tombol Cetak / PDF |
| 90 | Pandu | Komputer | Setiap halaman punya satu judul utama | Halaman usage punya 2 judul utama | Satu judul utama per halaman |
| 100 | Melati | Android besar | Waktu tugas mudah dipahami, misalnya 5 menit yang lalu | Hanya tanggal lengkap, harus dihitung sendiri | Waktu relatif, misalnya 5 menit yang lalu |

## 53 harapan yang sudah terpenuhi sejak awal

Tetap diperiksa di setiap rilis supaya tidak rusak lagi.

| # | Pelanggan | Perangkat | Harapan |
|---|---|---|---|
| 1 | Ayu | iPhone SE | Semua halaman pas di iPhone kecil, tanpa digeser ke samping |
| 4 | Dimas | iPhone Pro Max | Ikon aplikasi bagus di layar utama iPhone |
| 7 | Gita | iPhone Pro Max | Menu bawah tidak tertutup garis gestur iPhone |
| 8 | Hendra | iPhone SE | Tombol kirim mudah ditekan jempol |
| 12 | Lukman | iPhone SE | Mode gelap mengikuti iPhone saya |
| 15 | Oki | iPad mini | Menu mudah dijangkau di iPad tegak |
| 21 | Umi | iPad mini | Tulisan tidak hilang saat iPad diputar |
| 22 | Vino | iPad layar terbagi | Tetap rapi saat berbagi layar dengan aplikasi lain |
| 23 | Wulan | iPad mini | Pratinjau website cukup besar untuk dinilai |
| 24 | Yoga | iPad mini | Tombol salin terlihat tanpa mouse |
| 25 | Zahra | iPad Pro lanskap | Boleh dipakai tegak atau mendatar |
| 27 | Bella | Android kecil | Semua halaman pas di HP murah saya |
| 30 | Edo | Android kecil | Tombol kembali HP membawa saya ke daftar tugas |
| 33 | Hana | Android kecil | Tulisan saya tidak hilang kalau aplikasi tertutup |
| 34 | Ilham | Android kecil | Internet lambat tetap menunjukkan sedang memuat |
| 37 | Lia | Android kecil | Salin jawaban dengan sekali ketuk |
| 41 | Prita | Android kecil | Kartu rekap mingguan jadi dalam satu ketukan |
| 42 | Raka | Android besar | Jelas apakah notifikasi menyala atau tidak |
| 43 | Santi | Android kecil | Menu bawah mudah ditekan |
| 45 | Uli | HP lipat tertutup | Rapi di layar depan yang sempit |
| 47 | Wahyu | HP lipat tertutup | Tugas tetap terbuka saat HP saya buka lipatannya |
| 48 | Xena | HP lipat tertutup | Tulisan ke staf tidak hilang saat dilipat |
| 49 | Yanto | HP lipat setengah | Kotak tulis langsung terlihat saat HP setengah dilipat |
| 50 | Zaki | HP lipat terbuka | Menu tetap ada di layar dalam |
| 51 | Anisa | HP lipat tertutup | Laci menu pas di layar depan |
| 53 | Cinta | HP lipat tertutup | Tabel digeser sendiri, bukan seluruh halaman |
| 54 | Danu | HP lipat tertutup | Tombol paling bawah tidak tertutup menu |
| 56 | Farhan | Tablet Android lanskap | Menu samping selalu terlihat saat mendatar |
| 57 | Gina | Tablet Android | Baris teks tidak terlalu panjang untuk dibaca |
| 62 | Laras | Tablet Android | Tetap rapi di semua halaman tablet |
| 65 | Omar | Laptop | Terlihat jelas tombol mana yang sedang dipilih |
| 66 | Priska | Laptop | Enter mengirim tugas, Shift+Enter membuat baris baru |
| 67 | Rangga | Laptop zoom 200% | Esc menutup menu |
| 70 | Utari | Laptop | Hasil bisa diunduh sebagai file |
| 71 | Vicky | Laptop | Tautan tugas bisa dibuka langsung di tab baru |
| 74 | Zulfa | Laptop | Dijelaskan kalau jenis file tidak didukung |
| 77 | Chandra | Laptop | Biaya tiap tugas terlihat |
| 78 | Diah | Laptop | Tugas yang tertahan bisa dicoba lagi |
| 79 | Erik | Laptop | Ditanya dulu sebelum sesuatu dihapus |
| 80 | Febi | Laptop | Semua data saya bisa diunduh |
| 81 | Gusti | Komputer | Isi tidak melar di monitor besar |
| 82 | Hesti | Laptop zoom 200% | Tetap bisa dipakai saat diperbesar 200% |
| 84 | Juwita | Komputer | Status server terlihat di Pengaturan |
| 88 | Nadia | Komputer | Kesehatan server bisa dipantau alat lain |
| 91 | Ratih | Android besar | Tidak ada animasi karena saya mudah pusing |
| 92 | Surya | iPhone 15 | Pembaca layar mengumumkan perubahan status tugas |
| 93 | Tiara | Android besar | Tampilan kanan ke kiri tetap rapi |
| 94 | Untung | Laptop | Semua isian punya nama untuk pembaca layar |
| 95 | Vania | Tablet Android | Semua gambar punya keterangan |
| 96 | Wisnu | Komputer | Tidak ada kesalahan tersembunyi di halaman |
| 97 | Yulia | Laptop | Data saya tidak dikirim ke situs lain |
| 98 | Zidan | Komputer | Aplikasi tidak bisa disisipkan di situs penipu |
| 99 | Arif | iPad mini | Teks tetap jelas dibaca di mode gelap |
