# SwishWMS

Sistem Manajemen Gudang (Warehouse Management System) untuk operasional gudang internal.

## Teknologi Utama

- **Framework**: Next.js 15 (App Router) + TypeScript
- **UI**: Tailwind CSS + komponen UI internal (bilingual `id`/`en`, mode gelap default)
- **Database**: PostgreSQL (Supabase) + Prisma ORM
- **Validasi & Keamanan**: Zod, Argon2id, sesi berbasis DB (HTTP-only cookie), RBAC & scope gudang, proteksi CSRF same-origin, idempotensi API (`Idempotency-Key`)
- **Pengujian**: Vitest (unit/integrasi) & Playwright (E2E)
- **CI/CD & Deployment**: GitHub Actions + Netlify

## Pengembangan Lokal

1. Salin `.env.example` menjadi `.env` dan sesuaikan `DATABASE_URL` serta `DIRECT_URL`.
2. Pasang dependensi:
   ```bash
   pnpm install
   ```
3. Jalankan migrasi & seed database:
   ```bash
   pnpm prisma:migrate:dev
   pnpm prisma:seed
   ```
4. Jalankan server pengembangan:
   ```bash
   pnpm dev
   ```

## Perintah Verifikasi

```bash
pnpm lint
pnpm typecheck
pnpm prisma:validate
pnpm test
pnpm build
pnpm test:e2e
```

## Manajemen Environment & Rahasia (Secrets)

Jangan pernah memasukkan file `.env` atau kredensial ke Git. Konfigurasikan variabel berikut secara terpisah di **Netlify Environment Variables** dan **GitHub Environment Secrets (`production`)**:

| Variabel | Lokasi | Keterangan |
| --- | --- | --- |
| `DATABASE_URL` | Netlify + GitHub | Pooled PostgreSQL connection string (Supabase PgBouncer) |
| `DIRECT_URL` | Netlify + GitHub | Direct PostgreSQL connection string untuk `prisma migrate deploy` |
| `APP_URL` | Netlify | URL publik aplikasi (contoh: `https://wms.perusahaan.co.id`) |
| `DEFAULT_TIMEZONE` | Netlify | `Asia/Jakarta` |
| `SESSION_INACTIVITY_HOURS` | Netlify (opsional) | Default `8` |
| `SESSION_MAX_LIFETIME_HOURS` | Netlify (opsional) | Default `24` |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `EMAIL_FROM` | Netlify | Kredensial SMTP (Brevo) untuk aktivasi akun & reset kata sandi |
| `NEXT_PUBLIC_SENTRY_DSN`, `NEXT_PUBLIC_SENTRY_ENVIRONMENT`, `SENTRY_DSN`, `SENTRY_ENVIRONMENT` | Netlify (opsional) | DSN & environment Sentry untuk pelacakan error produksi (kosongkan di dev untuk menonaktifkan) |

## Deployment Produksi & Migrasi Terkontrol

1. Setiap PR dan push ke `main` otomatis menjalankan `.github/workflows/ci.yml` (Lint, Typecheck, Prisma Validate, Migrate Deploy pada Postgres CI, Seed, Vitest, Next.js Build, dan Playwright E2E).
2. Sebelum merilis perubahan skema database ke produksi, jalankan workflow manual **Production Prisma Migration** (`.github/workflows/migrate-production.yml`) pada GitHub Environment `production` (memerlukan konfirmasi input `MIGRATE` dan persetujuan reviewer environment).
3. Netlify membangun aplikasi dari `netlify.toml` (`pnpm prisma:generate && pnpm build`) tanpa menjalankan migrasi destruktif saat build.

## Monitoring, Health Check & Logging

- **Liveness**: `GET /api/health` → mengembalikan `200 OK` dengan `{ status: "ok", service: "swish-wms", timestamp }`.
- **Readiness (Database)**: `GET /api/health?deep=true` → memverifikasi koneksi PostgreSQL (`SELECT 1`) dan mengembalikan `dbLatencyMs` (`503` jika database tidak terjangkau).
- **Logging & Korelasi**: Setiap respons API menyertakan header `X-Request-Id`. Error 5xx dicatat sebagai JSON terstruktur (`src/server/logging/logger.ts`) dengan redaksi otomatis pada field sensitif (`password`, `token`, `cookie`, `secret`, `authorization`, `smtp`).
- **Uptime Monitoring (UptimeRobot Free)**: Buat monitor HTTP(S) ke `https://<domain-anda>/api/health?deep=true` dengan interval 15–30 menit untuk memantau status aplikasi & PostgreSQL sekaligus mencegah auto-pause pada Supabase Free.
- **Error Tracking (Sentry Free)**: Terintegrasi melalui `@sentry/nextjs` (`src/instrumentation.ts`, `src/instrumentation-client.ts`, `src/app/global-error.tsx`, dan `handleApiRoute` untuk error 5xx). Cukup isi `NEXT_PUBLIC_SENTRY_DSN` (dan `SENTRY_DSN` / `SENTRY_ENVIRONMENT=production`) di Netlify Environment Variables untuk mengaktifkan pelaporan error otomatis dengan redaksi header/kredensial sensitif.

## Prosedur Backup & Pemulihan (Backup & Recovery)

