import fs from "node:fs";
import path from "node:path";
import { createAuthRouter } from "./modules/auth/auth.routes";
import { createRbacRouter } from "./modules/rbac/rbac.routes";
import { createRbacErrorHandler } from "./rbac/rbac.error";
import {
  createAuthenticateToken,
  createRequireAnyPermission,
  createRequirePermission,
} from "./rbac/rbac.middleware";
import {
  buildAccessibleMenuTree,
  getUserAccessibleMenuTree,
  getUserRolesAndPermissions,
} from "./rbac/rbac.service";
import type { RbacConfig, RbacInstance } from "./rbac/rbac.types";

export const RBAC_MIGRATIONS_DIR = path.resolve(__dirname, "..", "migrations");

export function getRbacMigrationFiles(): string[] {
  if (!fs.existsSync(RBAC_MIGRATIONS_DIR)) return [];
  return fs
    .readdirSync(RBAC_MIGRATIONS_DIR)
    .filter((file) => file.endsWith(".sql"))
    .sort()
    .map((file) => path.join(RBAC_MIGRATIONS_DIR, file));
}

export function createRbac(config: RbacConfig): RbacInstance {
  const authenticateToken = createAuthenticateToken(config);
  const requirePermission = (code: string) =>
    createRequirePermission(config.pool, code);
  const requireAnyPermission = (codes: readonly string[]) =>
    createRequireAnyPermission(config.pool, codes);

  return {
    authenticateToken,
    requirePermission,
    requireAnyPermission,
    authRouter: createAuthRouter(config, authenticateToken),
    rbacRouter: createRbacRouter(config, authenticateToken),
    getUserRolesAndPermissions: (userId: number) =>
      getUserRolesAndPermissions(config.pool, userId),
    getUserAccessibleMenuTree: (
      userId: number,
      permissions?: readonly string[],
      deniedPermissions?: readonly string[],
    ) => getUserAccessibleMenuTree(config.pool, userId, permissions, deniedPermissions),
  };
}

export {
  buildAccessibleMenuTree,
  createAuthenticateToken,
  createAuthRouter,
  createRbacErrorHandler,
  createRbacRouter,
  createRequireAnyPermission,
  createRequirePermission,
  getUserAccessibleMenuTree,
  getUserRolesAndPermissions,
};
export { rbacOpenApiPaths, rbacOpenApiSchemas } from "./swagger";
export type { RbacErrorHandlerOptions } from "./rbac/rbac.error";
export type {
  AuthenticatedRequest,
  AuthenticatedUser,
  LoginRateLimitOptions,
  MenuNode,
  MenuRecord,
  PermissionOverrideEffect,
  PublicUser,
  Queryable,
  RbacConfig,
  RbacInstance,
  Role,
  UserAccess,
  UserPermissionOverride,
} from "./rbac/rbac.types";
