# @nazarudin94/framerbac-backend

Inti backend RBAC multi-modul (`Express 5 + PostgreSQL + JWT`) yang dapat dipakai ulang lintas aplikasi (misalnya Sistem Akademik, HRD, dsb.) tanpa copy-paste source code.

## Instalasi

```bash
npm install @nazarudin94/framerbac-backend express pg
```

## Migrasi Database Inti

Package ini menyertakan file migrasi SQL idempotent di folder `migrations/`:
- `001_rbac_core.sql`
- `002_menu_permission_integrity.sql`
- `003_module_management.sql`
- `004_user_permission_overrides.sql`

Anda dapat mengambil daftar path absolut migrasi secara programatik lewat `getRbacMigrationFiles()` atau `RBAC_MIGRATIONS_DIR`.

## Penggunaan di Aplikasi Host

```ts
import express from "express";
import { Pool } from "pg";
import { createRbac, createRbacErrorHandler } from "@nazarudin94/framerbac-backend";

const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const rbac = createRbac({
  pool,
  jwtSecret: process.env.JWT_SECRET!,
  jwtExpiresIn: "1d",
});

const app = express();
app.use(express.json());

app.use("/api/auth", rbac.authRouter);
app.use("/api/rbac", rbac.rbacRouter);

app.get(
  "/api/academic/students",
  rbac.authenticateToken,
  rbac.requirePermission("academic:student:read"),
  (_req, res) => {
    res.json([]);
  },
);

app.use(createRbacErrorHandler({ includeErrorDetail: process.env.NODE_ENV === "development" }));
```

## Publish ke GitHub Packages / Uji Lokal

1. Build & uji tarball lokal:
   ```bash
   npm run build
   npm pack
   ```
2. Rilis versi baru (otomatis ter-publish via GitHub Actions saat push tag `v*`):
   ```bash
   npm version patch   # atau minor / major
   git push origin main --follow-tags
   ```