1. **Backup Otomatis Harian (GitHub Actions Artifacts)**:
   - Workflow `.github/workflows/database-backup.yml` otomatis berjalan setiap 24 jam pukul **00:00 WIB** (`17:00 UTC`) pada branch `main` dan juga dapat dipicu manual via tombol **Run workflow** (dibatasi pada `refs/heads/main` dan GitHub Environment `production-backup`).
   - Menggunakan `pg_dump` (skema `public`, format custom terkompresi) dengan verifikasi integritas (`pg_restore --list`), enkripsi wajib AES-256-CBC PBKDF2 (`-iter 600000`), dan menyimpan artefak `.dump.enc` selama **14 hari**.
   - Konfigurasikan **GitHub Environment** `production-backup` (batasi deployment branch hanya ke `main`, tanpa required reviewers agar jadwal harian otomatis tetap berjalan) dan tambahkan kedua **Environment Secrets** wajib berikut:
     - `BACKUP_DATABASE_URL`: connection string PostgreSQL read-only khusus backup (Supabase Session Pooler / direct Postgres URL).
     - `BACKUP_ENCRYPTION_PASSPHRASE`: passphrase enkripsi kuat (wajib — workflow akan gagal jika kosong agar dump plaintext tidak pernah diunggah).
   - *(Opsional untuk skala produksi tinggi)*: Aktifkan Supabase Pro Daily Backups / Point-in-Time Recovery (PITR).
2. **Backup Manual Pra-Migrasi**:
   ```bash
   pg_dump "$DIRECT_URL" --schema=public --format=custom --compress=9 --no-owner --no-privileges --file="swishwms-$(date +%Y%m%d-%H%M).dump"
   ```
3. **Uji Pemulihan (Restoration Drill)** ke database staging secara berkala:
   - Unduh artefak `.dump.enc` terbaru dari tab **GitHub Actions → Daily Database Backup**.
   - Dekripsi file backup:
     ```bash
     openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 -in swishwms-YYYYMMDD-HHMMSS.dump.enc -out swishwms.dump
     ```
   - Jalankan restore ke database staging:
     ```bash
     pg_restore --clean --if-exists --no-owner --no-privileges --dbname="$STAGING_DIRECT_URL" swishwms.dump
     pnpm exec prisma migrate status
     ```
   Verifikasi integritas ledger setelah restore: periksa total `inventory_balances` dan `inventory_movements` serta akses `/api/health?deep=true`.

## Prosedur Tanggap Insiden (Incident Response)

Jika terjadi dugaan kebocoran kredensial, kompromi akun karyawan, atau anomali stok/audit:

1. **Kontainmen Akun Segera**:
   - Masuk sebagai `SYSTEM_ADMIN` → **Karyawan** → gunakan aksi **Cabut Semua Sesi** (`revoke-sessions`) atau **Nonaktifkan Karyawan** (`deactivate`) untuk segera memutus akses tanpa menghapus jejak audit.
   - Untuk pencabutan massal darurat di level database: jalankan `UPDATE sessions SET revoked_at = NOW() WHERE revoked_at IS NULL;` via Supabase SQL Editor.
2. **Rotasi Rahasia (Secret Rotation)**:
   - Rotasi kredensial yang terdampak di **Netlify Environment Variables** dan **GitHub Environments (`production`, `production-backup`)**: `DATABASE_URL`, `DIRECT_URL`, `BACKUP_DATABASE_URL`, `SMTP_PASS`, `SENTRY_AUTH_TOKEN`, dan `BACKUP_ENCRYPTION_PASSPHRASE`.
   - Picu redeploy Netlify setelah rotasi agar fungsi serverless memuat rahasia terbaru.
3. **Preservasi Forensik & Audit**:
   - Tabel `audit_logs` dan `inventory_movements` bersifat *append-only* (dilindungi trigger database `BEFORE UPDATE/DELETE/TRUNCATE`). Ekspor rentang waktu insiden dari `/admin/audit-logs` dan `/reports/movements` sebelum melakukan pemulihan data.
4. **Pemulihan & Verifikasi**:
   - Jika data terkorupsi, ikuti prosedur **Uji Pemulihan** di atas pada staging terlebih dahulu sebelum restore produksi, lalu verifikasi `GET /api/health?deep=true` dan kesesuaian saldo `inventory_balances`.

## Batasan yang Diketahui (Known Limitations)

- Transfer stok saat ini mendukung pemindahan antar-lokasi di dalam gudang yang sama (transfer antar-gudang dicadangkan untuk pengembangan berikutnya).
- Pemindaian barcode via kamera membutuhkan HTTPS (`Permissions-Policy: camera=(self)`); scanner USB/Bluetooth dan input manual selalu tersedia sebagai fallback.
- Ekspor laporan CSV mengekspor halaman data aktif pada filter yang dipilih.

## Daftar Uji Penerimaan Pengguna (UAT Checklist)

1. **Autentikasi & RBAC**: Login, aktivasi karyawan baru, reset kata sandi, pembatasan akses gudang, dan penolakan pengguna tanpa izin (`401`/`403`).
2. **Master Data**: Tambah/ubah gudang, lokasi (RECEIVING/STORAGE/STAGING/QUARANTINE/DISPATCH), produk, konversi UoM, barcode, pemasok, dan pelanggan.
3. **Inbound**: Buat & setujui PO (dengan SoD) → Daftar kedatangan → Penerimaan fisik → Laporkan & setujui/tolak selisih (verifikasi blokir GRN untuk selisih OPEN/REJECTED/EXCESS) → Konfirmasi GRN → Putaway ke rak penyimpanan.
4. **Outbound**: Buat & setujui SO (reservasi stok) → Buat DO & daftar picking → Picking ke STAGING → Cek & kemas dengan label paket → Dispatch & Surat Jalan (potong stok) → Catat Proof of Delivery (POD).
5. **Kontrol Inventaris**: Penyesuaian stok (approval SoD), stock opname & hitung ulang, transfer lokasi & perubahan status karantina/rusak, serta retur dengan inspeksi wajib.
6. **Laporan & Dashboard**: Verifikasi 5 laporan operasional, ekspor CSV, tampilan cetak (`Ctrl+P`), dan widget tugas tertunda di `/dashboard`.
