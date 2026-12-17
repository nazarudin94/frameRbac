import type { RequestHandler } from "express";
import jwt from "jsonwebtoken";
import type {
  AuthenticatedUser,
  Queryable,
  RbacConfig,
} from "./rbac.types";

const permissionCodePattern = /^[a-z0-9_]+:[a-z0-9_]+:[a-z0-9_]+$/;

export function createAuthenticateToken(
  config: Pick<RbacConfig, "pool" | "jwtSecret">,
): RequestHandler {
  const { pool, jwtSecret } = config;

  return async (req, res, next) => {
    const authorization = req.header("authorization");
    const [scheme, token, ...extra] = authorization?.split(" ") ?? [];

    if (scheme?.toLowerCase() !== "bearer" || !token || extra.length > 0) {
      res.status(401).json({ message: "Authentication required" });
      return;
    }

    try {
      const payload = jwt.verify(token, jwtSecret, {
        algorithms: ["HS256"],
      });
      if (
        typeof payload === "string" ||
        typeof payload.sub !== "string" ||
        !/^[1-9]\d*$/.test(payload.sub)
      ) {
        res.status(401).json({ message: "Invalid or expired token" });
        return;
      }

      const userId = Number(payload.sub);
      const result = await pool.query<AuthenticatedUser>(
        `SELECT id, username, email, full_name, is_active
         FROM users
         WHERE id = $1 AND is_active = TRUE`,
        [userId],
      );
      const user = result.rows[0];
      if (!user) {
        res.status(401).json({ message: "Invalid or inactive user" });
        return;
      }

      req.authUser = user;
      req.authToken = token;
      next();
    } catch (error) {
      if (error instanceof jwt.JsonWebTokenError) {
        res.status(401).json({ message: "Invalid or expired token" });
        return;
      }
      next(error);
    }
  };
}

export function createRequirePermission(
  db: Queryable,
  code: string,
): RequestHandler {
  if (!permissionCodePattern.test(code)) {
    throw new Error(`Invalid permission code: ${code}`);
  }

  return async (req, res, next) => {
    if (!req.authUser) {
      res.status(401).json({ message: "Authentication required" });
      return;
    }

    try {
      const result = await db.query<{ allowed: boolean }>(
        `SELECT EXISTS (
           SELECT 1
           FROM user_roles ur
           JOIN role_permissions rp ON rp.role_id = ur.role_id
           JOIN permissions p ON p.id = rp.permission_id
           JOIN modules mo ON mo.id = p.module_id
           WHERE ur.user_id = $1
             AND (p.code = '*' OR mo.is_active = TRUE)
             AND p.code IN ($2, '*')
         ) AS allowed`,
        [req.authUser.id, code],
      );

      if (!result.rows[0]?.allowed) {
        res.status(403).json({ message: "Forbidden: insufficient permission" });
        return;
      }
      next();
    } catch (error) {
      next(error);
    }
  };
}

export function createRequireAnyPermission(
  db: Queryable,
  codes: readonly string[],
): RequestHandler {
  if (
    codes.length === 0 ||
    codes.some((code) => !permissionCodePattern.test(code))
  ) {
    throw new Error("At least one valid permission code is required");
  }

  return async (req, res, next) => {
    if (!req.authUser) {
      res.status(401).json({ message: "Authentication required" });
      return;
    }

    try {
      const result = await db.query<{ allowed: boolean }>(
        `SELECT EXISTS (
           SELECT 1
           FROM user_roles ur
           JOIN role_permissions rp ON rp.role_id = ur.role_id
           JOIN permissions p ON p.id = rp.permission_id
           JOIN modules mo ON mo.id = p.module_id
           WHERE ur.user_id = $1
             AND (p.code = '*' OR mo.is_active = TRUE)
             AND (p.code = ANY($2::text[]) OR p.code = '*')
         ) AS allowed`,
        [req.authUser.id, codes],
      );
      if (!result.rows[0]?.allowed) {
        res.status(403).json({ message: "Forbidden: insufficient permission" });
        return;
      }
      next();
    } catch (error) {
      next(error);
    }
  };
}
