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

export type PermissionOverrideEffect = "allow" | "deny";

export interface UserPermissionOverride {
  permission_id: number;
  permission_code: string;
  effect: PermissionOverrideEffect;
}

export interface AccessPayload {
  token: string;
  user: AccessUser;
  roles: Role[];
  permissions: string[];
  denied_permissions?: string[];
  menus: MenuNode[];
}

export interface UserAccessMenuEntry {
  id: number;
  module_id: number;
  module_code: string;
  module_name: string;
  module_is_active: boolean;
  parent_id: number | null;
  code: string;
  label: string;
  path: string | null;
  icon: string | null;
  permission_id: number | null;
  permission_code: string | null;
  sort_order: number;
  is_active: boolean;
  granted_by_role: boolean;
  override_effect: PermissionOverrideEffect | null;
  has_access: boolean;
}

export interface UserAccessMatrix {
  user: AccessUser;
  roles: Role[];
  has_wildcard: boolean;
  role_permissions: string[];
  overrides: UserPermissionOverride[];
  effective_permissions: string[];
  denied_permissions: string[];
  menus: UserAccessMenuEntry[];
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
  deniedPermissions?: readonly string[],
): boolean {
  if (
    deniedPermissions?.includes("*") ||
    deniedPermissions?.includes(required)
  ) {
    return false;
  }
  return permissions.includes("*") || permissions.includes(required);
}
