import { hash } from "bcryptjs";
import {
  Router,
  type Request,
  type RequestHandler,
  type Response,
} from "express";
import type { PoolClient, QueryResult, QueryResultRow } from "pg";
import {
  createAuthenticateToken,
  createRequireAnyPermission,
  createRequirePermission,
} from "../../rbac/rbac.middleware";
import { getUserRolesAndPermissions } from "../../rbac/rbac.service";
import type {
  PermissionOverrideEffect,
  Queryable,
  RbacConfig,
  UserPermissionOverride,
} from "../../rbac/rbac.types";

interface UserRow extends QueryResultRow {
  id: number;
  username: string;
  email: string;
  full_name: string;
  is_active: boolean;
  created_at: Date;
  updated_at: Date;
}

interface RoleRow extends QueryResultRow {
  id: number;
  code: string;
  name: string;
  is_system: boolean;
  created_at: Date;
  updated_at: Date;
}

interface PermissionRecord extends QueryResultRow {
  id: number;
  module_id: number;
  code: string;
  description: string | null;
}

interface PermissionRow extends PermissionRecord {
  module_code: string;
  module_name: string;
}

interface MenuRecord extends QueryResultRow {
  id: number;
  module_id: number;
  parent_id: number | null;
  code: string;
  label: string;
  path: string | null;
  icon: string | null;
  permission_code: string | null;
  sort_order: number;
  is_active: boolean;
}

interface MenuRow extends MenuRecord {
  module_code: string;
  module_name: string;
}

interface ModuleRow extends QueryResultRow {
  id: number;
  code: string;
  name: string;
  icon: string | null;
  sort_order: number;
  is_active: boolean;
}

type JsonBody = Record<string, unknown>;

const codePattern = /^[a-z0-9_]+$/;
const usernamePattern = /^[A-Za-z0-9._-]+$/;
const permissionPattern = /^[a-z0-9_]+:[a-z0-9_]+:[a-z0-9_]+$/;
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function getBody(req: Request, res: Response): JsonBody | undefined {
  const body: unknown = req.body;
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    res.status(400).json({ message: "Request body must be a JSON object" });
    return undefined;
  }
  return body as JsonBody;
}

function readString(
  body: JsonBody,
  field: string,
  res: Response,
  options: {
    required?: boolean;
    nullable?: boolean;
    maxLength: number;
    minLength?: number;
    pattern?: RegExp;
    preserveWhitespace?: boolean;
  },
): string | null | undefined {
  if (!(field in body)) {
    if (options.required) {
      res.status(400).json({ message: `${field} is required` });
    }
    return undefined;
  }

  const raw = body[field];
  if (raw === null && options.nullable) return null;
  if (typeof raw !== "string") {
    res.status(400).json({ message: `${field} must be a string` });
    return undefined;
  }

  const value = options.preserveWhitespace ? raw : raw.trim();
  if (
    value.length > options.maxLength ||
    (options.required && value.length === 0) ||
    (options.minLength !== undefined && value.length < options.minLength) ||
    (options.pattern !== undefined && !options.pattern.test(value))
  ) {
    res.status(400).json({ message: `${field} has an invalid value` });
    return undefined;
  }
  return value;
}

function readInteger(
  value: unknown,
  field: string,
  res: Response,
  options: { required?: boolean; nullable?: boolean } = {},
): number | null | undefined {
  if (value === undefined) {
    if (options.required) res.status(400).json({ message: `${field} is required` });
    return undefined;
  }
  if (value === null && options.nullable) return null;
  if (typeof value !== "number" || !Number.isSafeInteger(value)) {
    res.status(400).json({ message: `${field} must be an integer` });
    return undefined;
  }
  if (options.required && value < 1) {
    res.status(400).json({ message: `${field} must be a positive integer` });
    return undefined;
  }
  return value;
}

function readBoolean(
  body: JsonBody,
  field: string,
  res: Response,
): boolean | undefined {
  if (!(field in body)) return undefined;
  if (typeof body[field] !== "boolean") {
    res.status(400).json({ message: `${field} must be a boolean` });
    return undefined;
  }
  return body[field] as boolean;
}

function parseId(
  value: string | string[] | undefined,
  field: string,
  res: Response,
): number | undefined {
  if (typeof value !== "string" || !/^[1-9]\d*$/.test(value)) {
    res.status(400).json({ message: `${field} must be a positive integer` });
    return undefined;
  }
  const id = Number(value);
  if (!Number.isSafeInteger(id)) {
    res.status(400).json({ message: `${field} is outside the supported range` });
    return undefined;
  }
  return id;
}

function readIdArray(value: unknown, field: string, res: Response): number[] | undefined {
  if (
    !Array.isArray(value) ||
    value.some((id) => typeof id !== "number" || !Number.isSafeInteger(id) || id < 1) ||
    new Set(value).size !== value.length
  ) {
    res.status(400).json({ message: `${field} must be an array of unique positive integer IDs` });
    return undefined;
  }
  return value as number[];
}

interface OverrideInput {
  permission_id: number;
  effect: PermissionOverrideEffect;
}

function readOverrideArray(
  value: unknown,
  field: string,
  res: Response,
): OverrideInput[] | undefined {
  if (!Array.isArray(value)) {
    res.status(400).json({ message: `${field} must be an array` });
    return undefined;
  }
  const seen = new Set<number>();
  const parsed: OverrideInput[] = [];
  for (const item of value) {
    if (typeof item !== "object" || item === null || Array.isArray(item)) {
      res.status(400).json({ message: `${field} entries must be objects` });
      return undefined;
    }
    const { permission_id: permissionId, effect } = item as {
      permission_id?: unknown;
      effect?: unknown;
    };
    if (
      typeof permissionId !== "number" ||
      !Number.isSafeInteger(permissionId) ||
      permissionId < 1 ||
      seen.has(permissionId)
    ) {
      res.status(400).json({
        message: `${field} entries must have unique positive integer permission_id values`,
      });
      return undefined;
    }
    if (effect !== "allow" && effect !== "deny") {
      res.status(400).json({
        message: `${field} effect must be either "allow" or "deny"`,
      });
      return undefined;
    }
    seen.add(permissionId);
    parsed.push({ permission_id: permissionId, effect });
  }
  return parsed;
}

function firstRow<T extends QueryResultRow>(result: QueryResult<T>, res: Response): T | undefined {
  const row = result.rows[0];
  if (!row) res.status(404).json({ message: "Resource not found" });
  return row;
}

class RouteHttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "RouteHttpError";
  }
}

function isValidMenuPath(path: string | null): boolean {
  return path === null || (path.startsWith("/") && !path.startsWith("//"));
}

