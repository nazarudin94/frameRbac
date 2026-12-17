-- Register permissions and navigation for module administration.
BEGIN;

INSERT INTO permissions (module_id, code, description)
SELECT m.id, p.code, p.description
FROM modules m
CROSS JOIN (
    VALUES
        ('core:module:read', 'Melihat daftar modul'),
        ('core:module:manage', 'Membuat, mengubah, dan menghapus modul')
) AS p(code, description)
WHERE m.code = 'core'
ON CONFLICT (code) DO UPDATE
SET module_id = EXCLUDED.module_id,
    description = EXCLUDED.description;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
JOIN permissions p ON p.code IN ('core:module:read', 'core:module:manage')
WHERE r.code = 'admin_rbac'
ON CONFLICT DO NOTHING;

INSERT INTO menus (
    module_id, parent_id, code, label, path, icon, permission_code, sort_order, is_active
)
SELECT
    m.id,
    parent.id,
    'core_modules',
    'Modul',
    '/core/modules',
    'settings-2',
    'core:module:read',
    4,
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
