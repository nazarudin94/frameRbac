import type { Request, RequestHandler, Router } from "express";
import type { SignOptions } from "jsonwebtoken";
import type { Pool, PoolClient, QueryResultRow } from "pg";

export type Queryable = Pick<Pool, "query"> | Pick<PoolClient, "query">;

export interface Role extends QueryResultRow {
  id: number;
  code: string;
  name: string;
  is_system: boolean;
}

export interface PublicUser extends QueryResultRow {
  id: number;
  username: string;
  email: string;
  full_name: string;
  is_active: boolean;
}

export interface AuthenticatedUser extends PublicUser {}

export interface MenuRecord extends QueryResultRow {
  id: number;
  module_id: number;
  module_code: string;
  module_name: string;
  parent_id: number | null;
  code: string;
  label: string;
  path: string | null;
  icon: string | null;
  permission_code: string | null;
  sort_order: number;
}

export interface MenuNode extends MenuRecord {
  children: MenuNode[];
}

export type PermissionOverrideEffect = "allow" | "deny";

export interface UserPermissionOverride extends QueryResultRow {
  permission_id: number;
  permission_code: string;
  effect: PermissionOverrideEffect;
}

export interface UserAccess {
  roles: Role[];
  permissions: string[];
  deniedPermissions: string[];
}

export interface LoginRateLimitOptions {
  windowMs?: number;
  maxAttempts?: number;
}

export interface RbacConfig {
  pool: Pool;
  jwtSecret: string;
  jwtExpiresIn?: NonNullable<SignOptions["expiresIn"]>;
  loginRateLimit?: LoginRateLimitOptions;
}

export interface RbacInstance {
  authenticateToken: RequestHandler;
  requirePermission: (code: string) => RequestHandler;
  requireAnyPermission: (codes: readonly string[]) => RequestHandler;
  authRouter: Router;
  rbacRouter: Router;
  getUserRolesAndPermissions: (userId: number) => Promise<UserAccess>;
  getUserAccessibleMenuTree: (
    userId: number,
    permissions?: readonly string[],
    deniedPermissions?: readonly string[],
  ) => Promise<MenuNode[]>;
}

declare global {
  namespace Express {
    interface Request {
      authUser?: AuthenticatedUser;
      authToken?: string;
    }
  }
}

export type AuthenticatedRequest = Request & {
  authUser: AuthenticatedUser;
  authToken: string;
};
