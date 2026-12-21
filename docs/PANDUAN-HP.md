# Menyiapkan server Devanira sepenuhnya dari HP

Panduan ini untuk HP Android. Semua langkah bisa dikerjakan lewat browser HP dan aplikasi terminal. Setelah langkah 6 selesai, website dan aplikasi Android langsung bisa dipakai.

## Yang perlu disiapkan

- **VPS** dengan Ubuntu 24.04 (atau 22.04). Minimal 2 vCPU dan 2 GB RAM. 4 GB lebih nyaman.
- **Domain atau subdomain**, misalnya `devanira.domainanda.com`.
- **Email aktif**, untuk sertifikat HTTPS gratis dari Let's Encrypt.

## Langkah 1 · Sewa VPS (browser HP)

1. Pesan VPS di penyedia mana saja (Contabo, IDCloudHost, Biznet Gio, DigitalOcean, dan lain-lain). Pilih sistem operasi **Ubuntu 24.04**.
2. Setelah aktif, catat **alamat IP** dan **sandi root** dari email atau panel penyedia.

## Langkah 2 · Arahkan domain ke VPS (browser HP)

1. Buka panel DNS tempat domain Anda terdaftar.
2. Tambah record berikut:

   | Tipe | Nama | Nilai |
   |---|---|---|
   | A | `devanira` | alamat IP VPS |

3. Tunggu 5–30 menit. Cek di browser lewat `https://dnschecker.org`: masukkan `devanira.domainanda.com`, tipe A. Lanjutkan setelah sebagian besar lokasi menampilkan IP VPS Anda.

## Langkah 3 · Pasang aplikasi terminal di HP

Pilih salah satu:

- **Termux** (disarankan). Unduh dari F-Droid (`f-droid.org`) atau dari halaman rilis resmi Termux di GitHub. Setelah terbuka, ketik:
  ```
  pkg update -y && pkg install -y openssh
  ```
- **JuiceSSH** dari Play Store, kalau lebih suka tampilan dengan tombol.

Tips mengetik di HP:
- Tempel teks dengan menekan lama layar Termux, lalu pilih **Paste**.
- Salin perintah dari panduan ini per blok supaya tidak salah ketik.

## Langkah 4 · Masuk ke VPS

Di Termux:

```
ssh root@IP_VPS
```

Jawab `yes` saat ditanya, lalu masukkan sandi root. Sandi memang tidak terlihat saat diketik. Kalau diminta mengganti sandi, buat sandi baru yang kuat dan simpan.

Pasang `tmux` supaya instalasi tetap berjalan walaupun layar HP mati atau sinyal putus:

```
apt update && apt install -y tmux && tmux
```

## Langkah 5 · Jalankan installer (satu perintah)

Ganti domain dan email, lalu tempel kedua baris ini:

```
curl -fsSL https://raw.githubusercontent.com/okta0marcelino-sketch/Devanira/main/ops/install.sh -o install.sh
bash install.sh devanira.domainanda.com emailanda@gmail.com
```

Prosesnya sekitar 15–25 menit dan menampilkan langkah 1/9 sampai 9/9:

1. Cek DNS.
2. Pasang paket.
3. Firewall.
4. Akun layanan.
5. Database.
6. Sertifikat HTTPS.
7. Konfigurasi.
8. Build dan jalankan Devanira.
9. Cadangan harian.

Kalau koneksi terputus, masuk lagi dengan `ssh root@IP_VPS`, lalu ketik `tmux attach` untuk melihat proses yang masih berjalan.

Installer aman dijalankan ulang. Sandi dan data yang sudah dibuat tidak akan ditimpa.

## Alternatif langkah 3–5 · Memakai bVNC Free

Cara ini memakai konsol VNC dari penyedia VPS, misalnya Contabo. Layar yang muncul adalah konsol teks server, bukan desktop. Kalau penyedia Anda tidak menyediakan VNC, pakai Termux.

