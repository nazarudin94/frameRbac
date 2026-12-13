import type { Request } from "express";
import type { QueryResultRow } from "pg";

export interface Role extends QueryResultRow {
  id: number;
  code: string;
  name: string;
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
