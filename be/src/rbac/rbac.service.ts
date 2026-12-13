import { pool } from "../config/db";
import type { MenuNode, MenuRecord, Role } from "./rbac.types";

export interface UserAccess {
  roles: Role[];
  permissions: string[];
}

export async function getUserRolesAndPermissions(
  userId: number,
): Promise<UserAccess> {
  const [rolesResult, permissionsResult] = await Promise.all([
    pool.query<Role>(
      `SELECT r.id, r.code, r.name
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
       WHERE ur.user_id = $1
       ORDER BY p.code`,
      [userId],
    ),
  ]);

  return {
    roles: rolesResult.rows,
    permissions: permissionsResult.rows.map(({ code }) => code),
  };
}

export async function getUserAccessibleMenuTree(
  userId: number,
  permissions?: readonly string[],
): Promise<MenuNode[]> {
  const grantedPermissions =
    permissions ?? (await getUserRolesAndPermissions(userId)).permissions;
  const result = await pool.query<MenuRecord>(
    `SELECT
       m.id,
       m.module_id,
       mo.code AS module_code,
       mo.name AS module_name,
       m.parent_id,
       m.code,
       m.label,
       m.path,
       m.icon,
       m.permission_code,
       m.sort_order
     FROM menus m
     JOIN modules mo ON mo.id = m.module_id
     WHERE m.is_active = TRUE
       AND mo.is_active = TRUE
     ORDER BY mo.sort_order, m.sort_order, m.id`,
  );

  const permissionSet = new Set(grantedPermissions);
  const accessible = result.rows.filter(
    (menu) =>
      menu.permission_code === null ||
      permissionSet.has("*") ||
      permissionSet.has(menu.permission_code),
  );
  const nodes = new Map<number, MenuNode>();

  for (const menu of accessible) {
    nodes.set(menu.id, { ...menu, children: [] });
  }

  const roots: MenuNode[] = [];
  for (const node of nodes.values()) {
    const parent = node.parent_id === null ? undefined : nodes.get(node.parent_id);
    if (parent) {
      parent.children.push(node);
    } else {
      roots.push(node);
    }
  }

  const pruneEmptyFolders = (node: MenuNode): boolean => {
    node.children = node.children.filter(pruneEmptyFolders);
    return Boolean(node.path) || node.children.length > 0;
  };

  return roots.filter(pruneEmptyFolders);
}
