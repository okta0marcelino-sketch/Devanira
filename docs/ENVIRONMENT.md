# Pengaturan server

Berkas `/etc/prospectra/prospectra.env`, hanya bisa dibaca root. Setelah mengubahnya jalankan
`bash /srv/prospectra/ops/deploy.sh`. Yang kosong berarti fiturnya mati, dan layar mengatakannya.

| Nama | Arti |
| --- | --- |
| `WEB_PORT`, `API_PORT` | Port lokal 3200 dan 3201, hanya di `127.0.0.1` |
| `DB_OWNER_PASSWORD`, `DB_APP_PASSWORD` | Dibuat acak oleh pemasang |
| `PROSPECTRA_ORIGIN` | Alamat lengkap dengan `https://` |
| `PROSPECTRA_SECRET` | Tanda tangan tautan. Menggantinya mengeluarkan semua orang |
| `PROSPECTRA_DATA_KEY` | Membuka sandi email yang tersimpan. **Cadangkan. Jangan diganti** |
| `PROSPECTRA_SIGNUP_OPEN` | `true` bila siapa pun boleh mendaftar |
| `PROSPECTRA_OUTBOUND_LIVE` | Saklar pertama dari tujuh untuk email sungguhan. Biarkan `false` |
| `PROSPECTRA_MAIL_*` | Server SMTP untuk email akun: konfirmasi, lupa sandi, undangan |
| `PROSPECTRA_AI_ENABLED`, `_AI_KEY`, `_AI_MODEL` | Biarkan kosong dan atur AI Kilatin di halaman **Platform**. Bila kuncinya diisi di sini, berkas ini yang berlaku dan harga di bawah wajib diisi |
| `PROSPECTRA_AI_BACKUP_MODEL` | Dipakai bila model utama tidak menjawab |
| `PROSPECTRA_AI_INPUT_PRICE`, `_OUTPUT_PRICE` | Harga dalam sepersejuta dolar per sejuta token. US$0,50 ditulis `500000`. Wajib supaya batas biaya bekerja |
| `PROSPECTRA_AI_GLOBAL_MONTHLY` | Batas AI seluruh platform per bulan; `20000000` berarti US$20 |
| `PROSPECTRA_SEARCH_BRAVE_KEY` | Pencarian perusahaan di web. Biarkan kosong dan atur di halaman **Platform**, termasuk batas pencarian per bulan |
| `PROSPECTRA_OVERPASS_URL` | Data usaha OpenStreetMap |
| `PROSPECTRA_GOOGLE_CLIENT_IDS`, `_APPLE_CLIENT_IDS` | Masuk dengan Google/Apple. API siap, tombolnya belum ada |
| `PROSPECTRA_WEBHOOK_EMAIL_SECRET` | Laporan pentalan dan keluhan dari penyedia email |
| `PROSPECTRA_STRIPE_*`, `_APPLE_*`, `_PLAY_*` | Pembayaran. Lihat [BILLING.md](BILLING.md) |
| `PROSPECTRA_FCM_SERVICE_ACCOUNT` | Notifikasi seketika. Tanpa ini aplikasi Android memeriksa tiap ±15 menit |

Tanpa penyedia pencarian, perusahaan bisa ditambah dengan mengetik atau menempel daftar; agen
tetap meneliti situsnya. Mode demo selalu tersedia.
