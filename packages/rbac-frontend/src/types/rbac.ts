export interface AccessUser {
  id: number;
  username: string;
  email: string;
  full_name: string;
  is_active: boolean;
}

export interface Role {
  id: number;
  code: string;
  name: string;
  is_system: boolean;
}

export interface MenuNode {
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
  children: MenuNode[];
}

export interface AccessPayload {
  token: string;
  user: AccessUser;
  roles: Role[];
  permissions: string[];
  menus: MenuNode[];
}

export interface RoleAccessUser {
  id: number;
  username: string;
  full_name: string;
  is_active: boolean;
}

export interface RoleAccessMenuEntry {
  id: number;
  module_id: number;
  module_code: string;
  module_name: string;
  parent_id: number | null;
  code: string;
  label: string;
  path: string | null;
  icon: string | null;
  permission_id: number | null;
  permission_code: string | null;
  sort_order: number;
  is_active: boolean;
  directly_granted: boolean;
  has_access: boolean;
}

export interface RoleAccessMatrix {
  role: Role;
  has_wildcard: boolean;
  users: RoleAccessUser[];
  permission_ids: number[];
  permissions: string[];
  menus: RoleAccessMenuEntry[];
}

export interface ModuleRecord {
  id: number;
  code: string;
  name: string;
  icon: string | null;
  sort_order: number;
  is_active: boolean;
}

export interface PermissionRecord {
  id: number;
  module_id: number;
  module_code: string;
  module_name: string;
  code: string;
  description: string | null;
}

export interface UserScope {
  id: number;
  user_id: number;
  scope_type: string;
  scope_id: string;
}

export function hasPermission(
  permissions: readonly string[],
  required: string,
): boolean {
  return permissions.includes("*") || permissions.includes(required);
}
