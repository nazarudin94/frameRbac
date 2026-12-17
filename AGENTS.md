# Panduan Agent - frameRbac

Dokumen ini adalah peta awal proyek agar agent dapat memahami arsitektur dan
aturan kerja tanpa membaca seluruh source. Baca file terkait lebih lanjut
sebelum mengubah perilaku.

## Tujuan proyek

`frameRbac` adalah framework akses modular berversi (monorepo npm workspaces)
yang ditujukan untuk dipakai ulang oleh aplikasi berbeda. Repository saat ini
berisi:

- Package inti framework yang dapat di-publish:
  - `packages/rbac-backend` (`@nazarudin94/framerbac-backend`): autentikasi JWT, layanan &
    middleware RBAC, API CRUD administrasi RBAC, error handler, skema OpenAPI,
    dan migrasi SQL inti.
  - `packages/rbac-frontend` (`@nazarudin94/framerbac-frontend`): `AuthProvider`, route
    guards, dynamic `AppShell`, `LoginPage`, halaman CRUD RBAC, `ResourceManager`,
    klien API, dan stylesheet (`@nazarudin94/framerbac-frontend/styles.css`).
- Host/demo aplikasi (`be/` dan `fe/`) yang mengonsumsi kedua package di atas
  dengan contoh integrasi aplikasi sekolah berupa modul Tabungan (`savings`).

Contoh Tabungan **bukan** implementasi bisnis lengkap dan **tidak** disertakan
dalam package `@nazarudin94/framerbac-*`. Saat ini backend savings hanya menyediakan
endpoint pemeriksaan permission, sedangkan halaman frontend Tabungan masih
contoh. Jangan menganggap modul tersebut sebagai bagian inti framework.

## Struktur repository

```text
package.json                        Root npm workspaces (packages/*, be, fe)
packages/
  rbac-backend/                     Package @nazarudin94/framerbac-backend
    migrations/                     Migrasi SQL inti (001-004) tanpa contoh bisnis
    src/rbac/                       Tipe, layanan akses, middleware, error handler (DI)
    src/modules/auth/               Factory router login & /me/access
    src/modules/rbac/               Factory router CRUD administrasi RBAC
    src/swagger.ts                  Skema & path OpenAPI inti RBAC
    src/index.ts                    Entry point (createRbac, migrasi helpers, exports)
  rbac-frontend/                    Package @nazarudin94/framerbac-frontend
    styles/index.css                Stylesheet dasar (@nazarudin94/framerbac-frontend/styles.css)
    src/auth/                       AuthProvider & useAuth (konfigurasi apiBaseUrl)
    src/components/                 AppShell (branding & icon registry) dan route guards
    src/lib/api.ts                  Klien API frontend (configureApi, apiRequest)
    src/modules/auth/               LoginPage
    src/modules/rbac/               Dashboard dan UI CRUD RBAC + ResourceManager
    src/index.ts                    Entry point publik package frontend
be/                                 Host/demo backend (konsumen @nazarudin94/framerbac-backend)
  migrations/                       Migrasi SQL demo berurutan (001-006, termasuk savings)
  src/config/                       Validasi env dan koneksi PostgreSQL
  src/rbac/index.ts                 Inisialisasi createRbac({ pool, jwtSecret, jwtExpiresIn })
  src/modules/savings/              Contoh modul aplikasi
  src/app.ts                        Registrasi router, CORS, security headers, error handler
  src/swagger.ts                    Komposisi OpenAPI inti + endpoint aplikasi
  src/scripts/seed-users.ts         Seeder user uji lokal
  tests/rbac.test.ts                Unit & HTTP test inti RBAC
fe/                                 Host/demo frontend (konsumen @nazarudin94/framerbac-frontend)
  src/modules/savings/              Contoh halaman aplikasi
  src/main.tsx                      Import @nazarudin94/framerbac-frontend/styles.css & mount React
  src/App.tsx                       Registrasi AuthProvider, AppShell, dan permission routes
```

Titik masuk penting:

