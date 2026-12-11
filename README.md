# SwishWMS

Sistem Manajemen Gudang (Warehouse Management System) untuk operasional gudang internal.

## Teknologi Utama

- **Framework**: Next.js 15 (App Router) + TypeScript
- **UI**: Tailwind CSS + komponen UI internal (bilingual `id`/`en`, mode gelap default)
- **Database**: PostgreSQL (Supabase) + Prisma ORM
- **Validasi & Keamanan**: Zod, Argon2id, sesi berbasis DB (HTTP-only cookie), RBAC & scope gudang, proteksi CSRF same-origin, idempotensi API (`Idempotency-Key`)
- **Pengujian**: Vitest (unit/integrasi) & Playwright (E2E)
- **CI/CD & Deployment**: GitHub Actions + Render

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

Jangan pernah memasukkan file `.env` atau kredensial ke Git. Konfigurasikan variabel berikut secara terpisah di **Render Environment Variables** dan **GitHub Environment Secrets (`production`)**:

| Variabel | Lokasi | Keterangan |
| --- | --- | --- |
| `DATABASE_URL` | Render + GitHub | Pooled PostgreSQL connection string (Supabase PgBouncer) |
| `DIRECT_URL` | Render + GitHub | Direct PostgreSQL connection string untuk `prisma migrate deploy` |
| `APP_URL` | Render | URL publik aplikasi (contoh: `https://swish-wms.onrender.com`) |
| `DEFAULT_TIMEZONE` | Render | `Asia/Jakarta` |
| `SESSION_INACTIVITY_HOURS` | Render (opsional) | Default `8` |
| `SESSION_MAX_LIFETIME_HOURS` | Render (opsional) | Default `24` |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `EMAIL_FROM` | Render | Kredensial SMTP (Brevo) untuk aktivasi akun & reset kata sandi |

## Deployment Produksi & Migrasi Terkontrol

1. Setiap PR dan push ke `main` otomatis menjalankan `.github/workflows/ci.yml` (Lint, Typecheck, Prisma Validate, Migrate Deploy pada Postgres CI, Seed, Vitest, Next.js Build, dan Playwright E2E).
2. Sebelum merilis perubahan skema database ke produksi, jalankan workflow manual **Production Prisma Migration** (`.github/workflows/migrate-production.yml`) pada GitHub Environment `production` (memerlukan konfirmasi input `MIGRATE` dan persetujuan reviewer environment).
3. Render membangun aplikasi dari `render.yaml` (`pnpm install --frozen-lockfile && pnpm build` dan `pnpm start`, region Singapore) tanpa menjalankan migrasi destruktif saat build.

## Monitoring, Health Check & Logging

- **Liveness**: `GET /api/health` → mengembalikan `200 OK` dengan `{ status: "ok", service: "swish-wms", timestamp }`.
- **Readiness (Database)**: `GET /api/health?deep=true` → memverifikasi koneksi PostgreSQL (`SELECT 1`) dan mengembalikan `dbLatencyMs` (`503` jika database tidak terjangkau).
- **Logging & Korelasi**: Setiap respons API menyertakan header `X-Request-Id`. Error 5xx dicatat sebagai JSON terstruktur (`src/server/logging/logger.ts`) dengan redaksi otomatis pada field sensitif (`password`, `token`, `cookie`, `secret`, `authorization`, `smtp`).

## Prosedur Backup & Pemulihan (Backup & Recovery)

1. **Backup Otomatis**: Aktifkan Supabase Daily Backups / Point-in-Time Recovery (PITR) pada proyek produksi.
2. **Backup Manual Pra-Migrasi**:
   ```bash
   pg_dump "$DIRECT_URL" --format=custom --no-owner --no-privileges --file="swishwms-$(date +%Y%m%d-%H%M).dump"
   ```
3. **Uji Pemulihan (Restoration Drill)** ke database staging secara berkala:
   ```bash
   pg_restore --clean --if-exists --no-owner --no-privileges --dbname="$STAGING_DIRECT_URL" swishwms-YYYYMMDD-HHMM.dump
   pnpm exec prisma migrate status
   ```
   Verifikasi integritas ledger setelah restore: periksa total `inventory_balances` dan `inventory_movements` serta akses `/api/health?deep=true`.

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
