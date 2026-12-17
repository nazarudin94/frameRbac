import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { after, describe, it, mock } from "node:test";
import type { Request, Response } from "express";
import jwt from "jsonwebtoken";
import type { MenuRecord } from "@nazarudin94/framerbac-backend";

process.env.JWT_SECRET ??= "test-secret-key-at-least-32-characters-long";
process.env.DATABASE_URL ??= "postgresql://postgres:postgres@localhost:5432/framerbac_test";
process.env.CORS_ORIGIN ??= "http://localhost:5173";

const {
  buildAccessibleMenuTree,
  getRbacMigrationFiles,
} = require("@nazarudin94/framerbac-backend") as typeof import("@nazarudin94/framerbac-backend");
const { pool } = require("../src/config/db") as typeof import("../src/config/db");
const { env } = require("../src/config/env") as typeof import("../src/config/env");
const {
  authenticateToken,
  getUserRolesAndPermissions,
  requireAnyPermission,
  requirePermission,
} = require("../src/rbac") as typeof import("../src/rbac");
const { app } = require("../src/app") as typeof import("../src/app");

after(async () => {
  await pool.end();
});

function createMockResponse() {
  let statusCode = 200;
  let body: unknown;
  const res = {
    status(code: number) {
      statusCode = code;
      return this;
    },
    json(payload: unknown) {
      body = payload;
      return this;
    },
  } as unknown as Response;

  return {
    res,
    getStatus: () => statusCode,
    getBody: () => body,
  };
}

function makeMenu(
  overrides: Partial<MenuRecord> & Pick<MenuRecord, "id" | "code" | "label">,
): MenuRecord {
  return {
    module_id: 1,
    module_code: "savings",
    module_name: "Tabungan Siswa",
    parent_id: null,
    path: null,
    icon: null,
    permission_code: null,
    sort_order: 0,
    ...overrides,
  };
}

describe("@nazarudin94/framerbac-backend packaging helpers", () => {
  it("exposes ordered core RBAC SQL migrations without business modules", () => {
    const files = getRbacMigrationFiles();
    assert.equal(files.length, 4);
    assert.ok(files[0]?.endsWith("001_rbac_core.sql"));
    assert.ok(files[1]?.endsWith("002_menu_permission_integrity.sql"));
    assert.ok(files[2]?.endsWith("003_module_management.sql"));
    assert.ok(files[3]?.endsWith("004_user_permission_overrides.sql"));
  });
});