- Package RBAC backend: `packages/rbac-backend/src/index.ts` (`createRbac`),
  `packages/rbac-backend/src/rbac/rbac.service.ts`,
  `packages/rbac-backend/src/rbac/rbac.middleware.ts`,
  `packages/rbac-backend/src/modules/auth/auth.routes.ts`,
  `packages/rbac-backend/src/modules/rbac/rbac.routes.ts`
- Package RBAC frontend: `packages/rbac-frontend/src/index.ts`,
  `packages/rbac-frontend/src/auth/AuthProvider.tsx`,
  `packages/rbac-frontend/src/components/ProtectedRoute.tsx`,
  `packages/rbac-frontend/src/components/AppShell.tsx`,
  `packages/rbac-frontend/src/modules/rbac/ResourceManager.tsx`
- Host/demo backend: `be/src/server.ts` -> `be/src/app.ts` -> `be/src/rbac/index.ts`
- Host/demo frontend: `fe/src/main.tsx` -> `fe/src/App.tsx`

## Cara kerja akses

1. Login `POST /api/auth/login` menghasilkan JWT dan payload `user`, `roles`,
   `permissions`, serta menu tree.
2. Frontend membangun navigasi dari menu tree API. Parent/folder hanya tampil
   bila memiliki child yang dapat diakses, dan orphan child (parent nonaktif
   atau tidak berhak diakses) tidak dipromosikan ke root.
3. Route frontend harus didaftarkan eksplisit di `fe/src/App.tsx` dan dijaga
   dengan `<RequirePermission code="module:resource:action" />` (kecuali route
   umum ber-`permission_code = NULL` seperti `/dashboard` yang cukup dijaga
   `<RequireAuth />`).
4. Endpoint API harus dilindungi `authenticateToken` dan
   `requirePermission("module:resource:action")` (atau `requireAnyPermission`).
   Permission dari modul yang dinonaktifkan (`modules.is_active = FALSE`)
   otomatis diblokir di service maupun middleware.
5. Menu, route frontend, dan API endpoint adalah hal berbeda. Membuat record
   modul/menu lewat UI **tidak** menghasilkan halaman React atau route API
   secara otomatis.
6. Hak akses ditentukan dari permission, bukan nama role. Wildcard `*` memberi
   akses penuh; operasi sensitif untuk system role, user ber-system role, atau
   wildcard memerlukan aktor yang sudah memiliki `*`, dan aktor non-wildcard
   hanya boleh mendelegasikan permission yang dimilikinya sendiri.

Permission mengikuti format `<module>:<resource>:<action>`, contohnya
`savings:account:read`. Gunakan kode modul yang sama di permission dan menu.

## Menambah modul aplikasi

Untuk menambah integrasi modul baru:

1. Tambahkan migrasi SQL berikutnya dalam `be/migrations/`. Ikuti pola migrasi
   yang sudah ada: idempotent, urutan konsisten, dan sertakan module,
   permissions, role assignments awal bila diperlukan, serta menu.
2. Jika perlu tabel bisnis, definisikan tabel tersebut dalam migrasi aplikasi.
   Jangan menaruh tabel bisnis aplikasi di migrasi inti RBAC.
3. Buat backend di `be/src/modules/<module>/`, lindungi semua route dengan
   autentikasi dan permission, lalu daftarkan router di `be/src/app.ts`.
4. Buat halaman di `fe/src/modules/<module>/`, import dan daftarkan route
   ber-guard di `fe/src/App.tsx`.
5. Pastikan `menus.path` sama dengan URL route frontend, dan
   `menus.permission_code` sesuai dengan permission route.
6. Tambahkan/mapping permission pada role dan user untuk menguji alur penuh.

Untuk aplikasi baru (misalnya Sistem Akademik), buat repository monorepo
tersendiri lalu konsumsi `@nazarudin94/framerbac-backend` dan `@nazarudin94/framerbac-frontend` sebagai
dependency berversi (melalui GitHub Packages atau tarball lokal hasil
`npm run pack:packages`). Jangan menaruh kode bisnis aplikasi lain di dalam
`packages/rbac-backend` atau `packages/rbac-frontend`.

## CRUD registrasi modul

UI `/core/modules` dan endpoint `/api/rbac/modules` mengelola metadata registry
modul (code, name, icon, urutan, status), bukan menghasilkan kode aplikasi.
Permission-nya `core:module:read` dan `core:module:manage`, ditambahkan oleh
migrasi `004_module_management.sql`.