export function createRbacRouter(
  config: Pick<RbacConfig, "pool" | "jwtSecret">,
  authenticateToken: RequestHandler = createAuthenticateToken(config),
): Router {
  const { pool } = config;
  const requirePermission = (code: string) => createRequirePermission(pool, code);
  const requireAnyPermission = (codes: readonly string[]) =>
    createRequireAnyPermission(pool, codes);

  async function transaction<T>(work: (client: PoolClient) => Promise<T>): Promise<T> {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const result = await work(client);
      await client.query("COMMIT");
      return result;
    } catch (error) {
      try {
        await client.query("ROLLBACK");
      } catch (rollbackError) {
        console.error("Failed to roll back RBAC transaction:", rollbackError);
      }
      throw error;
    } finally {
      client.release();
    }
  }

  async function actorHasWildcard(
    userId: number | undefined,
    db: Queryable = pool,
  ): Promise<boolean> {
    if (!userId) return false;
    const result = await db.query<{ allowed: boolean }>(
      `SELECT (
         EXISTS (
           SELECT 1
           FROM (
             SELECT p.code
             FROM user_roles ur
             JOIN role_permissions rp ON rp.role_id = ur.role_id
             JOIN permissions p ON p.id = rp.permission_id
             WHERE ur.user_id = $1
             UNION
             SELECT p.code
             FROM user_permissions up
             JOIN permissions p ON p.id = up.permission_id
             WHERE up.user_id = $1 AND up.effect = 'allow'
           ) p
           WHERE p.code = '*'
         )
         AND NOT EXISTS (
           SELECT 1
           FROM user_permissions ud
           JOIN permissions pd ON pd.id = ud.permission_id
           WHERE ud.user_id = $1 AND ud.effect = 'deny' AND pd.code = '*'
         )
       ) AS allowed`,
      [userId],
    );
    return result.rows[0]?.allowed === true;
  }

  async function getActorPermissions(
    userId: number | undefined,
    db: Queryable = pool,
  ): Promise<Set<string>> {
    if (!userId) return new Set();
    const access = await getUserRolesAndPermissions(db, userId);
    return new Set(access.permissions);
  }

  async function isProtectedUser(
    userId: number,
    db: Queryable = pool,
  ): Promise<boolean> {
    const result = await db.query<{ protected: boolean }>(
      `SELECT (
         EXISTS (
           SELECT 1
           FROM user_roles ur
           JOIN roles r ON r.id = ur.role_id
           LEFT JOIN role_permissions rp ON rp.role_id = r.id
           LEFT JOIN permissions p ON p.id = rp.permission_id
           WHERE ur.user_id = $1
             AND (r.is_system = TRUE OR p.code = '*')
         )
         OR EXISTS (
           SELECT 1
           FROM user_permissions up
           JOIN permissions p ON p.id = up.permission_id
           WHERE up.user_id = $1
             AND up.effect = 'allow'
             AND p.code = '*'
         )
       ) AS protected`,
      [userId],
    );
    return result.rows[0]?.protected === true;
  }

  async function validateModulePermission(
    moduleId: number,
    code: string,
    res: Response,
  ): Promise<boolean> {
    const moduleResult = await pool.query<{ code: string }>(
      "SELECT code FROM modules WHERE id = $1",
      [moduleId],
    );
    const module = moduleResult.rows[0];
    if (!module) {
      res.status(400).json({ message: "module_id does not identify an existing module" });
      return false;
    }
    if (code === "*" && module.code !== "core") {
      res.status(400).json({ message: "The wildcard permission is only valid for the core module" });
      return false;
    }
    if (code !== "*" && (!permissionPattern.test(code) || !code.startsWith(`${module.code}:`))) {
      res.status(400).json({
        message: `Permission code must follow ${module.code}:<resource>:<action>`,
      });
      return false;
    }
    return true;
  }

  async function validateMenuReferences(
    moduleId: number,
    parentId: number | null,
    permissionCode: string | null,
    res: Response,
  ): Promise<boolean> {
    const moduleResult = await pool.query("SELECT 1 FROM modules WHERE id = $1", [moduleId]);
    if (moduleResult.rowCount !== 1) {
      res.status(400).json({ message: "module_id does not identify an existing module" });
      return false;
    }

    if (parentId !== null) {
      const parentResult = await pool.query(
        "SELECT 1 FROM menus WHERE id = $1 AND module_id = $2",
        [parentId, moduleId],
      );
      if (parentResult.rowCount !== 1) {
        res.status(400).json({ message: "parent_id must identify a menu in the same module" });
        return false;
      }
    }

    if (permissionCode !== null) {
      const permissionResult = await pool.query<{ module_id: number }>(
        "SELECT module_id FROM permissions WHERE code = $1",
        [permissionCode],
      );
      const permission = permissionResult.rows[0];
      if (!permission || (permissionCode !== "*" && permission.module_id !== moduleId)) {
        res.status(400).json({ message: "permission_code must identify a permission in the same module" });
        return false;
      }
    }
    return true;
  }

  const rbacRouter = Router();
  rbacRouter.use(authenticateToken);

const userRead = requirePermission("core:user:read");
const userManage = requirePermission("core:user:manage");
const roleRead = requirePermission("core:role:read");
const roleManage = requirePermission("core:role:manage");
const moduleRead = requirePermission("core:module:read");
const moduleManage = requirePermission("core:module:manage");
const menuRead = requirePermission("core:menu:read");
const menuManage = requirePermission("core:menu:manage");
const roleListRead = requireAnyPermission(["core:role:read", "core:user:manage"]);
const roleOrMenuRead = requireAnyPermission(["core:role:read", "core:menu:read"]);
const moduleRegistryRead = requireAnyPermission([
  "core:module:read",
  "core:role:read",
  "core:menu:read",
]);

rbacRouter.get("/modules", moduleRegistryRead, async (_req, res, next) => {
  try {
    const result = await pool.query<ModuleRow>(
      `SELECT id, code, name, icon, sort_order, is_active
       FROM modules
       ORDER BY sort_order, name`,
    );
    res.json(result.rows);
  } catch (error) {
    next(error);
  }
});

rbacRouter.get("/modules/:id", moduleRead, async (req, res, next) => {
  const id = parseId(req.params.id, "id", res);
  if (id === undefined) return;
  try {
    const result = await pool.query<ModuleRow>(
      `SELECT id, code, name, icon, sort_order, is_active
       FROM modules WHERE id = $1`,
      [id],
    );
    const module = firstRow(result, res);
    if (module) res.json(module);
  } catch (error) {
    next(error);
  }
});

rbacRouter.post("/modules", moduleManage, async (req, res, next) => {
  const body = getBody(req, res);
  if (!body) return;
  const code = readString(body, "code", res, {
    required: true,
    maxLength: 50,
    pattern: codePattern,
  });
  const name = readString(body, "name", res, { required: true, maxLength: 100 });
  const icon = readString(body, "icon", res, { nullable: true, maxLength: 50 }) ?? null;
  const sortOrder = body.sort_order === undefined
    ? 0
    : readInteger(body.sort_order, "sort_order", res);
  const isActive = body.is_active === undefined
    ? true
    : readBoolean(body, "is_active", res);
  if (
    res.headersSent ||
    code === undefined ||
    code === null ||
    name === undefined ||
    name === null ||
    sortOrder === undefined ||
    sortOrder === null ||
    isActive === undefined
  ) return;
  if (sortOrder < 0) {
    res.status(400).json({ message: "sort_order must be zero or greater" });
    return;
  }

  try {
    const result = await pool.query<ModuleRow>(
      `INSERT INTO modules (code, name, icon, sort_order, is_active)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, code, name, icon, sort_order, is_active`,
      [code, name, icon, sortOrder, isActive],
    );
    res.status(201).json(result.rows[0]);
  } catch (error) {
    next(error);
  }
});