describe("buildAccessibleMenuTree", () => {
  const sampleMenus: MenuRecord[] = [
    makeMenu({
      id: 1,
      module_id: 1,
      module_code: "core",
      module_name: "Sistem & RBAC",
      code: "core_dashboard",
      label: "Dashboard",
      path: "/dashboard",
      permission_code: null,
      sort_order: 1,
    }),
    makeMenu({
      id: 2,
      module_id: 1,
      module_code: "core",
      module_name: "Sistem & RBAC",
      code: "core_rbac_group",
      label: "Manajemen Akses",
      path: null,
      permission_code: null,
      sort_order: 90,
    }),
    makeMenu({
      id: 3,
      module_id: 1,
      module_code: "core",
      module_name: "Sistem & RBAC",
      parent_id: 2,
      code: "core_users",
      label: "Pengguna",
      path: "/core/users",
      permission_code: "core:user:read",
      sort_order: 2,
    }),
    makeMenu({
      id: 4,
      module_id: 1,
      module_code: "core",
      module_name: "Sistem & RBAC",
      parent_id: 2,
      code: "core_roles",
      label: "Roles",
      path: "/core/roles",
      permission_code: "core:role:read",
      sort_order: 1,
    }),
    makeMenu({
      id: 10,
      module_id: 2,
      code: "savings_root",
      label: "Tabungan Siswa",
      path: null,
      permission_code: null,
      sort_order: 10,
    }),
    makeMenu({
      id: 11,
      module_id: 2,
      parent_id: 10,
      code: "savings_accounts",
      label: "Rekening Siswa",
      path: "/savings/accounts",
      permission_code: "savings:account:read",
      sort_order: 1,
    }),
    makeMenu({
      id: 12,
      module_id: 2,
      parent_id: 10,
      code: "savings_tx_group",
      label: "Transaksi",
      path: null,
      permission_code: null,
      sort_order: 2,
    }),
    makeMenu({
      id: 13,
      module_id: 2,
      parent_id: 12,
      code: "savings_tx_list",
      label: "Riwayat Transaksi",
      path: "/savings/transactions",
      permission_code: "savings:transaction:read",
      sort_order: 1,
    }),
  ];

  it("returns null-permission menus and prunes empty parent folders", () => {
    const tree = buildAccessibleMenuTree(sampleMenus, ["savings:account:read"]);
    assert.deepEqual(
      tree.map((node) => node.code),
      ["core_dashboard", "savings_root"],
    );
    assert.deepEqual(
      tree[1]?.children.map((node) => node.code),
      ["savings_accounts"],
    );
  });

  it("grants all menus for wildcard '*' and sorts children by sort_order", () => {
    const tree = buildAccessibleMenuTree(sampleMenus, ["*"]);
    const rbacGroup = tree.find((node) => node.code === "core_rbac_group");
    assert.ok(rbacGroup);
    assert.deepEqual(
      rbacGroup.children.map((child) => child.code),
      ["core_roles", "core_users"],
    );
  });

  it("does not promote orphan children to roots when parent is forbidden or missing", () => {
    const menusWithProtectedParent: MenuRecord[] = [
      makeMenu({
        id: 20,
        code: "restricted_parent",
        label: "Restricted Parent",
        path: null,
        permission_code: "savings:admin:manage",
        sort_order: 1,
      }),
      makeMenu({
        id: 21,
        parent_id: 20,
        code: "public_child",
        label: "Child Under Forbidden Parent",
        path: "/savings/hidden-child",
        permission_code: null,
        sort_order: 1,
      }),
      makeMenu({
        id: 22,
        parent_id: 999,
        code: "inactive_parent_child",
        label: "Child Under Inactive Parent",
        path: "/savings/inactive-parent-child",
        permission_code: null,
        sort_order: 2,
      }),
    ];

    const tree = buildAccessibleMenuTree(menusWithProtectedParent, [
      "savings:account:read",
    ]);
    assert.deepEqual(tree, []);
  });

  it("excludes menus whose permission is explicitly denied even with wildcard '*'", () => {
    const tree = buildAccessibleMenuTree(
      sampleMenus,
      ["*"],
      ["savings:transaction:read"],
    );
    const savingsRoot = tree.find((node) => node.code === "savings_root");
    assert.ok(savingsRoot);
    assert.deepEqual(
      savingsRoot.children.map((child) => child.code),
      ["savings_accounts"],
    );
  });
});

describe("RBAC middleware", () => {
  it("rejects invalid permission code formats at registration time", () => {
    assert.throws(() => requirePermission("invalid"));
    assert.throws(() => requirePermission("savings:*:read"));
    assert.throws(() => requireAnyPermission([]));
    assert.throws(() => requireAnyPermission(["savings:*:read"]));
  });

  it("returns 401 when authorization header is missing or malformed", async () => {
    const { res, getStatus } = createMockResponse();
    let nextCalled = false;
    const req = { header: () => undefined } as unknown as Request;

    await authenticateToken(req, res, () => {
      nextCalled = true;
    });

    assert.equal(nextCalled, false);
    assert.equal(getStatus(), 401);
  });

  it("returns 401 when token is invalid", async () => {
    const { res, getStatus } = createMockResponse();
    let nextCalled = false;
    const req = { header: () => "Bearer invalid.jwt.token" } as unknown as Request;

    await authenticateToken(req, res, () => {
      nextCalled = true;
    });

    assert.equal(nextCalled, false);
    assert.equal(getStatus(), 401);
  });

  it("returns 401 in requirePermission when req.authUser is absent", async () => {
    const middleware = requirePermission("savings:account:read");
    const { res, getStatus } = createMockResponse();
    let nextCalled = false;

    await middleware({} as Request, res, () => {
      nextCalled = true;
    });

    assert.equal(nextCalled, false);
    assert.equal(getStatus(), 401);
  });

  it("returns 403 when permission query returns allowed=false and calls next when allowed=true", async () => {
    const queryMock = mock.method(pool, "query", async (sql: string) => {
      assert.match(sql, /mo\.is_active\s*=\s*TRUE/);
      return { rows: [{ allowed: false }] };
    });

    try {
      const middleware = requirePermission("savings:account:read");
      const req = {
        authUser: {
          id: 5,
          username: "wali",
          email: "wali@school.local",
          full_name: "Wali Kelas",
          is_active: true,
        },
      } as unknown as Request;

      const denied = createMockResponse();
      let nextCalled = false;
      await middleware(req, denied.res, () => {
        nextCalled = true;
      });
      assert.equal(nextCalled, false);
      assert.equal(denied.getStatus(), 403);

      queryMock.mock.mockImplementationOnce(async () => ({
        rows: [{ allowed: true }],
      }));
      const allowed = createMockResponse();
      await middleware(req, allowed.res, () => {
        nextCalled = true;
      });
      assert.equal(nextCalled, true);
    } finally {
      queryMock.mock.restore();
    }
  });
});

