# Memasang Prospectra dan menghapus Devanira

Panduan ini untuk server Ubuntu yang juga menjalankan aplikasi lain. Semua
perintah bisa diketik di konsol VNC yang tidak mengenal tombol Shift. Jalankan
satu baris, tunggu selesai, baru baris berikutnya.

## Sebelum mulai

1. Kode ini harus sudah ada di cabang `main`.
2. Buat record DNS **A**, misalnya `prospectra.kilatin.store`, ke alamat IP server. Tunggu 5–10 menit.
3. Prospectra butuh sekitar 1,2 GB memori yang tersedia dan 6 GB disk. Pemasang memeriksa ini lebih dulu.

## 1. Ambil kode baru

```sh
cd /root/devanira-ops
git pull
```

Devanira yang sedang berjalan belum berubah.

## 2. Lihat apa yang akan dihapus

```sh
bash ops/remove-devanira.sh
```

Perintah ini **hanya menampilkan daftar**. Yang masuk daftar hanya milik Devanira:

- layanan `devanira-web` dan `devanira-worker`, folder `/srv/devanira`, `/etc/devanira`, `/opt/devanira`, `/root/devanira-ops`
- database dan role PostgreSQL `devanira`
- situs nginx dan sertifikat `devanira.kilatin.store`, jadwal cadangan, akun sistemnya

nginx, PostgreSQL, Docker, dan semua aplikasi lain tetap ada. Jadwal penghapusan
Virtual Office AI juga tetap ada selama masih menunggu.

## 3. Hapus Devanira

```sh
bash ops/remove-devanira.sh hapus
```

Skrip membuat cadangan terakhir di `/root/devanira-cadangan-terakhir`, memeriksanya,
lalu menghapus. Bila cadangan gagal atau nginx sudah bermasalah, tidak ada yang dihapus.

Bila cadangan juga tidak diperlukan (tidak bisa dibatalkan):

```sh
bash /root/devanira-ops/ops/remove-devanira.sh hapus tanpa-cadangan
```

Setelah itu hapus record DNS `devanira.kilatin.store`, dan copot aplikasi Devanira dari ponsel.

## 4. Pasang Prospectra

Skrip sebelumnya meletakkan pemasang di `/root`:

```sh
cd /root
bash install-prospectra.sh prospectra.kilatin.store
```

Butuh 5–10 menit. Di akhir muncul alamat, email, dan sandi pemilik platform, yang
juga tersimpan di `/root/prospectra-admin.txt`. Masuk, ganti sandi lewat "Lupa sandi"
setelah email akun aktif, lalu salin `/etc/prospectra/prospectra.env` ke tempat aman.

Ingin memasang Prospectra **sebelum** menghapus Devanira? Bisa, keduanya tidak
berbagi apa pun. Lakukan langkah 1, lalu:

```sh
bash /root/devanira-ops/ops/install.sh prospectra.kilatin.store
```

## Memperbarui

```sh
bash /srv/prospectra/ops/deploy.sh
```

Skrip mencadangkan database, membangun versi baru, menjalankan migrasi, dan
memeriksa database, antrean, Redis, dan worker. Bila versi baru tidak menjawab,
versi lama dijalankan lagi.

## Mengubah pengaturan

```sh
nano /etc/prospectra/prospectra.env
bash /srv/prospectra/ops/deploy.sh
```

Arti setiap baris ada di [ENVIRONMENT.md](ENVIRONMENT.md). Kunci API biasanya berisi huruf
besar atau garis bawah, jadi pakai aplikasi SSH (misalnya Termius) untuk langkah ini, bukan konsol VNC.

## Menghapus Prospectra

```sh
bash /srv/prospectra/ops/remove-prospectra.sh
bash /srv/prospectra/ops/remove-prospectra.sh hapus
```

Baris pertama hanya menampilkan daftar. Cadangan dan berkas pengaturan tetap disimpan.

## Aplikasi Android dan Wear OS

```sh
cd native
./gradlew :androidApp:bundleRelease :wearApp:bundleRelease \
  -Pprospectra.origin=https://prospectra.kilatin.store \
  -Pprospectra.keystore=/path/rilis.jks -Pprospectra.keystorePassword=… -Pprospectra.keyAlias=…
```

Ponsel dan jam harus memakai kunci yang sama. Simpan kunci di luar repositori: tanpa
kunci itu aplikasi yang sudah terbit tidak bisa diperbarui.

## Aplikasi iPhone, iPad, dan Apple Watch

Butuh Mac dengan Xcode dan akun Apple Developer. Kodenya **belum pernah dibangun atau
dijalankan**, hanya diperiksa penulisannya.

```sh
brew install xcodegen
cd native/iosApp && xcodegen generate && open Prospectra.xcodeproj
```

Isi `DEVELOPMENT_TEAM` dan `PROSPECTRA_ORIGIN` di `project.yml` lebih dulu.

## Daftar periksa toko aplikasi

- [ ] Akun Google Play Console dan Apple Developer
- [ ] Kunci rilis dibuat dan dicadangkan
- [ ] Uji di ponsel, tablet, dan jam sungguhan
- [ ] Halaman `/privacy` dilengkapi identitas badan usaha dan ditinjau
- [ ] Akun uji untuk peninjau toko, dengan ruang kerja demo
- [ ] Formulir keamanan data (Play) dan label privasi (App Store)
- [ ] Hapus akun sudah ada di aplikasi (syarat kedua toko)
- [ ] Produk langganan di toko bila berlangganan akan dijual di dalam aplikasi