rbacRouter.patch("/modules/:id", moduleManage, async (req, res, next) => {
  const id = parseId(req.params.id, "id", res);
  const body = getBody(req, res);
  if (id === undefined || !body) return;
  if (
    !("code" in body) &&
    !("name" in body) &&
    !("icon" in body) &&
    !("sort_order" in body) &&
    !("is_active" in body)
  ) {
    res.status(400).json({ message: "At least one updatable field is required" });
    return;
  }
  try {
    const currentResult = await pool.query<ModuleRow>(
      `SELECT id, code, name, icon, sort_order, is_active
       FROM modules WHERE id = $1`,
      [id],
    );
    const current = firstRow(currentResult, res);
    if (!current) return;

    const code = "code" in body
      ? readString(body, "code", res, { required: true, maxLength: 50, pattern: codePattern })
      : current.code;
    const name = "name" in body
      ? readString(body, "name", res, { required: true, maxLength: 100 })
      : current.name;
    const icon = "icon" in body
      ? readString(body, "icon", res, { nullable: true, maxLength: 50 })
      : current.icon;
    const sortOrder = "sort_order" in body
      ? readInteger(body.sort_order, "sort_order", res)
      : current.sort_order;
    const isActive = "is_active" in body
      ? readBoolean(body, "is_active", res)
      : current.is_active;
    if (
      res.headersSent ||
      code === undefined ||
      code === null ||
      name === undefined ||
      name === null ||
      icon === undefined ||
      sortOrder === undefined ||
      sortOrder === null ||
      isActive === undefined
    ) return;
    if (code !== current.code) {
      res.status(409).json({ message: "Module code is immutable after creation" });
      return;
    }
    if (sortOrder < 0) {
      res.status(400).json({ message: "sort_order must be zero or greater" });
      return;
    }
    if (current.code === "core" && !isActive) {
      res.status(409).json({ message: "The core module cannot be deactivated" });
      return;
    }

    const result = await pool.query<ModuleRow>(
      `UPDATE modules
       SET name = $1, icon = $2, sort_order = $3, is_active = $4, updated_at = NOW()
       WHERE id = $5
       RETURNING id, code, name, icon, sort_order, is_active`,
      [name, icon, sortOrder, isActive, id],
    );
    res.json(result.rows[0]);
  } catch (error) {
    next(error);
  }
});

rbacRouter.delete("/modules/:id", moduleManage, async (req, res, next) => {
  const id = parseId(req.params.id, "id", res);
  if (id === undefined) return;
  try {
    const moduleResult = await pool.query<ModuleRow>(
      `SELECT id, code, name, icon, sort_order, is_active
       FROM modules WHERE id = $1`,
      [id],
    );
    const module = firstRow(moduleResult, res);
    if (!module) return;
    if (module.code === "core") {
      res.status(409).json({ message: "The core module cannot be deleted" });
      return;
    }

    await transaction(async (client) => {
      await client.query("DELETE FROM menus WHERE module_id = $1", [id]);
      await client.query("DELETE FROM permissions WHERE module_id = $1", [id]);
      await client.query("DELETE FROM modules WHERE id = $1", [id]);
    });
    res.status(204).end();
  } catch (error) {
    next(error);
  }
});

const userSelect = `SELECT id, username, email, full_name, is_active, created_at, updated_at
                    FROM users`;
const roleSelect = `SELECT id, code, name, is_system, created_at, updated_at
                    FROM roles`;

rbacRouter.get("/users", userRead, async (_req, res, next) => {
  try {
    const result = await pool.query<UserRow>(`${userSelect} ORDER BY id`);
    res.json(result.rows);
  } catch (error) {
    next(error);
  }
});

rbacRouter.get("/users/:id", userRead, async (req, res, next) => {
  const id = parseId(req.params.id, "id", res);
  if (id === undefined) return;
  try {
    const result = await pool.query<UserRow>(`${userSelect} WHERE id = $1`, [id]);
    const user = firstRow(result, res);
    if (user) res.json(user);
  } catch (error) {
    next(error);
  }
});

rbacRouter.post("/users", userManage, async (req, res, next) => {
  const body = getBody(req, res);
  if (!body) return;
  const username = readString(body, "username", res, { required: true, maxLength: 50, pattern: usernamePattern });
  const email = readString(body, "email", res, { required: true, maxLength: 120, pattern: emailPattern });
  const fullName = readString(body, "full_name", res, { required: true, maxLength: 120 });
  const password = readString(body, "password", res, {
    required: true,
    minLength: 12,
    maxLength: 200,
    preserveWhitespace: true,
  });
  const isActive = readBoolean(body, "is_active", res) ?? true;
  if (res.headersSent || username === undefined || email === undefined || fullName === undefined || password === undefined || password === null) return;

  try {
    const passwordHash = await hash(password, 12);
    const result = await pool.query<UserRow>(
      `INSERT INTO users (username, email, password_hash, full_name, is_active)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, username, email, full_name, is_active, created_at, updated_at`,
      [username, email, passwordHash, fullName, isActive],
    );
    res.status(201).json(result.rows[0]);
  } catch (error) {
    next(error);
  }
});

rbacRouter.patch("/users/:id", userManage, async (req, res, next) => {
  const id = parseId(req.params.id, "id", res);
  const body = getBody(req, res);
  if (id === undefined || !body) return;

  const values: unknown[] = [id];
  const assignments: string[] = [];
  const add = (column: string, value: unknown) => {
    values.push(value);
    assignments.push(`${column} = $${values.length}`);
  };
  let newPassword: string | undefined;
  let nextIsActive: boolean | undefined;
  if ("username" in body) {
    const value = readString(body, "username", res, { required: true, maxLength: 50, pattern: usernamePattern });
    if (value !== undefined) add("username", value);
  }
  if ("email" in body) {
    const value = readString(body, "email", res, { required: true, maxLength: 120, pattern: emailPattern });
    if (value !== undefined) add("email", value);
  }
  if ("full_name" in body) {
    const value = readString(body, "full_name", res, { required: true, maxLength: 120 });
    if (value !== undefined) add("full_name", value);
  }
  if ("password" in body) {
    const value = readString(body, "password", res, { required: true, minLength: 12, maxLength: 200, preserveWhitespace: true });
    if (value !== undefined && value !== null) newPassword = value;
  }
  if ("is_active" in body) {
    const value = readBoolean(body, "is_active", res);
    if (value !== undefined) {
      nextIsActive = value;
      add("is_active", value);
    }
  }
  if (res.headersSent) return;
  if (assignments.length === 0 && newPassword === undefined) {
    res.status(400).json({ message: "At least one updatable field is required" });
    return;
  }
  if (id === req.authUser?.id && nextIsActive === false) {
    res.status(409).json({ message: "You cannot deactivate your own account" });
    return;
  }

  try {
    const existing = await pool.query("SELECT 1 FROM users WHERE id = $1", [id]);
    if (!existing.rowCount) {
      res.status(404).json({ message: "Resource not found" });
      return;
    }
    if ((await isProtectedUser(id)) && !(await actorHasWildcard(req.authUser?.id))) {
      res.status(403).json({ message: "Only a wildcard-authorized user can modify a system-role user" });
      return;
    }
    if (newPassword !== undefined) {
      add("password_hash", await hash(newPassword, 12));
    }
    const result = await pool.query<UserRow>(
      `UPDATE users
       SET ${assignments.join(", ")}, updated_at = NOW()
       WHERE id = $1
       RETURNING id, username, email, full_name, is_active, created_at, updated_at`,
      values,
    );
    const user = firstRow(result, res);
    if (user) res.json(user);
  } catch (error) {
    next(error);
  }
});

