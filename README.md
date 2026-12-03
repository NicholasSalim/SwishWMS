# SwishWMS

Sistem Manajemen Gudang (Warehouse Management System) untuk operasional gudang internal.

## Teknologi Utama

- **Framework**: Next.js (App Router) + TypeScript
- **UI**: Tailwind CSS + shadcn/ui
- **Database**: PostgreSQL + Prisma ORM
- **Validasi**: Zod
- **Pengujian**: Vitest (unit/integrasi) & Playwright (E2E)
- **CI/CD & Deployment**: GitHub Actions + Netlify

## Pengembangan Lokal

1. Salin `.env.example` menjadi `.env` dan sesuaikan `DATABASE_URL` serta `DIRECT_URL`.
2. Pasang dependensi:
   ```bash
   pnpm install
   ```
3. Jalankan migrasi database:
   ```bash
   pnpm prisma:migrate:dev
   ```
4. Jalankan server pengembangan:
   ```bash
   pnpm dev
   ```

## Perintah Pemeriksaan

```bash
pnpm lint
pnpm typecheck
pnpm prisma:validate
pnpm test
pnpm build
```
