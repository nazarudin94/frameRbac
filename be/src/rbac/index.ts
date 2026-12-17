import { createRbac } from "@nazarudin94/framerbac-backend";
import { pool } from "../config/db";
import { env } from "../config/env";

export const rbac = createRbac({
  pool,
  jwtSecret: env.jwtSecret,
  jwtExpiresIn: env.jwtExpiresIn,
});

export const {
  authenticateToken,
  requirePermission,
  requireAnyPermission,
  authRouter,
  rbacRouter,
  getUserRolesAndPermissions,
  getUserAccessibleMenuTree,
} = rbac;