rbacRouter.delete("/users/:id", userManage, async (req, res, next) => {
  const id = parseId(req.params.id, "id", res);
  if (id === undefined) return;
  if (id === req.authUser?.id) {
    res.status(409).json({ message: "You cannot delete your own account" });
    return;
  }
  try {
    const existing = await pool.query("SELECT 1 FROM users WHERE id = $1", [id]);
    if (!existing.rowCount) {
      res.status(404).json({ message: "User not found" });
      return;
    }
    if ((await isProtectedUser(id)) && !(await actorHasWildcard(req.authUser?.id))) {
      res.status(403).json({ message: "Only a wildcard-authorized user can delete a system-role user" });
      return;
    }
    const result = await pool.query("DELETE FROM users WHERE id = $1 RETURNING id", [id]);
    if (result.rowCount === 0) {
      res.status(404).json({ message: "User not found" });
      return;
    }
    res.status(204).end();
  } catch (error) {
    next(error);
  }
});

rbacRouter.get("/roles", roleListRead, async (_req, res, next) => {
  try {
    const result = await pool.query<RoleRow>(`${roleSelect} ORDER BY code`);
    res.json(result.rows);
  } catch (error) {
    next(error);
  }
});

rbacRouter.get("/roles/:id", roleRead, async (req, res, next) => {
  const id = parseId(req.params.id, "id", res);
  if (id === undefined) return;
  try {
    const result = await pool.query<RoleRow>(`${roleSelect} WHERE id = $1`, [id]);
    const role = firstRow(result, res);
    if (role) res.json(role);
  } catch (error) {
    next(error);
  }
});

rbacRouter.post("/roles", roleManage, async (req, res, next) => {
  const body = getBody(req, res);
  if (!body) return;
  const code = readString(body, "code", res, { required: true, maxLength: 50, pattern: codePattern });
  const name = readString(body, "name", res, { required: true, maxLength: 100 });
  const isSystem = readBoolean(body, "is_system", res) ?? false;
  if (res.headersSent || code === undefined || name === undefined) return;

  try {
    if (isSystem && !(await actorHasWildcard(req.authUser?.id))) {
      res.status(403).json({ message: "Only a wildcard-authorized user can create a system role" });
      return;
    }
    const result = await pool.query<RoleRow>(
      `INSERT INTO roles (code, name, is_system)
       VALUES ($1, $2, $3)
       RETURNING id, code, name, is_system, created_at, updated_at`,
      [code, name, isSystem],
    );
    res.status(201).json(result.rows[0]);
  } catch (error) {
    next(error);
  }
});

rbacRouter.patch("/roles/:id", roleManage, async (req, res, next) => {
  const id = parseId(req.params.id, "id", res);
  const body = getBody(req, res);
  if (id === undefined || !body) return;
  try {
    const currentResult = await pool.query<{ is_system: boolean }>(
      "SELECT is_system FROM roles WHERE id = $1",
      [id],
    );
    const current = currentResult.rows[0];
    if (!current) {
      res.status(404).json({ message: "Role not found" });
      return;
    }
    if (
      (current.is_system || body.is_system === true) &&
      !(await actorHasWildcard(req.authUser?.id))
    ) {
      res.status(403).json({ message: "Only a wildcard-authorized user can manage system roles" });
      return;
    }
  } catch (error) {
    next(error);
    return;
  }
  const values: unknown[] = [id];
  const assignments: string[] = [];
  const add = (column: string, value: unknown) => {
    values.push(value);
    assignments.push(`${column} = $${values.length}`);
  };
  if ("code" in body) {
    const value = readString(body, "code", res, { required: true, maxLength: 50, pattern: codePattern });
    if (value !== undefined) add("code", value);
  }
  if ("name" in body) {
    const value = readString(body, "name", res, { required: true, maxLength: 100 });
    if (value !== undefined) add("name", value);
  }
  if ("is_system" in body) {
    const value = readBoolean(body, "is_system", res);
    if (value !== undefined) add("is_system", value);
  }
  if (res.headersSent) return;
  if (assignments.length === 0) {
    res.status(400).json({ message: "At least one updatable field is required" });
    return;
  }
  try {
    const result = await pool.query<RoleRow>(
      `UPDATE roles SET ${assignments.join(", ")}, updated_at = NOW()
       WHERE id = $1
       RETURNING id, code, name, is_system, created_at, updated_at`,
      values,
    );
    const role = firstRow(result, res);
    if (role) res.json(role);
  } catch (error) {
    next(error);
  }
});

rbacRouter.delete("/roles/:id", roleManage, async (req, res, next) => {
  const id = parseId(req.params.id, "id", res);
  if (id === undefined) return;
  try {
    const role = await pool.query<{ is_system: boolean }>(
      "SELECT is_system FROM roles WHERE id = $1",
      [id],
    );
    if (!role.rows[0]) {
      res.status(404).json({ message: "Role not found" });
      return;
    }
    if (role.rows[0].is_system && !(await actorHasWildcard(req.authUser?.id))) {
      res.status(403).json({ message: "Only a wildcard-authorized user can delete a system role" });
      return;
    }
    const result = await pool.query("DELETE FROM roles WHERE id = $1 RETURNING id", [id]);
    if (result.rowCount === 0) {
      res.status(404).json({ message: "Role not found" });
      return;
    }
    res.status(204).end();
  } catch (error) {
    next(error);
  }
});

rbacRouter.get("/permissions", roleOrMenuRead, async (_req, res, next) => {
  try {
    const result = await pool.query<PermissionRow>(
      `SELECT p.id, p.module_id, m.code AS module_code, m.name AS module_name,
              p.code, p.description
       FROM permissions p
       JOIN modules m ON m.id = p.module_id
       ORDER BY m.sort_order, p.code`,
    );
    res.json(result.rows);
  } catch (error) {
    next(error);
  }
});

rbacRouter.get("/permissions/:id", roleOrMenuRead, async (req, res, next) => {
  const id = parseId(req.params.id, "id", res);
  if (id === undefined) return;
  try {
    const result = await pool.query<PermissionRow>(
      `SELECT p.id, p.module_id, m.code AS module_code, m.name AS module_name,
              p.code, p.description
       FROM permissions p
       JOIN modules m ON m.id = p.module_id
       WHERE p.id = $1`,
      [id],
    );
    const permission = firstRow(result, res);
    if (permission) res.json(permission);
  } catch (error) {
    next(error);
  }
});

rbacRouter.post("/permissions", roleManage, async (req, res, next) => {
  const body = getBody(req, res);
  if (!body) return;
  const moduleId = readInteger(body.module_id, "module_id", res, { required: true });
  const code = readString(body, "code", res, { required: true, maxLength: 120 });
  const description = readString(body, "description", res, { nullable: true, maxLength: 2000 }) ?? null;
  if (res.headersSent || moduleId === undefined || moduleId === null || code === undefined || code === null) return;
  try {
    if (code === "*" && !(await actorHasWildcard(req.authUser?.id))) {
      res.status(403).json({ message: "Only a wildcard-authorized user can grant the wildcard permission" });
      return;
    }
    if (!(await validateModulePermission(moduleId, code, res))) return;
    const result = await pool.query<PermissionRecord>(
      `INSERT INTO permissions (module_id, code, description)
       VALUES ($1, $2, $3)
       RETURNING id, module_id, code, description`,
      [moduleId, code, description],
    );
    res.status(201).json(result.rows[0]);
  } catch (error) {
    next(error);
  }
});

