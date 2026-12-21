# Panduan deploy backend dan website

Mau menyiapkan semuanya dari HP dengan satu perintah? Lihat [PANDUAN-HP.md](PANDUAN-HP.md). Panduan di bawah ini adalah versi manualnya.

Panduan ini untuk satu VPS Ubuntu 24.04 (misalnya Contabo) dengan domain sendiri. Website dan API berjalan di proses Next.js yang sama. Worker berjalan sebagai proses terpisah. Keduanya memakai PostgreSQL di server yang sama.

Ganti `devanira.example.com` dengan domain Anda di setiap langkah.

## 1. Siapkan server (sekali saja)

```bash
sudo apt update && sudo apt upgrade -y
sudo apt install -y git curl nginx certbot python3-certbot-nginx postgresql \
  ffmpeg fonts-dejavu-core ufw
# Node.js 24
curl -fsSL https://deb.nodesource.com/setup_24.x | sudo -E bash -
sudo apt install -y nodejs
node -v   # harus v24.x
```

Firewall: buka SSH, HTTP, dan HTTPS saja.

```bash
sudo ufw allow OpenSSH && sudo ufw allow 'Nginx Full' && sudo ufw enable
```

Arahkan DNS domain (record A) ke IP VPS sebelum langkah 5.

## 2. Akun dan folder

```bash
sudo useradd --system --no-create-home --shell /usr/sbin/nologin devanira-web
sudo useradd --system --no-create-home --shell /usr/sbin/nologin devanira-worker
sudo mkdir -p /srv/devanira/releases /etc/devanira
sudo chown "$USER" /srv/devanira /srv/devanira/releases
```

## 3. Database

```bash
DBPASS=$(openssl rand -hex 24)
sudo -u postgres psql -c "CREATE ROLE devanira LOGIN PASSWORD '$DBPASS';"
sudo -u postgres createdb -O devanira devanira
echo "Simpan sandi ini di pengelola sandi: $DBPASS"
# Izinkan login dengan sandi ke database ini lewat socket Unix
HBA=$(sudo -u postgres psql -tAc 'show hba_file')
sudo sed -i '0,/^local/s//local devanira devanira scram-sha-256\n&/' "$HBA"
sudo systemctl reload postgresql
```

Tabel dibuat otomatis saat web atau worker pertama kali berjalan.

## 4. File rahasia

Buat kunci pemilik. Ini "kunci ruang kerja" untuk masuk dari web dan aplikasi Android. Simpan di pengelola sandi.

```bash
openssl rand -base64 48
```

`/etc/devanira/web.env`:

```bash
DATABASE_URL=postgres://devanira:SANDI_DB@/devanira?host=/var/run/postgresql
APP_ORIGIN=https://devanira.example.com
OWNER_KEY=KUNCI_PEMILIK
DEVANIRA_TIMEZONE=Asia/Jakarta
# Opsional, untuk notifikasi Web Push: hasil npm run push:keys
VAPID_PUBLIC_KEY=
VAPID_SUBJECT=mailto:anda@domain-anda
```

`/etc/devanira/worker.env`:

```bash
DATABASE_URL=postgres://devanira:SANDI_DB@/devanira?host=/var/run/postgresql
DEVANIRA_TIMEZONE=Asia/Jakarta
# Opsional: Web Push (kunci privat hanya di sini)
VAPID_PUBLIC_KEY=
VAPID_PRIVATE_KEY=
VAPID_SUBJECT=mailto:anda@domain-anda
# Opsional: push native Android (lihat DEPLOYMENT.md, Native push)
FCM_PROJECT_ID=
FCM_CLIENT_EMAIL=
FCM_PRIVATE_KEY=
# Opsional: AI Kilatin. Biarkan kosong sampai checklist COST-REPORT.md selesai.
KILATIN_ENABLED=
KILATIN_API_KEY=
KILATIN_PRICES=
```

Kunci aksesnya:

