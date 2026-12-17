import { compare } from "bcryptjs";
import { Router, type RequestHandler } from "express";
import jwt from "jsonwebtoken";
import {
  getUserAccessibleMenuTree,
  getUserRolesAndPermissions,
} from "../../rbac/rbac.service";
import { createAuthenticateToken } from "../../rbac/rbac.middleware";
import type { PublicUser, RbacConfig } from "../../rbac/rbac.types";

interface LoginUser extends PublicUser {
  password_hash: string;
}

const dummyPasswordHash =
  "$2a$12$R9h/cIPz0gi.URNNX3kh2OPST9/PgBkqquzi.Ss7KIUgO2t0jWMUW";

export function createAuthRouter(
  config: RbacConfig,
  authenticateToken: RequestHandler = createAuthenticateToken(config),
): Router {
  const { pool, jwtSecret } = config;
  const jwtExpiresIn = config.jwtExpiresIn ?? "1d";
  const loginWindowMs = config.loginRateLimit?.windowMs ?? 15 * 60 * 1000;
  const maxLoginAttempts = config.loginRateLimit?.maxAttempts ?? 20;
  const failedLoginAttempts = new Map<
    string,
    { count: number; resetAt: number }
  >();

  const getLoginRateKey = (ip: string | undefined, username: string) =>
    `${ip ?? "unknown"}:${username.toLowerCase()}`;

  const isLoginRateLimited = (key: string, now: number): boolean => {
    const entry = failedLoginAttempts.get(key);
    if (!entry) return false;
    if (now >= entry.resetAt) {
      failedLoginAttempts.delete(key);
      return false;
    }
    return entry.count >= maxLoginAttempts;
  };

  const recordFailedLogin = (key: string, now: number): void => {
    if (failedLoginAttempts.size > 10_000) {
      for (const [k, v] of failedLoginAttempts) {
        if (now >= v.resetAt) failedLoginAttempts.delete(k);
      }
    }
    const entry = failedLoginAttempts.get(key);
    if (!entry || now >= entry.resetAt) {
      failedLoginAttempts.set(key, { count: 1, resetAt: now + loginWindowMs });
      return;
    }
    entry.count += 1;
  };

  async function buildAccessResponse(user: PublicUser, token: string) {
    const access = await getUserRolesAndPermissions(pool, user.id);
    const menus = await getUserAccessibleMenuTree(
      pool,
      user.id,
      access.permissions,
      access.deniedPermissions,
    );
    return {
      token,
      user,
      roles: access.roles,
      permissions: access.permissions,
      denied_permissions: access.deniedPermissions,
      menus,
    };
  }

  const router = Router();

  router.post("/login", async (req, res, next) => {
    const body: unknown = req.body;
    if (typeof body !== "object" || body === null || Array.isArray(body)) {
      res.status(400).json({ message: "username and password are required" });
      return;
    }

    const { username, password } = body as {
      username?: unknown;
      password?: unknown;
    };
    if (
      typeof username !== "string" ||
      typeof password !== "string" ||
      !username.trim() ||
      !password
    ) {
      res.status(400).json({ message: "username and password are required" });
      return;
    }

    const normalizedUsername = username.trim();
    const rateKey = getLoginRateKey(req.ip, normalizedUsername);
    const now = Date.now();
    if (isLoginRateLimited(rateKey, now)) {
      res.status(429).json({
        message: "Too many failed login attempts. Please try again later.",
      });
      return;
    }

    try {
      const result = await pool.query<LoginUser>(
        `SELECT id, username, email, full_name, is_active, password_hash
         FROM users
         WHERE username = $1 AND is_active = TRUE`,
        [normalizedUsername],
      );
      const user = result.rows[0];
      const passwordMatches = user
        ? await compare(password, user.password_hash)
        : (await compare(password, dummyPasswordHash), false);
      if (!user || !passwordMatches) {
        recordFailedLogin(rateKey, Date.now());
        res.status(401).json({ message: "Invalid username or password" });
        return;
      }

      failedLoginAttempts.delete(rateKey);
      const { password_hash: _passwordHash, ...publicUser } = user;
      const token = jwt.sign({}, jwtSecret, {
        algorithm: "HS256",
        subject: String(user.id),
        expiresIn: jwtExpiresIn,
      });
      res.json(await buildAccessResponse(publicUser, token));
    } catch (error) {
      next(error);
    }
  });

  router.get("/me/access", authenticateToken, async (req, res, next) => {
    try {
      if (!req.authUser || !req.authToken) {
        res.status(401).json({ message: "Authentication required" });
        return;
      }
      res.json(await buildAccessResponse(req.authUser, req.authToken));
    } catch (error) {
      next(error);
    }
  });

  return router;
}