rbacRouter.patch("/permissions/:id", roleManage, async (req, res, next) => {
  const id = parseId(req.params.id, "id", res);
  const body = getBody(req, res);
  if (id === undefined || !body) return;
  if (!("module_id" in body) && !("code" in body) && !("description" in body)) {
    res.status(400).json({ message: "At least one updatable field is required" });
    return;
  }
  let currentResult: QueryResult<{
    module_id: number;
    code: string;
    description: string | null;
  }>;
  try {
    currentResult = await pool.query<{
      module_id: number;
      code: string;
      description: string | null;
    }>(
      "SELECT module_id, code, description FROM permissions WHERE id = $1",
      [id],
    );
  } catch (error) {
    next(error);
    return;
  }
  const current = currentResult.rows[0];
  if (!current) {
    res.status(404).json({ message: "Permission not found" });
    return;
  }

  const moduleId = "module_id" in body
    ? readInteger(body.module_id, "module_id", res, { required: true })
    : current.module_id;
  const code = "code" in body
    ? readString(body, "code", res, { required: true, maxLength: 120 })
    : current.code;
  const description = "description" in body
    ? readString(body, "description", res, { nullable: true, maxLength: 2000 })
    : current.description;
  if (res.headersSent || moduleId === undefined || moduleId === null || code === undefined || code === null) return;

  try {
    if (
      (current.code === "*" || code === "*") &&
      !(await actorHasWildcard(req.authUser?.id))
    ) {
      res.status(403).json({ message: "Only a wildcard-authorized user can manage the wildcard permission" });
      return;
    }
    if (moduleId !== current.module_id) {
      const menuReferences = await pool.query(
        "SELECT 1 FROM menus WHERE permission_code = $1 LIMIT 1",
        [current.code],
      );
      if (menuReferences.rowCount) {
        res.status(409).json({ message: "Cannot change a permission's module while menus reference it" });
        return;
      }
    }
    if (!(await validateModulePermission(moduleId, code, res))) return;
    const result = await pool.query<PermissionRecord>(
      `UPDATE permissions SET module_id = $1, code = $2, description = $3
       WHERE id = $4
       RETURNING id, module_id, code, description`,
      [moduleId, code, description, id],
    );
    res.json(result.rows[0]);
  } catch (error) {
    next(error);
  }
});

rbacRouter.delete("/permissions/:id", roleManage, async (req, res, next) => {
  const id = parseId(req.params.id, "id", res);
  if (id === undefined) return;
  try {
    const permission = await pool.query<{ code: string }>(
      "SELECT code FROM permissions WHERE id = $1",
      [id],
    );
    if (!permission.rows[0]) {
      res.status(404).json({ message: "Permission not found" });
      return;
    }
    if (
      permission.rows[0].code === "*" &&
      !(await actorHasWildcard(req.authUser?.id))
    ) {
      res.status(403).json({ message: "Only a wildcard-authorized user can delete the wildcard permission" });
      return;
    }
    const result = await pool.query("DELETE FROM permissions WHERE id = $1 RETURNING id", [id]);
    if (result.rowCount === 0) {
      res.status(404).json({ message: "Permission not found" });
      return;
    }
    res.status(204).end();
  } catch (error) {
    next(error);
  }
});

rbacRouter.get("/menus", menuRead, async (_req, res, next) => {
  try {
    const result = await pool.query<MenuRow>(
      `SELECT m.id, m.module_id, mo.code AS module_code, mo.name AS module_name,
              m.parent_id, m.code, m.label, m.path, m.icon, m.permission_code,
              m.sort_order, m.is_active
       FROM menus m
       JOIN modules mo ON mo.id = m.module_id
       ORDER BY mo.sort_order, m.sort_order, m.id`,
    );
    res.json(result.rows);
  } catch (error) {
    next(error);
  }
});

rbacRouter.get("/menus/:id", menuRead, async (req, res, next) => {
  const id = parseId(req.params.id, "id", res);
  if (id === undefined) return;
  try {
    const result = await pool.query<MenuRow>(
      `SELECT m.id, m.module_id, mo.code AS module_code, mo.name AS module_name,
              m.parent_id, m.code, m.label, m.path, m.icon, m.permission_code,
              m.sort_order, m.is_active
       FROM menus m
       JOIN modules mo ON mo.id = m.module_id
       WHERE m.id = $1`,
      [id],
    );
    const menu = firstRow(result, res);
    if (menu) res.json(menu);
  } catch (error) {
    next(error);
  }
});

rbacRouter.post("/menus", menuManage, async (req, res, next) => {
  const body = getBody(req, res);
  if (!body) return;
  const moduleId = readInteger(body.module_id, "module_id", res, { required: true });
  const parentId = readInteger(body.parent_id, "parent_id", res, { nullable: true }) ?? null;
  const code = readString(body, "code", res, { required: true, maxLength: 100, pattern: codePattern });
  const label = readString(body, "label", res, { required: true, maxLength: 120 });
  const path = readString(body, "path", res, { nullable: true, maxLength: 255 }) ?? null;
  const icon = readString(body, "icon", res, { nullable: true, maxLength: 50 }) ?? null;
  const permissionCode = readString(body, "permission_code", res, { nullable: true, maxLength: 120 }) ?? null;
  const sortOrder = body.sort_order === undefined ? 0 : readInteger(body.sort_order, "sort_order", res);
  const isActive = readBoolean(body, "is_active", res) ?? true;
  if (res.headersSent || moduleId === undefined || moduleId === null || code === undefined || label === undefined || sortOrder === undefined || sortOrder === null) return;
  if (sortOrder < 0) {
    res.status(400).json({ message: "sort_order must be zero or greater" });
    return;
  }
  if (!isValidMenuPath(path)) {
    res.status(400).json({ message: "path must be null or start with a single '/'" });
    return;
  }

  try {
    if (!(await validateMenuReferences(moduleId, parentId, permissionCode, res))) return;
    const result = await pool.query<MenuRecord>(
      `INSERT INTO menus (module_id, parent_id, code, label, path, icon, permission_code, sort_order, is_active)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       RETURNING id, module_id, parent_id, code, label, path, icon, permission_code, sort_order, is_active`,
      [moduleId, parentId, code, label, path, icon, permissionCode, sortOrder, isActive],
    );
    res.status(201).json(result.rows[0]);
  } catch (error) {
    next(error);
  }
});

