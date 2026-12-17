import type {
  MenuNode,
  MenuRecord,
  Queryable,
  Role,
  UserAccess,
} from "./rbac.types";

export async function getUserRolesAndPermissions(
  db: Queryable,
  userId: number,
): Promise<UserAccess> {
  const [rolesResult, permissionsResult] = await Promise.all([
    db.query<Role>(
      `SELECT r.id, r.code, r.name, r.is_system
       FROM user_roles ur
       JOIN roles r ON r.id = ur.role_id
       WHERE ur.user_id = $1
       ORDER BY r.code`,
      [userId],
    ),
    db.query<{ code: string }>(
      `SELECT DISTINCT p.code
       FROM user_roles ur
       JOIN role_permissions rp ON rp.role_id = ur.role_id
       JOIN permissions p ON p.id = rp.permission_id
       JOIN modules mo ON mo.id = p.module_id
       WHERE ur.user_id = $1
         AND (p.code = '*' OR mo.is_active = TRUE)
       ORDER BY p.code`,
      [userId],
    ),
  ]);

  return {
    roles: rolesResult.rows,
    permissions: permissionsResult.rows.map(({ code }) => code),
  };
}

export function buildAccessibleMenuTree(
  menus: readonly MenuRecord[],
  grantedPermissions: readonly string[],
): MenuNode[] {
  const permissionSet = new Set(grantedPermissions);
  const accessible = menus.filter(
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
    if (node.parent_id === null) {
      roots.push(node);
      continue;
    }
    const parent = nodes.get(node.parent_id);
    if (parent) {
      parent.children.push(node);
    }
  }

  const pruneAndSort = (node: MenuNode): boolean => {
    node.children = node.children
      .filter(pruneAndSort)
      .sort((a, b) => a.sort_order - b.sort_order || a.id - b.id);
    return Boolean(node.path) || node.children.length > 0;
  };

  return roots.filter(pruneAndSort);
}

export async function getUserAccessibleMenuTree(
  db: Queryable,
  userId: number,
  permissions?: readonly string[],
): Promise<MenuNode[]> {
  const grantedPermissions =
    permissions ?? (await getUserRolesAndPermissions(db, userId)).permissions;
  const result = await db.query<MenuRecord>(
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

  return buildAccessibleMenuTree(result.rows, grantedPermissions);
}
