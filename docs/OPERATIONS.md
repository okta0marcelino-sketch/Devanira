# Menjalankan Prospectra sehari-hari

## Apakah semuanya sehat?

`https://DOMAIN/v1/health/ready` menjawab 200 bila database, antrean, Redis, dan worker
hidup, dan 503 bila salah satu mati. Pasang pemantau gratis (misalnya UptimeRobot) ke
alamat itu. `/v1/metrics` memberi angka antrean dan biaya untuk pemilik platform.

```sh
cd /srv/prospectra
docker compose ls
docker stats prospectra-api-1 prospectra-worker-1 prospectra-web-1 prospectra-db-1 prospectra-redis-1
```

Log: `docker logs prospectra-api-1` atau `docker logs prospectra-worker-1`.

## Berhenti darurat

- Satu ruang kerja: tombol **Hentikan semua** di Beranda ponsel, di Pengaturan, atau di jam.
- Seluruh platform: halaman Admin. Agen berhenti dan pesan yang belum berangkat ditarik.

Dari jam hanya bisa menghentikan. Menjalankan lagi harus dari ponsel atau web.

## Cadangan

Setiap hari pukul 02.17 waktu server, 14 terbaru disimpan di `/var/backups/prospectra`.
Setiap cadangan diperiksa bisa dibaca. Salin berkala ke luar server bersama
`/etc/prospectra/prospectra.env`; tanpa `PROSPECTRA_DATA_KEY`, sandi email yang
tersimpan tidak bisa dibuka.

```sh
bash /srv/prospectra/ops/backup.sh
bash /srv/prospectra/ops/restore.sh
bash /srv/prospectra/ops/restore.sh pulihkan
```

Baris kedua menguji cadangan terbaru di database sementara; lakukan setiap bulan.
Baris ketiga benar-benar memulihkan. Database sebelumnya disimpan sebagai
`prospectra_before`, dan pesan yang sedang menunggu tidak dikirim ulang.

## Jadwal kerja pemilik

| Kapan | Apa |
| --- | --- |
| Harian | Admin: antrean, pekerjaan gagal, biaya AI, laporan penyalahgunaan |
| Mingguan | Contoh sumber dan balasan yang salah dikelompokkan |
| Bulanan | Kebijakan negara yang akan kedaluwarsa, uji pemulihan, pembaruan |

## Bila terjadi sesuatu

| Gejala | Lakukan |
| --- | --- |
| `worker: false` | `docker restart prospectra-worker-1`. Pekerjaan ada di PostgreSQL dan dilanjutkan sendiri |
| `queue: false` | Ada pekerjaan tertunda lebih dari 10 menit. Lihat log worker |
| Pesan "hasil tidak jelas" | Periksa server email, lalu jawab di Kampanye. Prospectra tidak mengirim ulang sendiri |
| Dugaan kebocoran | Hentikan platform, ganti `PROSPECTRA_SECRET` (semua orang keluar), ganti kunci penyedia, baca log audit |
| Pembaruan gagal | `deploy.sh` sudah kembali ke versi lama. Baca pesan terakhirnya |

## Biaya

Semua berjalan di server yang sudah ada: lima kontainer dengan batas total sekitar 2,3 GB
memori; dalam uji menganggur terpakai sekitar 540 MB. AI mati sampai kuncinya diisi, dan
tanpa AI draf tetap dibuat dari templat. `PROSPECTRA_AI_GLOBAL_MONTHLY` adalah batas keras
untuk seluruh platform, dan setiap paket punya batasnya sendiri.