rbacRouter.patch("/menus/:id", menuManage, async (req, res, next) => {
  const id = parseId(req.params.id, "id", res);
  const body = getBody(req, res);
  if (id === undefined || !body) return;
  if (
    !("module_id" in body) &&
    !("parent_id" in body) &&
    !("code" in body) &&
    !("label" in body) &&
    !("path" in body) &&
    !("icon" in body) &&
    !("permission_code" in body) &&
    !("sort_order" in body) &&
    !("is_active" in body)
  ) {
    res.status(400).json({ message: "At least one updatable field is required" });
    return;
  }
  try {
    const currentResult = await pool.query<MenuRow>(
      `SELECT m.id, m.module_id, mo.code AS module_code, mo.name AS module_name,
              m.parent_id, m.code, m.label, m.path, m.icon, m.permission_code,
              m.sort_order, m.is_active
       FROM menus m JOIN modules mo ON mo.id = m.module_id WHERE m.id = $1`,
      [id],
    );
    const current = currentResult.rows[0];
    if (!current) {
      res.status(404).json({ message: "Menu not found" });
      return;
    }

    const moduleId = "module_id" in body
      ? readInteger(body.module_id, "module_id", res, { required: true })
      : current.module_id;
    const parentId = "parent_id" in body
      ? readInteger(body.parent_id, "parent_id", res, { nullable: true })
      : current.parent_id;
    const code = "code" in body
      ? readString(body, "code", res, { required: true, maxLength: 100, pattern: codePattern })
      : current.code;
    const label = "label" in body
      ? readString(body, "label", res, { required: true, maxLength: 120 })
      : current.label;
    const path = "path" in body ? readString(body, "path", res, { nullable: true, maxLength: 255 }) : current.path;
    const icon = "icon" in body ? readString(body, "icon", res, { nullable: true, maxLength: 50 }) : current.icon;
    const permissionCode = "permission_code" in body
      ? readString(body, "permission_code", res, { nullable: true, maxLength: 120 })
      : current.permission_code;
    const sortOrder = "sort_order" in body
      ? readInteger(body.sort_order, "sort_order", res)
      : current.sort_order;
    const isActive = "is_active" in body ? readBoolean(body, "is_active", res) : current.is_active;
    if (
      res.headersSent ||
      moduleId === undefined || moduleId === null ||
      parentId === undefined ||
      code === undefined || label === undefined ||
      path === undefined || icon === undefined || permissionCode === undefined ||
      sortOrder === undefined || sortOrder === null || isActive === undefined
    ) return;
    if (sortOrder < 0) {
      res.status(400).json({ message: "sort_order must be zero or greater" });
      return;
    }
    if (!isValidMenuPath(path)) {
      res.status(400).json({ message: "path must be null or start with a single '/'" });
      return;
    }
    if (!(await validateMenuReferences(moduleId, parentId, permissionCode, res))) return;
    if (parentId === id) {
      res.status(400).json({ message: "A menu cannot be its own parent" });
      return;
    }
    if (parentId !== null) {
      const cycleCheck = await pool.query<{ cyclic: boolean }>(
        `WITH RECURSIVE descendants AS (
           SELECT id FROM menus WHERE parent_id = $1
           UNION
           SELECT m.id FROM menus m JOIN descendants d ON m.parent_id = d.id
         )
         SELECT EXISTS (SELECT 1 FROM descendants WHERE id = $2) AS cyclic`,
        [id, parentId],
      );
      if (cycleCheck.rows[0]?.cyclic) {
        res.status(400).json({ message: "A menu cannot be moved under one of its descendants" });
        return;
      }
    }
    if (moduleId !== current.module_id) {
      const children = await pool.query(
        "SELECT 1 FROM menus WHERE parent_id = $1 AND module_id <> $2 LIMIT 1",
        [id, moduleId],
      );
      if (children.rowCount) {
        res.status(409).json({ message: "Cannot change module while child menus belong to another module" });
        return;
      }
    }

    const result = await pool.query<MenuRecord>(
      `UPDATE menus
       SET module_id = $1, parent_id = $2, code = $3, label = $4, path = $5,
           icon = $6, permission_code = $7, sort_order = $8, is_active = $9
       WHERE id = $10
       RETURNING id, module_id, parent_id, code, label, path, icon, permission_code, sort_order, is_active`,
      [moduleId, parentId, code, label, path, icon, permissionCode, sortOrder, isActive, id],
    );
    res.json(result.rows[0]);
  } catch (error) {
    next(error);
  }
});

rbacRouter.delete("/menus/:id", menuManage, async (req, res, next) => {
  const id = parseId(req.params.id, "id", res);
  if (id === undefined) return;
  try {
    const result = await pool.query("DELETE FROM menus WHERE id = $1 RETURNING id", [id]);
    if (result.rowCount === 0) {
      res.status(404).json({ message: "Menu not found" });
      return;
    }
    res.status(204).end();
  } catch (error) {
    next(error);
  }
});

rbacRouter.get("/users/:userId/roles", userRead, async (req, res, next) => {
  const userId = parseId(req.params.userId, "userId", res);
  if (userId === undefined) return;
  try {
    const user = await pool.query("SELECT 1 FROM users WHERE id = $1", [userId]);
    if (!user.rowCount) {
      res.status(404).json({ message: "User not found" });
      return;
    }
    const result = await pool.query<RoleRow>(
      `SELECT r.id, r.code, r.name, r.is_system, r.created_at, r.updated_at
       FROM user_roles ur JOIN roles r ON r.id = ur.role_id
       WHERE ur.user_id = $1 ORDER BY r.code`,
      [userId],
    );
    res.json(result.rows);
  } catch (error) {
    next(error);
  }
});

rbacRouter.put("/users/:userId/roles", userManage, async (req, res, next) => {
  const userId = parseId(req.params.userId, "userId", res);
  const body = getBody(req, res);
  if (userId === undefined || !body) return;
  const roleIds = readIdArray(body.role_ids, "role_ids", res);
  if (!roleIds) return;
  try {
    await transaction(async (client) => {
      const user = await client.query("SELECT 1 FROM users WHERE id = $1", [userId]);
      if (!user.rowCount) {
        throw new RouteHttpError(404, "User not found");
      }

      const isWildcard = await actorHasWildcard(req.authUser?.id, client);
      if (!isWildcard) {
        if (userId === req.authUser?.id) {
          throw new RouteHttpError(403, "You cannot modify your own role assignments");
        }
        if (await isProtectedUser(userId, client)) {
          throw new RouteHttpError(
            403,
            "Only a wildcard-authorized user can modify roles of a system-role user",
          );
        }
      }

      if (roleIds.length) {
        const roles = await client.query<{ id: number; is_system: boolean }>(
          "SELECT id, is_system FROM roles WHERE id = ANY($1::int[])",
          [roleIds],
        );
        if (roles.rowCount !== roleIds.length) {
          throw new RouteHttpError(400, "role_ids contains an unknown role ID");
        }
        if (!isWildcard) {
          if (roles.rows.some((role) => role.is_system)) {
            throw new RouteHttpError(403, "Only a wildcard-authorized user can assign system roles");
          }
          const rolePermissions = await client.query<{ code: string }>(
            `SELECT DISTINCT p.code
             FROM role_permissions rp
             JOIN permissions p ON p.id = rp.permission_id
             WHERE rp.role_id = ANY($1::int[])`,
            [roleIds],
          );
          const actorPerms = await getActorPermissions(req.authUser?.id, client);
          const hasUnauthorizedPerm = rolePermissions.rows.some(
            ({ code }) => code === "*" || !actorPerms.has(code),
          );
          if (hasUnauthorizedPerm) {
            throw new RouteHttpError(
              403,
              "You cannot assign roles containing permissions you do not hold",
            );
          }
        }
      }

      await client.query("DELETE FROM user_roles WHERE user_id = $1", [userId]);
      if (roleIds.length) {
        await client.query(
          "INSERT INTO user_roles (user_id, role_id) SELECT $1, unnest($2::int[])",
          [userId, roleIds],
        );
      }
    });
    res.json({ user_id: userId, role_ids: roleIds });
  } catch (error) {
    if (error instanceof RouteHttpError) {
      res.status(error.status).json({ message: error.message });
      return;
    }
    next(error);
  }
});

