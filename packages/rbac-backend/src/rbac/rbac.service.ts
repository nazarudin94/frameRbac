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
  const [rolesResult, permissionsResult, deniedResult] = await Promise.all([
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
       FROM (
         SELECT p.id, p.code, p.module_id
         FROM user_roles ur
         JOIN role_permissions rp ON rp.role_id = ur.role_id
         JOIN permissions p ON p.id = rp.permission_id
         WHERE ur.user_id = $1
         UNION
         SELECT p.id, p.code, p.module_id
         FROM user_permissions up
         JOIN permissions p ON p.id = up.permission_id
         WHERE up.user_id = $1 AND up.effect = 'allow'
       ) p
       JOIN modules mo ON mo.id = p.module_id
       WHERE (p.code = '*' OR mo.is_active = TRUE)
         AND NOT EXISTS (
           SELECT 1
           FROM user_permissions ud
           JOIN permissions pd ON pd.id = ud.permission_id
           WHERE ud.user_id = $1
             AND ud.effect = 'deny'
             AND pd.code IN (p.code, '*')
         )
       ORDER BY p.code`,
      [userId],
    ),
    db.query<{ code: string }>(
      `SELECT DISTINCT p.code
       FROM user_permissions up
       JOIN permissions p ON p.id = up.permission_id
       WHERE up.user_id = $1
         AND up.effect = 'deny'
       ORDER BY p.code`,
      [userId],
    ),
  ]);

  return {
    roles: rolesResult.rows,
    permissions: permissionsResult.rows.map(({ code }) => code),
    deniedPermissions: deniedResult.rows.map(({ code }) => code),
  };
}

export function buildAccessibleMenuTree(
  menus: readonly MenuRecord[],
  grantedPermissions: readonly string[],
  deniedPermissions: readonly string[] = [],
): MenuNode[] {
  const permissionSet = new Set(grantedPermissions);
  const deniedSet = new Set(deniedPermissions);
  const wildcardDenied = deniedSet.has("*");
  const accessible = menus.filter((menu) => {
    if (menu.permission_code === null) return true;
    if (wildcardDenied || deniedSet.has(menu.permission_code)) return false;
    return permissionSet.has("*") || permissionSet.has(menu.permission_code);
  });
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
  deniedPermissions?: readonly string[],
): Promise<MenuNode[]> {
  let grantedPermissions = permissions;
  let effectiveDenied = deniedPermissions;
  if (grantedPermissions === undefined || effectiveDenied === undefined) {
    const access = await getUserRolesAndPermissions(db, userId);
    grantedPermissions ??= access.permissions;
    effectiveDenied ??= access.deniedPermissions;
  }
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

  return buildAccessibleMenuTree(
    result.rows,
    grantedPermissions,
    effectiveDenied,
  );
}