describe("Auth HTTP endpoints and security headers", () => {
  it("handles missing/malformed login bodies with 400 and enforces auth on /me/access", async () => {
    const server = app.listen(0);
    const { port } = server.address() as AddressInfo;
    const baseUrl = `http://127.0.0.1:${port}`;

    try {
      const noBodyRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: "POST",
      });
      assert.equal(noBodyRes.status, 400);
      assert.equal(noBodyRes.headers.get("x-powered-by"), null);
      assert.equal(noBodyRes.headers.get("x-content-type-options"), "nosniff");
      assert.equal(noBodyRes.headers.get("x-frame-options"), "DENY");

      const badJsonRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{bad-json",
      });
      assert.equal(badJsonRes.status, 400);

      const unauthMe = await fetch(`${baseUrl}/api/auth/me/access`);
      assert.equal(unauthMe.status, 401);

      const token = jwt.sign({}, env.jwtSecret, {
        algorithm: "HS256",
        subject: "42",
        expiresIn: "5m",
      });

      const queryMock = mock.method(pool, "query", async (sql: string) => {
        if (sql.includes("FROM users")) {
          return {
            rows: [
              {
                id: 42,
                username: "bendahara",
                email: "bendahara@school.local",
                full_name: "Bendahara Sekolah",
                is_active: true,
              },
            ],
          };
        }
        if (sql.includes("FROM user_roles ur") && sql.includes("JOIN roles r")) {
          return {
            rows: [
              {
                id: 3,
                code: "bendahara",
                name: "Bendahara Sekolah",
                is_system: false,
              },
            ],
          };
        }
        if (sql.includes("SELECT DISTINCT p.code") && sql.includes("up.effect = 'deny'")) {
          return { rows: [] };
        }
        if (sql.includes("SELECT DISTINCT p.code")) {
          assert.match(sql, /mo\.is_active\s*=\s*TRUE/);
          return {
            rows: [{ code: "savings:account:read" }],
          };
        }
        if (sql.includes("FROM menus m")) {
          return {
            rows: [
              makeMenu({
                id: 1,
                module_id: 1,
                module_code: "core",
                module_name: "Sistem & RBAC",
                code: "core_dashboard",
                label: "Dashboard",
                path: "/dashboard",
                permission_code: null,
                sort_order: 1,
              }),
            ],
          };
        }
        return { rows: [] };
      });

      try {
        const meRes = await fetch(`${baseUrl}/api/auth/me/access`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        assert.equal(meRes.status, 200);
        const payload = (await meRes.json()) as {
          token: string;
          user: { id: number; username: string };
          roles: Array<{ code: string; is_system: boolean }>;
          permissions: string[];
          menus: Array<{ code: string }>;
        };
        assert.equal(payload.token, token);
        assert.equal(payload.user.id, 42);
        assert.equal(payload.roles[0]?.is_system, false);
        assert.deepEqual(payload.permissions, ["savings:account:read"]);
        assert.deepEqual(
          payload.menus.map((m) => m.code),
          ["core_dashboard"],
        );
      } finally {
        queryMock.mock.restore();
      }
    } finally {
      await new Promise<void>((resolve, reject) => {
        server.closeAllConnections();
        server.close((err) => (err ? reject(err) : resolve()));
      });
    }
  });

  it("blocks non-wildcard actor from modifying a system-role user or self-deleting", async () => {
    const server = app.listen(0);
    const { port } = server.address() as AddressInfo;
    const baseUrl = `http://127.0.0.1:${port}`;
    const token = jwt.sign({}, env.jwtSecret, {
      algorithm: "HS256",
      subject: "10",
      expiresIn: "5m",
    });

    const queryMock = mock.method(
      pool,
      "query",
      async (sql: string, params?: unknown[]) => {
        if (sql.includes("FROM users") && sql.includes("is_active = TRUE")) {
          return {
            rows: [
              {
                id: 10,
                username: "admin_rbac",
                email: "rbac@school.local",
                full_name: "Admin RBAC",
                is_active: true,
              },
            ],
          };
        }
        if (sql.includes("AS allowed") && params?.[1] === "core:user:manage") {
          return { rows: [{ allowed: true }] };
        }
        if (sql === "SELECT 1 FROM users WHERE id = $1") {
          return { rowCount: 1, rows: [{ "?column?": 1 }] };
        }
        if (sql.includes("AS protected")) {
          return { rows: [{ protected: true }] };
        }
        if (sql.includes("p.code = '*'") && sql.includes("AS allowed")) {
          return { rows: [{ allowed: false }] };
        }
        return { rowCount: 0, rows: [] };
      },
    );

    try {
      const patchProtected = await fetch(`${baseUrl}/api/rbac/users/1`, {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ password: "NewPassword1234!" }),
      });
      assert.equal(patchProtected.status, 403);

      const deleteSelf = await fetch(`${baseUrl}/api/rbac/users/10`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      assert.equal(deleteSelf.status, 409);

      const deactivateSelf = await fetch(`${baseUrl}/api/rbac/users/10`, {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ is_active: false }),
      });
      assert.equal(deactivateSelf.status, 409);
    } finally {
      queryMock.mock.restore();
      await new Promise<void>((resolve, reject) => {
        server.closeAllConnections();
        server.close((err) => (err ? reject(err) : resolve()));
      });
    }
  });

  it("computes menu matrix with allow/deny overrides on GET /api/rbac/users/:userId/access", async () => {
    const server = app.listen(0);
    const { port } = server.address() as AddressInfo;
    const baseUrl = `http://127.0.0.1:${port}`;
    const token = jwt.sign({}, env.jwtSecret, {
      algorithm: "HS256",
      subject: "1",
      expiresIn: "5m",
    });

    const queryMock = mock.method(
      pool,
      "query",
      async (sql: string, params?: unknown[]) => {
        if (sql.includes("FROM users") && sql.includes("is_active = TRUE")) {
          return {
            rows: [
              {
                id: 1,
                username: "admin",
                email: "admin@school.local",
                full_name: "Admin",
                is_active: true,
              },
            ],
          };
        }
        if (sql.includes("AS allowed") && params?.[1] === "core:user:read") {
          return { rows: [{ allowed: true }] };
        }
        if (sql.includes("FROM users") && sql.includes("WHERE id = $1")) {
          return {
            rows: [
              {
                id: 2,
                username: "bendahara",
                email: "bendahara@school.local",
                full_name: "Bendahara Sekolah",
                is_active: true,
                created_at: new Date(),
                updated_at: new Date(),
              },
            ],
          };
        }
        if (sql.includes("JOIN roles r") && sql.includes("r.is_system")) {
          return {
            rows: [
              {
                id: 3,
                code: "bendahara",
                name: "Bendahara Sekolah",
                is_system: false,
                created_at: new Date(),
                updated_at: new Date(),
              },
            ],
          };
        }
        if (sql.includes("SELECT DISTINCT p.code")) {
          return {
            rows: [
              { code: "savings:account:read" },
              { code: "savings:transaction:read" },
            ],
          };
        }
        if (sql.includes("FROM user_permissions up")) {
          return {
            rows: [
              {
                permission_id: 20,
                permission_code: "savings:transaction:read",
                effect: "deny",
                module_is_active: true,
              },
              {
                permission_id: 30,
                permission_code: "core:menu:read",
                effect: "allow",
                module_is_active: true,
              },
            ],
          };
        }
        if (sql.includes("FROM menus m")) {
          return {
            rows: [
              {
                ...makeMenu({
                  id: 11,
                  module_id: 2,
                  code: "savings_accounts",
                  label: "Rekening Siswa",
                  path: "/savings/accounts",
                  permission_code: "savings:account:read",
                  sort_order: 1,
                }),
                permission_id: 19,
                module_is_active: true,
                is_active: true,
              },
              {
                ...makeMenu({
                  id: 13,
                  module_id: 2,
                  code: "savings_tx_list",
                  label: "Riwayat Transaksi",
                  path: "/savings/transactions",
                  permission_code: "savings:transaction:read",
                  sort_order: 2,
                }),
                permission_id: 20,
                module_is_active: true,
                is_active: true,
              },
              {
                ...makeMenu({
                  id: 5,
                  module_id: 1,
                  module_code: "core",
                  module_name: "Sistem & RBAC",
                  code: "core_menus",
                  label: "Konfigurasi Menu",
                  path: "/core/menus",
                  permission_code: "core:menu:read",
                  sort_order: 3,
                }),
                permission_id: 30,
                module_is_active: true,
                is_active: true,
              },
            ],
          };
        }
        return { rows: [] };
      },
    );

    try {
      const response = await fetch(`${baseUrl}/api/rbac/users/2/access`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      assert.equal(response.status, 200);
      const data = (await response.json()) as {
        effective_permissions: string[];
        denied_permissions: string[];
        menus: Array<{
          code: string;
          granted_by_role: boolean;
          override_effect: string | null;
          has_access: boolean;
        }>;
      };
      assert.deepEqual(data.effective_permissions, [
        "core:menu:read",
        "savings:account:read",
      ]);
      assert.deepEqual(data.denied_permissions, ["savings:transaction:read"]);

      const byCode = new Map(data.menus.map((m) => [m.code, m]));
      assert.equal(byCode.get("savings_accounts")?.has_access, true);
      assert.equal(byCode.get("savings_accounts")?.override_effect, null);
      assert.equal(byCode.get("savings_tx_list")?.granted_by_role, true);
      assert.equal(byCode.get("savings_tx_list")?.override_effect, "deny");
      assert.equal(byCode.get("savings_tx_list")?.has_access, false);
      assert.equal(byCode.get("core_menus")?.granted_by_role, false);
      assert.equal(byCode.get("core_menus")?.override_effect, "allow");
      assert.equal(byCode.get("core_menus")?.has_access, true);
    } finally {
      queryMock.mock.restore();
      await new Promise<void>((resolve, reject) => {
        server.closeAllConnections();
        server.close((err) => (err ? reject(err) : resolve()));
      });
    }
  });

  it("getUserRolesAndPermissions includes is_system, active-module filter, and deniedPermissions", async () => {
    const queryMock = mock.method(pool, "query", async (sql: string) => {
      if (sql.includes("JOIN roles r")) {
        assert.match(sql, /r\.is_system/);
        return {
          rows: [
            { id: 1, code: "superadmin", name: "Super Admin", is_system: true },
          ],
        };
      }
      if (sql.includes("up.effect = 'deny'") && !sql.includes("UNION")) {
        return { rows: [] };
      }
      assert.match(sql, /mo\.is_active\s*=\s*TRUE/);
      return { rows: [{ code: "*" }] };
    });

    try {
      const access = await getUserRolesAndPermissions(1);
      assert.equal(access.roles[0]?.is_system, true);
      assert.deepEqual(access.permissions, ["*"]);
      assert.deepEqual(access.deniedPermissions, []);
    } finally {
      queryMock.mock.restore();
    }
  });
});