rbacRouter.get("/roles/:roleId/permissions", roleRead, async (req, res, next) => {
  const roleId = parseId(req.params.roleId, "roleId", res);
  if (roleId === undefined) return;
  try {
    const role = await pool.query("SELECT 1 FROM roles WHERE id = $1", [roleId]);
    if (!role.rowCount) {
      res.status(404).json({ message: "Role not found" });
      return;
    }
    const result = await pool.query<PermissionRow>(
      `SELECT p.id, p.module_id, m.code AS module_code, m.name AS module_name,
              p.code, p.description
       FROM role_permissions rp
       JOIN permissions p ON p.id = rp.permission_id
       JOIN modules m ON m.id = p.module_id
       WHERE rp.role_id = $1
       ORDER BY m.sort_order, p.code`,
      [roleId],
    );
    res.json(result.rows);
  } catch (error) {
    next(error);
  }
});

rbacRouter.put("/roles/:roleId/permissions", roleManage, async (req, res, next) => {
  const roleId = parseId(req.params.roleId, "roleId", res);
  const body = getBody(req, res);
  if (roleId === undefined || !body) return;
  const permissionIds = readIdArray(body.permission_ids, "permission_ids", res);
  if (!permissionIds) return;
  try {
    await transaction(async (client) => {
      const role = await client.query<{ is_system: boolean }>(
        "SELECT is_system FROM roles WHERE id = $1",
        [roleId],
      );
      if (!role.rows[0]) {
        throw new RouteHttpError(404, "Role not found");
      }

      const isWildcard = await actorHasWildcard(req.authUser?.id, client);
      if (role.rows[0].is_system && !isWildcard) {
        throw new RouteHttpError(
          403,
          "Only a wildcard-authorized user can manage system role permissions",
        );
      }

      if (permissionIds.length) {
        const permissions = await client.query<{ id: number; code: string }>(
          "SELECT id, code FROM permissions WHERE id = ANY($1::int[])",
          [permissionIds],
        );
        if (permissions.rowCount !== permissionIds.length) {
          throw new RouteHttpError(400, "permission_ids contains an unknown permission ID");
        }
        if (!isWildcard) {
          if (permissions.rows.some((permission) => permission.code === "*")) {
            throw new RouteHttpError(
              403,
              "Only a wildcard-authorized user can grant the wildcard permission",
            );
          }
          const actorPerms = await getActorPermissions(req.authUser?.id, client);
          const hasUnauthorizedPerm = permissions.rows.some(
            (permission) => !actorPerms.has(permission.code),
          );
          if (hasUnauthorizedPerm) {
            throw new RouteHttpError(
              403,
              "You cannot grant permissions you do not hold",
            );
          }
        }
      }

      await client.query("DELETE FROM role_permissions WHERE role_id = $1", [roleId]);
      if (permissionIds.length) {
        await client.query(
          "INSERT INTO role_permissions (role_id, permission_id) SELECT $1, unnest($2::int[])",
          [roleId, permissionIds],
        );
      }
    });
    res.json({ role_id: roleId, permission_ids: permissionIds });
  } catch (error) {
    if (error instanceof RouteHttpError) {
      res.status(error.status).json({ message: error.message });
      return;
    }
    next(error);
  }
});

rbacRouter.get("/users/:userId/access", userRead, async (req, res, next) => {
  const userId = parseId(req.params.userId, "userId", res);
  if (userId === undefined) return;
  try {
    const userResult = await pool.query<UserRow>(
      `${userSelect} WHERE id = $1`,
      [userId],
    );
    const user = userResult.rows[0];
    if (!user) {
      res.status(404).json({ message: "User not found" });
      return;
    }

    const [rolesResult, rolePermsResult, overridesResult, menusResult] =
      await Promise.all([
        pool.query<RoleRow>(
          `SELECT r.id, r.code, r.name, r.is_system, r.created_at, r.updated_at
           FROM user_roles ur
           JOIN roles r ON r.id = ur.role_id
           WHERE ur.user_id = $1
           ORDER BY r.code`,
          [userId],
        ),
        pool.query<{ code: string }>(
          `SELECT DISTINCT p.code
           FROM user_roles ur
           JOIN role_permissions rp ON rp.role_id = ur.role_id
           JOIN permissions p ON p.id = rp.permission_id
           JOIN modules mo ON mo.id = p.module_id
           WHERE ur.user_id = $1
             AND (p.code = '*' OR mo.is_active = TRUE)
           ORDER BY p.code`,
          [userId],
        ),
        pool.query<UserPermissionOverride & { module_is_active: boolean }>(
          `SELECT up.permission_id, p.code AS permission_code, up.effect, mo.is_active AS module_is_active
           FROM user_permissions up
           JOIN permissions p ON p.id = up.permission_id
           JOIN modules mo ON mo.id = p.module_id
           WHERE up.user_id = $1
           ORDER BY p.code`,
          [userId],
        ),
        pool.query<
          MenuRow & { permission_id: number | null; module_is_active: boolean }
        >(
          `SELECT
             m.id,
             m.module_id,
             mo.code AS module_code,
             mo.name AS module_name,
             mo.is_active AS module_is_active,
             m.parent_id,
             m.code,
             m.label,
             m.path,
             m.icon,
             p.id AS permission_id,
             m.permission_code,
             m.sort_order,
             m.is_active
           FROM menus m
           JOIN modules mo ON mo.id = m.module_id
           LEFT JOIN permissions p ON p.code = m.permission_code
           WHERE m.is_active = TRUE
             AND mo.is_active = TRUE
           ORDER BY mo.sort_order, m.sort_order, m.id`,
        ),
      ]);

    const rolePermissions = rolePermsResult.rows.map(({ code }) => code);
    const rolePermSet = new Set(rolePermissions);
    const overrideRows = overridesResult.rows;
    const overrides: UserPermissionOverride[] = overrideRows.map(
      ({ permission_id, permission_code, effect }) => ({
        permission_id,
        permission_code,
        effect,
      }),
    );
    const overrideByCode = new Map(
      overrideRows.map((item) => [item.permission_code, item.effect]),
    );
    const deniedPermissions = overrideRows
      .filter((item) => item.effect === "deny")
      .map((item) => item.permission_code);
    const deniedSet = new Set(deniedPermissions);
    const wildcardDenied = deniedSet.has("*");

    const effectiveSet = new Set<string>(rolePermissions);
    for (const override of overrideRows) {
      if (
        override.effect === "allow" &&
        (override.permission_code === "*" || override.module_is_active)
      ) {
        effectiveSet.add(override.permission_code);
      }
    }
    for (const denied of deniedPermissions) {
      effectiveSet.delete(denied);
    }
    if (wildcardDenied) {
      effectiveSet.clear();
    }

    const hasWildcard = !wildcardDenied && effectiveSet.has("*");
    const menus = menusResult.rows.map((menu) => {
      const permissionCode = menu.permission_code;
      const grantedByRole =
        permissionCode === null
          ? true
          : rolePermSet.has("*") || rolePermSet.has(permissionCode);
      const overrideEffect =
        permissionCode === null
          ? null
          : (overrideByCode.get(permissionCode) ?? null);
      const hasAccess =
        permissionCode === null
          ? true
          : !wildcardDenied &&
            !deniedSet.has(permissionCode) &&
            (hasWildcard || effectiveSet.has(permissionCode));

      return {
        ...menu,
        granted_by_role: grantedByRole,
        override_effect: overrideEffect,
        has_access: hasAccess,
      };
    });

    res.json({
      user,
      roles: rolesResult.rows,
      has_wildcard: hasWildcard,
      role_permissions: rolePermissions,
      overrides,
      effective_permissions: [...effectiveSet].sort(),
      denied_permissions: deniedPermissions,
      menus,
    });
  } catch (error) {
    next(error);
  }
});

