# FRAME/RBAC frontend

The frontend is a reusable access-control workspace. It renders sidebar menus
from the unified auth response and checks route/action visibility using API
permissions rather than role names.

## Configure and run

Before testing RBAC administration, run
`be/migrations/003_menu_permission_integrity.sql` and then
`be/migrations/004_module_management.sql` in DBeaver against the same
database/schema used by the backend. Then, from `fe/`, install the dependencies,
copy `.env.example` to `.env.local`, and start the Vite development server:

```powershell
npm install
Copy-Item .env.example .env.local
npm run dev
```

Set `VITE_API_URL` in `.env.local` if the backend is not at
`http://localhost:3000/api`. The API server must be running and its CORS origin
must allow the Vite URL (default `http://localhost:5173`).

## RBAC workspace

- Login uses `POST /api/auth/login`; the session token is kept in
  `sessionStorage`.
- Sidebar links are built from the returned menu tree.
- Route guards and action buttons use permission codes and support `*`.
- Users can be assigned roles and scopes; roles can be assigned permissions.
- Modules can be created, updated, deactivated, and deleted from `/core/modules`.
- CRUD requests go to `/api/rbac`. The API applies authorization and validation.

The UI currently provides the reusable RBAC administration shell and routes for
the seeded dashboard, users, roles/permissions, and menus. Application-specific
modules can add their own routes and register them as menu paths in the API.

You asked to run the build yourself; no build was run as part of this change.
