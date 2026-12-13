import { compare } from "bcryptjs";
import { Router } from "express";
import jwt from "jsonwebtoken";
import { pool } from "../../config/db";
import { env } from "../../config/env";
import {
  getUserAccessibleMenuTree,
  getUserRolesAndPermissions,
} from "../../rbac/rbac.service";
import { authenticateToken } from "../../rbac/rbac.middleware";
import type { PublicUser } from "../../rbac/rbac.types";

interface LoginUser extends PublicUser {
  password_hash: string;
}

export const authRouter = Router();

async function buildAccessResponse(user: PublicUser, token: string) {
  const access = await getUserRolesAndPermissions(user.id);
  const menus = await getUserAccessibleMenuTree(user.id, access.permissions);
  return {
    token,
    user,
    roles: access.roles,
    permissions: access.permissions,
    menus,
  };
}

authRouter.post("/login", async (req, res, next) => {
  const { username, password } = req.body as {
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

  try {
    const result = await pool.query<LoginUser>(
      `SELECT id, username, email, full_name, is_active, password_hash
       FROM users
       WHERE username = $1 AND is_active = TRUE`,
      [username.trim()],
    );
    const user = result.rows[0];
    if (!user || !(await compare(password, user.password_hash))) {
      res.status(401).json({ message: "Invalid username or password" });
      return;
    }

    const { password_hash: _passwordHash, ...publicUser } = user;
    const token = jwt.sign({}, env.jwtSecret, {
      subject: String(user.id),
      expiresIn: env.jwtExpiresIn,
    });
    res.json(await buildAccessResponse(publicUser, token));
  } catch (error) {
    next(error);
  }
});

authRouter.get("/me/access", authenticateToken, async (req, res, next) => {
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
