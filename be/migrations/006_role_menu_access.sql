-- Switch menu access matrix from user-level override to pure role-based menu access.
BEGIN;

DELETE FROM menus WHERE code = 'core_user_access';

INSERT INTO menus (
    module_id, parent_id, code, label, path, icon, permission_code, sort_order, is_active
)
SELECT
    m.id,
    parent.id,
    'core_role_access',
    'Akses Menu Role',
    '/core/role-access',
    'shield-check',
    'core:role:read',
    5,
    TRUE
FROM modules m
JOIN menus parent ON parent.code = 'core_rbac_group'
WHERE m.code = 'core'
ON CONFLICT (code) DO UPDATE
SET module_id = EXCLUDED.module_id,
    parent_id = EXCLUDED.parent_id,
    label = EXCLUDED.label,
    path = EXCLUDED.path,
    icon = EXCLUDED.icon,
    permission_code = EXCLUDED.permission_code,
    sort_order = EXCLUDED.sort_order,
    is_active = EXCLUDED.is_active;

COMMIT;