```bash
sudo chown root:devanira-web /etc/devanira/web.env
sudo chown root:devanira-worker /etc/devanira/worker.env
sudo chmod 640 /etc/devanira/*.env
```

Jangan pernah menyalakan `DEVANIRA_LOCAL` di server.

## 5. HTTPS dan nginx

Ambil sertifikat dulu, selagi konfigurasi bawaan nginx masih aktif:

```bash
sudo certbot certonly --nginx -d DOMAIN_ANDA
```

Lalu ambil salinan repo dan pasang konfigurasi Devanira:

```bash
git clone https://github.com/okta0marcelino-sketch/Devanira.git ~/devanira-ops
sudo cp ~/devanira-ops/ops/nginx-devanira.conf /etc/nginx/sites-available/devanira
sudo sed -i 's/devanira.example.com/DOMAIN_ANDA/g' /etc/nginx/sites-available/devanira
sudo ln -s /etc/nginx/sites-available/devanira /etc/nginx/sites-enabled/
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t && sudo systemctl reload nginx
```

Certbot memperbarui sertifikat secara otomatis.

## 6. Deploy pertama

```bash
sudo cp ~/devanira-ops/ops/devanira-web.service ~/devanira-ops/ops/devanira-worker.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable devanira-web devanira-worker
DEVANIRA_DOMAIN=DOMAIN_ANDA ~/devanira-ops/ops/deploy.sh main
```

Skrip itu melakukan langkah berikut:
1. Clone `main` ke folder rilis baru dan build.
2. Pindahkan `/srv/devanira/current` ke rilis tersebut.
3. Restart web dan worker.
4. Cek situsnya. Kalau gagal, otomatis kembali ke rilis sebelumnya.

Buka `https://DOMAIN_ANDA`, lalu masuk dengan kunci pemilik.

## 7. Update berikutnya

```bash
cd ~/devanira-ops && git pull
DEVANIRA_DOMAIN=DOMAIN_ANDA ops/deploy.sh main
```

Untuk rollback manual, arahkan `current` ke folder lama di `/srv/devanira/releases/` lalu restart:

```bash
ln -sfn /srv/devanira/releases/FOLDER_LAMA /srv/devanira/current
sudo systemctl restart devanira-web devanira-worker
```

## 8. Menyalakan fitur yang keluar dari server

Worker default-nya hanya bisa bicara ke database (`RestrictAddressFamilies=AF_UNIX`). Kalau Anda menyalakan Web Push, FCM, atau AI Kilatin:

1. Di `/etc/systemd/system/devanira-worker.service`, ubah baris itu menjadi `RestrictAddressFamilies=AF_UNIX AF_INET AF_INET6`.
2. Isi variabelnya di `worker.env`, lalu jalankan `sudo systemctl daemon-reload && sudo systemctl restart devanira-worker`.
3. Kalau memungkinkan, batasi lalu lintas keluar worker hanya ke host yang diperlukan:
   - `api.kilatin.store` untuk AI;
   - `fcm.googleapis.com` dan `oauth2.googleapis.com` untuk FCM;
   - `web.push.apple.com`, `fcm.googleapis.com`, dan `updates.push.services.mozilla.com` untuk Web Push.

## 9. Cadangan dan pemantauan

```bash
# Cadangan harian ke folder terenkripsi di luar folder aplikasi
sudo mkdir -p /var/backups/devanira && sudo chown postgres /var/backups/devanira
echo '15 2 * * * postgres PGDATABASE=devanira BACKUP_DIR=/var/backups/devanira /srv/devanira/current/ops/backup.sh' | sudo tee /etc/cron.d/devanira-backup
# Log
journalctl -u devanira-web -u devanira-worker -f
```

Salin cadangan ke lokasi lain secara berkala dan uji pemulihannya (`pg_restore`) ke database percobaan.

## 10. Menghubungkan aplikasi Android

Pasang APK, buka **Pengaturan**, lalu isi alamat `https://DOMAIN_ANDA` dan kunci pemilik. Aplikasi hanya mau terhubung lewat HTTPS.