1. **Ambil data VNC di panel penyedia.** Di Contabo, buka daftar VPS dan cari informasi VNC: IP, port, dan sandi VNC. Kalau sandi VNC belum ada, buat dulu di panel tersebut.
2. **Buat koneksi di bVNC Free.**
   - Ketuk ikon tambah.
   - Pilih tipe **Basic VNC**.
   - Isi IP dan port VNC (bukan IP SSH kalau berbeda) dan sandi VNC.
   - Simpan, lalu ketuk **Connect**.
3. **Login.** Kalau layar hitam, ketuk layar atau tekan Enter lewat keyboard bVNC. Di `login:` ketik `root`, lalu masukkan sandi root. Sandi tidak terlihat saat diketik.
4. **Jalankan installer.** Tempel biasanya tidak berfungsi di konsol VNC, jadi ketik perintahnya. Versi terpendeknya (huruf besar dan kecil harus persis):
   ```
   apt update && apt install -y git
   git clone https://github.com/okta0marcelino-sketch/Devanira d
   bash d/ops/install.sh devanira.domainanda.com emailanda@gmail.com
   ```
   Tidak perlu `tmux`. Konsol VNC tetap berjalan di server walau bVNC ditutup. Sambungkan lagi untuk melihat hasilnya.
5. **Ambil kunci ruang kerja.** Lanjutkan ke langkah 6. Kunci tidak bisa disalin dari konsol VNC, jadi tulis atau foto layarnya, lalu simpan di pengelola sandi.

Email boleh dilewati kalau tanda `@` tidak bisa diketik. Sertifikat HTTPS tetap dibuat dan diperpanjang otomatis, hanya tanpa email pemberitahuan:

```
bash d/ops/install.sh devanira.domainanda.com
```

Tips bVNC:
- Kalau `@`, `|` atau `~` muncul sebagai karakter lain, coba keyboard Gboard. Bisa juga dari menu bVNC: **Input mode** atau **Keyboard layout**, pilih layout US.
- Perbesar layar dengan dua jari supaya teks terbaca.
- Konsol VNC penyedia biasanya **tidak terenkripsi**. Pakai hanya untuk pemasangan. Setelah selesai, ganti sandi root dengan `passwd` dari koneksi yang aman, atau matikan VNC di panel. Untuk sehari-hari, Termux atau JuiceSSH lebih aman karena memakai SSH yang terenkripsi.

## Langkah 6 · Ambil kunci ruang kerja

Setelah muncul **Selesai**, ketik:

```
cat /root/devanira-credentials.txt
```

Tekan lama untuk menyalin **Kunci ruang kerja**, lalu simpan di pengelola sandi (Google Password Manager, Bitwarden, dan sejenisnya). Setelah tersimpan, hapus filenya:

```
rm /root/devanira-credentials.txt
```

## Langkah 7 · Coba websitenya

1. Buka `https://devanira.domainanda.com` di Chrome HP.
2. Masukkan kunci ruang kerja.
3. Pasang sebagai aplikasi lewat menu **⋮ › Tambahkan ke layar utama** atau **Instal aplikasi**.

## Langkah 8 · Hubungkan aplikasi Android

1. Pasang `Devanira-0.1.0.apk`. Izinkan "Instal aplikasi tidak dikenal" untuk aplikasi yang membuka file itu.
2. Buka Devanira, lalu pilih tab **Pengaturan**.
3. Isi **Alamat HTTPS** dengan `https://devanira.domainanda.com`. Tulis tanpa garis miring di akhir.
4. Isi **Kunci ruang kerja**, lalu ketuk **Hubungkan**.

## Update ke versi terbaru

```
ssh root@IP_VPS
cd /root/devanira-ops && git pull && DEVANIRA_DOMAIN=devanira.domainanda.com ops/deploy.sh main
```

Kalau versi baru gagal dibuka, skrip otomatis kembali ke versi sebelumnya.

