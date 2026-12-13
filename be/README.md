# frameRbac backend

## Database and environment

Copy `.env.example` to `.env`, then set the PostgreSQL credentials and a private
`JWT_SECRET`. Configure either `DATABASE_URL` or all of `DB_HOST`, `DB_NAME`,
`DB_USER`, and `DB_PASSWORD`. `DB_SSL=true` enables certificate-verified TLS.

Run the idempotent migrations from the monorepo root, in order:

```powershell
psql -d framerbac -f .\be\migrations\001_rbac_core.sql
psql -d framerbac -f .\be\migrations\002_module_savings.sql
psql -d framerbac -f .\be\migrations\003_menu_permission_integrity.sql
psql -d framerbac -f .\be\migrations\004_module_management.sql
```

Seed local test accounts after configuring the two seed passwords:

```powershell
npm run seed:users
```

The script creates `admin` with `superadmin` and `bendahara` with `bendahara`.
It does not expose a public account-creation endpoint.

## Run and API docs

```powershell
npm install
npm run dev
```

`npm run build` compiles the API to `dist/`; `npm start` starts that build.
Swagger UI is at `http://localhost:3000/api-docs`, with the OpenAPI document at
`http://localhost:3000/api-docs.json`.

The login endpoint is `POST /api/auth/login`. Use its bearer token for
`GET /api/auth/me/access` and the protected `GET /api/savings/rbac-check`.
Missing/invalid authentication returns `401`; missing permissions return `403`.

## RBAC administration API

The authenticated `/api/rbac` endpoints manage users, roles, permissions,
menus, user-role assignments, role-permission assignments, and user scopes.
Read operations require the corresponding `core:*:read` permission; write
operations require `core:*:manage`. The seeded `admin` account has wildcard
access. Delete endpoints hard-delete records; foreign keys may cascade related
assignments or child menus. Mutating system roles and granting the wildcard
permission require the caller to already have `*`. Run migration 003 to enforce
menu-permission referential integrity. Migration 004 adds module registry CRUD
with `core:module:read` and `core:module:manage`; the module code is immutable,
the core module cannot be deactivated or deleted, and deleting another module
also deletes its menus, permissions, and permission assignments.
