-- 001_rbac_core.sql
-- Idempotent core RBAC schema & initial RBAC metadata for frameRbac

BEGIN;

-- 1. Modules
CREATE TABLE IF NOT EXISTS modules (
    id SERIAL PRIMARY KEY,
    code VARCHAR(50) NOT NULL UNIQUE,
    name VARCHAR(100) NOT NULL,
    icon VARCHAR(50),
    sort_order INT NOT NULL DEFAULT 0,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Users
CREATE TABLE IF NOT EXISTS users (
    id SERIAL PRIMARY KEY,
    username VARCHAR(50) NOT NULL UNIQUE,
    email VARCHAR(120) NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    full_name VARCHAR(120) NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Roles
CREATE TABLE IF NOT EXISTS roles (
    id SERIAL PRIMARY KEY,
    code VARCHAR(50) NOT NULL UNIQUE,
    name VARCHAR(100) NOT NULL,
    is_system BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. User Roles (M:N)
CREATE TABLE IF NOT EXISTS user_roles (
    user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role_id INT NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
    PRIMARY KEY (user_id, role_id)
);

-- 5. Permissions (<module>:<resource>:<action> or '*' wildcard)
CREATE TABLE IF NOT EXISTS permissions (
    id SERIAL PRIMARY KEY,
    module_id INT NOT NULL REFERENCES modules(id) ON DELETE CASCADE,
    code VARCHAR(120) NOT NULL UNIQUE,
    description TEXT,
    CONSTRAINT chk_permissions_code_format
        CHECK (code = '*' OR code ~ '^[a-z0-9_]+:[a-z0-9_]+:[a-z0-9_]+$')
);

-- 6. Role Permissions (M:N)
CREATE TABLE IF NOT EXISTS role_permissions (
    role_id INT NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
    permission_id INT NOT NULL REFERENCES permissions(id) ON DELETE CASCADE,
    PRIMARY KEY (role_id, permission_id)
);

-- 7. Menus (hierarchical multi-module menu tree)
CREATE TABLE IF NOT EXISTS menus (
    id SERIAL PRIMARY KEY,
    module_id INT NOT NULL REFERENCES modules(id) ON DELETE CASCADE,
    parent_id INT REFERENCES menus(id) ON DELETE CASCADE,
    code VARCHAR(100) NOT NULL UNIQUE,
    label VARCHAR(120) NOT NULL,
    path VARCHAR(255),
    icon VARCHAR(50),
    permission_code VARCHAR(120),
    sort_order INT NOT NULL DEFAULT 0,
    is_active BOOLEAN NOT NULL DEFAULT TRUE
);

-- 8. User Scopes (row-level / unit-level scoping)
CREATE TABLE IF NOT EXISTS user_scopes (
    id SERIAL PRIMARY KEY,
    user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    scope_type VARCHAR(50) NOT NULL,
    scope_id VARCHAR(100) NOT NULL,
    CONSTRAINT uq_user_scopes_unique UNIQUE (user_id, scope_type, scope_id)
);

-- Helpful indexes for RBAC lookups
CREATE INDEX IF NOT EXISTS idx_user_roles_user_id ON user_roles(user_id);
CREATE INDEX IF NOT EXISTS idx_user_roles_role_id ON user_roles(role_id);
CREATE INDEX IF NOT EXISTS idx_permissions_module_id ON permissions(module_id);
CREATE INDEX IF NOT EXISTS idx_role_permissions_role_id ON role_permissions(role_id);
CREATE INDEX IF NOT EXISTS idx_role_permissions_permission_id ON role_permissions(permission_id);
CREATE INDEX IF NOT EXISTS idx_menus_module_id ON menus(module_id);
CREATE INDEX IF NOT EXISTS idx_menus_parent_id ON menus(parent_id);
CREATE INDEX IF NOT EXISTS idx_menus_permission_code ON menus(permission_code);
CREATE INDEX IF NOT EXISTS idx_user_scopes_user_id ON user_scopes(user_id);

-- ============================================================================
-- Seed Core RBAC Metadata (Idempotent)
-- ============================================================================

INSERT INTO modules (code, name, icon, sort_order, is_active)
VALUES ('core', 'Sistem & RBAC', 'shield', 1, TRUE)
ON CONFLICT (code) DO UPDATE
SET name = EXCLUDED.name,
    icon = EXCLUDED.icon,
    sort_order = EXCLUDED.sort_order,
    is_active = EXCLUDED.is_active,
    updated_at = NOW();

INSERT INTO roles (code, name, is_system)
VALUES
    ('superadmin', 'Super Administrator', TRUE),
    ('admin_rbac', 'Admin Hak Akses', TRUE)
ON CONFLICT (code) DO UPDATE
SET name = EXCLUDED.name,
    is_system = EXCLUDED.is_system,
    updated_at = NOW();

INSERT INTO permissions (module_id, code, description)
SELECT m.id, p.code, p.description
FROM modules m
CROSS JOIN (
    VALUES
        ('*', 'Akses penuh ke seluruh modul dan fitur (wildcard)'),
        ('core:dashboard:read', 'Melihat halaman ringkasan dashboard'),
        ('core:user:read', 'Melihat daftar pengguna'),
        ('core:user:manage', 'Mengelola akun pengguna dan penetapan role'),
        ('core:role:read', 'Melihat daftar role dan permission'),
        ('core:role:manage', 'Mengelola role dan penetapan permission'),
        ('core:menu:read', 'Melihat konfigurasi menu'),
        ('core:menu:manage', 'Mengelola struktur menu multi-modul')
) AS p(code, description)
WHERE m.code = 'core'
ON CONFLICT (code) DO UPDATE
SET module_id = EXCLUDED.module_id,
    description = EXCLUDED.description;

-- Grant '*' to superadmin
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
JOIN permissions p ON p.code = '*'
WHERE r.code = 'superadmin'
ON CONFLICT DO NOTHING;

-- Grant core RBAC permissions to admin_rbac
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
JOIN permissions p ON p.code IN (
    'core:dashboard:read',
    'core:user:read',
    'core:user:manage',
    'core:role:read',
    'core:role:manage',
    'core:menu:read',
    'core:menu:manage'
)
WHERE r.code = 'admin_rbac'
ON CONFLICT DO NOTHING;

-- Seed Core Menus (root & parent folder)
INSERT INTO menus (module_id, parent_id, code, label, path, icon, permission_code, sort_order, is_active)
SELECT m.id, NULL, 'core_dashboard', 'Dashboard', '/dashboard', 'layout-dashboard', NULL, 1, TRUE
FROM modules m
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

INSERT INTO menus (module_id, parent_id, code, label, path, icon, permission_code, sort_order, is_active)
SELECT m.id, NULL, 'core_rbac_group', 'Manajemen Akses', NULL, 'shield', NULL, 90, TRUE
FROM modules m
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

-- Seed Core Child Menus
INSERT INTO menus (module_id, parent_id, code, label, path, icon, permission_code, sort_order, is_active)
SELECT
    m.id,
    parent.id,
    child.code,
    child.label,
    child.path,
    child.icon,
    child.permission_code,
    child.sort_order,
    TRUE
FROM modules m
JOIN menus parent ON parent.code = 'core_rbac_group'
CROSS JOIN (
    VALUES
        ('core_users', 'Pengguna', '/core/users', 'users', 'core:user:read', 1),
        ('core_roles', 'Role & Permission', '/core/roles', 'key-round', 'core:role:read', 2),
        ('core_menus', 'Konfigurasi Menu', '/core/menus', 'menu', 'core:menu:read', 3)
) AS child(code, label, path, icon, permission_code, sort_order)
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