rbacRouter.put("/users/:userId/permissions", userManage, async (req, res, next) => {
  const userId = parseId(req.params.userId, "userId", res);
  const body = getBody(req, res);
  if (userId === undefined || !body) return;
  const overrides = readOverrideArray(body.overrides, "overrides", res);
  if (!overrides) return;
  try {
    await transaction(async (client) => {
      const user = await client.query("SELECT 1 FROM users WHERE id = $1", [userId]);
      if (!user.rowCount) {
        throw new RouteHttpError(404, "User not found");
      }

      const isWildcard = await actorHasWildcard(req.authUser?.id, client);
      if (!isWildcard) {
        if (userId === req.authUser?.id) {
          throw new RouteHttpError(
            403,
            "You cannot modify your own permission overrides",
          );
        }
        if (await isProtectedUser(userId, client)) {
          throw new RouteHttpError(
            403,
            "Only a wildcard-authorized user can modify permissions of a system-role user",
          );
        }
      }

      if (overrides.length) {
        const permissionIds = overrides.map((item) => item.permission_id);
        const permissions = await client.query<{ id: number; code: string }>(
          "SELECT id, code FROM permissions WHERE id = ANY($1::int[])",
          [permissionIds],
        );
        if (permissions.rowCount !== permissionIds.length) {
          throw new RouteHttpError(
            400,
            "overrides contains an unknown permission_id",
          );
        }
        if (!isWildcard) {
          const codeById = new Map(
            permissions.rows.map((permission) => [permission.id, permission.code]),
          );
          const actorPerms = await getActorPermissions(req.authUser?.id, client);
          for (const override of overrides) {
            const code = codeById.get(override.permission_id);
            if (code === "*") {
              throw new RouteHttpError(
                403,
                "Only a wildcard-authorized user can override the wildcard permission",
              );
            }
            if (override.effect === "allow" && (!code || !actorPerms.has(code))) {
              throw new RouteHttpError(
                403,
                "You cannot grant permissions you do not hold",
              );
            }
          }
        }
      }

      await client.query("DELETE FROM user_permissions WHERE user_id = $1", [
        userId,
      ]);
      if (overrides.length) {
        await client.query(
          `INSERT INTO user_permissions (user_id, permission_id, effect)
           SELECT $1, permission_id, effect
           FROM unnest($2::int[], $3::text[]) AS t(permission_id, effect)`,
          [
            userId,
            overrides.map((item) => item.permission_id),
            overrides.map((item) => item.effect),
          ],
        );
      }
    });

    res.json({ user_id: userId, overrides });
  } catch (error) {
    if (error instanceof RouteHttpError) {
      res.status(error.status).json({ message: error.message });
      return;
    }
    next(error);
  }
});

rbacRouter.get("/users/:userId/scopes", userRead, async (req, res, next) => {
  const userId = parseId(req.params.userId, "userId", res);
  if (userId === undefined) return;
  try {
    const user = await pool.query("SELECT 1 FROM users WHERE id = $1", [userId]);
    if (!user.rowCount) {
      res.status(404).json({ message: "User not found" });
      return;
    }
    const result = await pool.query<{
      id: number;
      user_id: number;
      scope_type: string;
      scope_id: string;
    }>(
      `SELECT id, user_id, scope_type, scope_id
       FROM user_scopes WHERE user_id = $1 ORDER BY scope_type, scope_id`,
      [userId],
    );
    res.json(result.rows);
  } catch (error) {
    next(error);
  }
});

rbacRouter.post("/users/:userId/scopes", userManage, async (req, res, next) => {
  const userId = parseId(req.params.userId, "userId", res);
  const body = getBody(req, res);
  if (userId === undefined || !body) return;
  const scopeType = readString(body, "scope_type", res, { required: true, maxLength: 50, pattern: codePattern });
  const scopeId = readString(body, "scope_id", res, { required: true, maxLength: 100 });
  if (res.headersSent || scopeType === undefined || scopeId === undefined) return;
  try {
    const user = await pool.query("SELECT 1 FROM users WHERE id = $1", [userId]);
    if (!user.rowCount) {
      res.status(404).json({ message: "User not found" });
      return;
    }
    const result = await pool.query(
      `INSERT INTO user_scopes (user_id, scope_type, scope_id)
       VALUES ($1, $2, $3)
       RETURNING id, user_id, scope_type, scope_id`,
      [userId, scopeType, scopeId],
    );
    res.status(201).json(result.rows[0]);
  } catch (error) {
    next(error);
  }
});

rbacRouter.patch("/users/:userId/scopes/:scopeId", userManage, async (req, res, next) => {
  const userId = parseId(req.params.userId, "userId", res);
  const scopeId = parseId(req.params.scopeId, "scopeId", res);
  const body = getBody(req, res);
  if (userId === undefined || scopeId === undefined || !body) return;
  if (!("scope_type" in body) && !("scope_id" in body)) {
    res.status(400).json({ message: "At least one updatable field is required" });
    return;
  }

  const currentResult = await pool.query<{ scope_type: string; scope_id: string }>(
    "SELECT scope_type, scope_id FROM user_scopes WHERE user_id = $1 AND id = $2",
    [userId, scopeId],
  ).catch((error: unknown) => {
    next(error);
    return undefined;
  });
  if (!currentResult || res.headersSent) return;
  const current = currentResult.rows[0];
  if (!current) {
    res.status(404).json({ message: "User scope not found" });
    return;
  }

  const scopeType = "scope_type" in body
    ? readString(body, "scope_type", res, { required: true, maxLength: 50, pattern: codePattern })
    : current.scope_type;
  const scopeValue = "scope_id" in body
    ? readString(body, "scope_id", res, { required: true, maxLength: 100 })
    : current.scope_id;
  if (res.headersSent || scopeType === undefined || scopeValue === undefined) return;
  try {
    const result = await pool.query(
      `UPDATE user_scopes SET scope_type = $1, scope_id = $2
       WHERE user_id = $3 AND id = $4
       RETURNING id, user_id, scope_type, scope_id`,
      [scopeType, scopeValue, userId, scopeId],
    );
    res.json(result.rows[0]);
  } catch (error) {
    next(error);
  }
});

rbacRouter.delete("/users/:userId/scopes/:scopeId", userManage, async (req, res, next) => {
  const userId = parseId(req.params.userId, "userId", res);
  const scopeId = parseId(req.params.scopeId, "scopeId", res);
  if (userId === undefined || scopeId === undefined) return;
  try {
    const result = await pool.query(
      "DELETE FROM user_scopes WHERE user_id = $1 AND id = $2 RETURNING id",
      [userId, scopeId],
    );
    if (result.rowCount === 0) {
      res.status(404).json({ message: "User scope not found" });
      return;
    }
    res.status(204).end();
  } catch (error) {
    next(error);
  }
});

  return rbacRouter;
}