## Server tidak bisa resolve (`Temporary failure resolving`)

Artinya server tidak bisa menerjemahkan nama situs ke alamat IP. Cek dulu internetnya:

```
cd ~
ping -c 2 1.1.1.1
ping -c 2 github.com
```

- **Ping 1.1.1.1 berhasil, tapi ping github.com gagal:** DNS server bermasalah. Perbaiki dengan:
  ```
  mkdir -p /etc/systemd/resolved.conf.d
  printf '[Resolve]\nDNS=1.1.1.1 8.8.8.8\n' > /etc/systemd/resolved.conf.d/dns.conf
  systemctl restart systemd-resolved
  ping -c 2 github.com
  ```
- **Ping 1.1.1.1 juga gagal:** server tidak terhubung ke internet. Restart VPS dari panel penyedia. Kalau masih gagal, hubungi support penyedia.

Kalau muncul `getcwd() failed`, folder tempat Anda berada sudah dihapus. Ketik `cd ~` lalu ulangi perintahnya.

## Server yang sudah berisi aplikasi lain

Installer menolak berjalan kalau server sudah menjalankan aplikasi lain (situs nginx lain, Node.js selain versi 24, atau port lain yang terbuka). Untuk server seperti itu, pakai **mode berdampingan**:

```
bash d/ops/install.sh devanira.domainanda.com --coexist
```

Mode ini:
- memasang Node.js 24 khusus Devanira di `/opt/devanira/node`, sehingga Node.js sistem dan aplikasi PM2 tidak berubah;
- memakai port lokal yang masih kosong, mulai dari 3100;
- tidak menjalankan `apt upgrade`, tidak mengubah firewall, dan tidak menyentuh situs nginx lain.

### Mengganti Virtual Office AI secara otomatis

Tambahkan tanggalnya. Pada pukul 00:05 WIB di tanggal itu, layanan `virtual-office-app`, foldernya, container atau proses PM2 bernamanya, dan situs nginx-nya dihapus **tanpa cadangan**. Devanira tetap berjalan.

```
bash d/ops/install.sh devanira.domainanda.com --coexist --replace-vo=2026-12-24
```

Untuk melihat dulu apa saja yang akan dihapus, tanpa menghapus apa pun:

```
devanira-cutover-virtual-office --dry-run
```

Cek jadwalnya dengan `systemctl list-timers devanira-cutover.timer`. Batalkan dengan `systemctl disable --now devanira-cutover.timer`. Log tersimpan di `/var/log/devanira-cutover.log`.

Kalau server mati saat jadwal tiba, penghapusan dijalankan begitu server menyala lagi.

## Kalau ada masalah

| Pesan atau gejala | Penyebab dan solusi |
|---|---|
| `belum punya record A` atau `mengarah ke ...` | DNS belum benar atau belum menyebar. Periksa langkah 2, tunggu, lalu jalankan ulang perintah `bash install.sh ...`. |
| Gagal di langkah 6/9 (sertifikat) | Port 80 tertutup di firewall penyedia VPS, atau DNS belum menyebar. Buka port 80 dan 443 di panel penyedia, lalu ulangi. |
| Website menampilkan **502** | Lihat log dengan `journalctl -u devanira-web -n 50`. Coba `systemctl restart devanira-web`. |
| Tugas tidak pernah selesai | Lihat log dengan `journalctl -u devanira-worker -n 50`. Coba `systemctl restart devanira-worker`. |
| Aplikasi bilang "Periksa server, koneksi, dan kunci" | Pastikan alamat diawali `https://`, tanpa `/` di akhir, dan kuncinya sama persis. |
| Lupa kunci ruang kerja | Lihat dengan `grep OWNER_KEY /etc/devanira/web.env`. |

Untuk menyalakan AI Kilatin dan notifikasi push nanti, lihat bagian 8 di [PANDUAN-DEPLOY.md](PANDUAN-DEPLOY.md).