Kode modul tidak dapat diubah setelah dibuat. Modul `core` tidak dapat dihapus
atau dinonaktifkan. Menghapus modul lain menghapus menu, permission, dan
assignment permission terkait; konfirmasi dampak sebelum mengubah perilaku
tersebut.

## Database dan migrasi

- **Untuk aplikasi baru yang mengonsumsi `@nazarudin94/framerbac-backend`**: jalankan 4
  migrasi inti dari `packages/rbac-backend/migrations/` (tersedia juga via
  `getRbacMigrationFiles()`), lalu lanjutkan dengan migrasi modul bisnis
  aplikasi Anda:
  1. `001_rbac_core.sql` - skema dan metadata inti RBAC
  2. `002_menu_permission_integrity.sql` - foreign key menu ke permission
  3. `003_module_management.sql` - permission dan menu CRUD modul
  4. `004_role_menu_access.sql` - menu Akses Menu Role (`/core/role-access`)
- **Untuk host/demo lokal `be/` di repo ini**: jalankan migrasi dari root
  repository secara berurutan hanya pada database yang benar:
  1. `be/migrations/001_rbac_core.sql` - skema dan metadata inti RBAC
  2. `be/migrations/002_module_savings.sql` - metadata contoh Tabungan
  3. `be/migrations/003_menu_permission_integrity.sql` - foreign key menu ke
     permission
  4. `be/migrations/004_module_management.sql` - permission dan menu CRUD modul
  5. `be/migrations/005_user_permission_overrides.sql` - migrasi historis (digantikan oleh `006`)
  6. `be/migrations/006_role_menu_access.sql` - menu Akses Menu Role (`/core/role-access`)

Backend memakai PostgreSQL. Konfigurasi berada di `be/.env`; file tersebut
rahasia dan tidak boleh dikomit. Lihat `be/.env.example` untuk nama variabel.
Seeder lokal tersedia sebagai `npm -w be run seed:users` (atau `npm run seed:users`
dari folder `be/`).

## Menjalankan dan memvalidasi

- Dari root repository:
  - `npm install` untuk menginstal dan menautkan semua workspace (`packages/*`,
    `be`, `fe`).
  - `npm run build:packages` atau `npm run build` (membangun package dulu, lalu
    `be/` dan `fe/`).
  - `npm test` untuk menjalankan unit & HTTP test inti RBAC (`be/tests/rbac.test.ts`).
  - `npm run lint` untuk menjalankan `oxlint` di `fe/`.
  - `npm run migrate` (atau `npm run migrate` dari `be/`) untuk menjalankan
    seluruh migrasi SQL `be/migrations/` secara berurutan tanpa CLI `psql`
    (tercatat di tabel `schema_migrations`, tambahkan `-- --force` untuk
    menjalankan ulang semua migrasi idempotent).
  - `npm run pack:packages` untuk memverifikasi isi tarball `.tgz` package.
- Menjalankan dev server:
  - Backend: `npm -w be run dev`; Swagger di `http://localhost:3000/api-docs`
    (nonaktif saat `NODE_ENV=production`).
  - Frontend: salin `fe/.env.example` menjadi `fe/.env.local`, lalu
    `npm -w fe run dev`; default URL API `http://localhost:3000/api`.
- Migrasi database harus dijalankan sebelum menguji endpoint/halaman yang
  bergantung padanya.
- Jangan jalankan build atau `npm` yang mengubah dependency kecuali pengguna
  meminta atau memberi izin. Laporkan validasi yang tidak dijalankan secara
  eksplisit.

## Aturan perubahan

- Buat perubahan kecil dan sesuai pola folder/modul yang sudah ada.
- Jangan hardcode nama role untuk authorization.
- Pertahankan validasi dan pesan error eksplisit; jangan menyamarkan kegagalan.
- Perubahan skema selalu disertai migrasi baru, jangan mengubah migrasi yang
  sudah diterapkan ke database.
- Jangan mengubah `.env`, kredensial, atau data lokal.
- Sebelum menyunting, periksa perubahan kerja yang sudah ada dan jangan
  menimpa perubahan pengguna.
