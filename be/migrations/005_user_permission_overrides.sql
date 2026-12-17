-- Register user-level permission overrides (allow/deny) and User Access Matrix menu.
BEGIN;

CREATE TABLE IF NOT EXISTS user_permissions (
    user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    permission_id INT NOT NULL REFERENCES permissions(id) ON DELETE CASCADE,
    effect VARCHAR(10) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (user_id, permission_id),
    CONSTRAINT chk_user_permissions_effect CHECK (effect IN ('allow', 'deny'))
);

CREATE INDEX IF NOT EXISTS idx_user_permissions_user_id ON user_permissions(user_id);
CREATE INDEX IF NOT EXISTS idx_user_permissions_permission_id ON user_permissions(permission_id);

INSERT INTO menus (
    module_id, parent_id, code, label, path, icon, permission_code, sort_order, is_active
)
SELECT
    m.id,
    parent.id,
    'core_user_access',
    'Hak Akses Pengguna',
    '/core/user-access',
    'shield-check',
    'core:user:read',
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
