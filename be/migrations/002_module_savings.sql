-- 002_module_savings.sql
-- Idempotent RBAC metadata (module, roles, permissions, menus) for multi-module RBAC testing
-- Note: Contains strictly RBAC registry data (no business tables).

BEGIN;

-- 1. Register Savings Module
INSERT INTO modules (code, name, icon, sort_order, is_active)
VALUES ('savings', 'Tabungan Siswa', 'piggy-bank', 10, TRUE)
ON CONFLICT (code) DO UPDATE
SET name = EXCLUDED.name,
    icon = EXCLUDED.icon,
    sort_order = EXCLUDED.sort_order,
    is_active = EXCLUDED.is_active,
    updated_at = NOW();

-- 2. Register Sample School Roles
INSERT INTO roles (code, name, is_system)
VALUES
    ('bendahara', 'Bendahara Sekolah', FALSE),
    ('wali_kelas', 'Wali Kelas', FALSE)
ON CONFLICT (code) DO UPDATE
SET name = EXCLUDED.name,
    is_system = EXCLUDED.is_system,
    updated_at = NOW();

-- 3. Register Savings Permissions (<module>:<resource>:<action>)
INSERT INTO permissions (module_id, code, description)
SELECT m.id, p.code, p.description
FROM modules m
CROSS JOIN (
    VALUES
        ('savings:account:read', 'Melihat daftar dan saldo rekening tabungan siswa'),
        ('savings:account:create', 'Membuka rekening tabungan siswa baru'),
        ('savings:transaction:read', 'Melihat riwayat transaksi setoran dan penarikan'),
        ('savings:transaction:create', 'Mencatat transaksi setoran atau penarikan tabungan'),
        ('savings:report:read', 'Melihat laporan rekap tabungan siswa')
) AS p(code, description)
WHERE m.code = 'savings'
ON CONFLICT (code) DO UPDATE
SET module_id = EXCLUDED.module_id,
    description = EXCLUDED.description;

-- 4. Map Permissions to Roles
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
JOIN permissions p ON p.code IN (
    'savings:account:read',
    'savings:account:create',
    'savings:transaction:read',
    'savings:transaction:create',
    'savings:report:read'
)
WHERE r.code = 'bendahara'
ON CONFLICT DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
JOIN permissions p ON p.code IN (
    'savings:account:read',
    'savings:report:read'
)
WHERE r.code = 'wali_kelas'
ON CONFLICT DO NOTHING;

-- 5. Register Multi-level Menu Tree for Savings Module
INSERT INTO menus (module_id, parent_id, code, label, path, icon, permission_code, sort_order, is_active)
SELECT m.id, NULL, 'savings_root', 'Tabungan Siswa', NULL, 'piggy-bank', NULL, 10, TRUE
FROM modules m
WHERE m.code = 'savings'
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
SELECT
    m.id,
    root.id,
    item.code,
    item.label,
    item.path,
    item.icon,
    item.permission_code,
    item.sort_order,
    TRUE
FROM modules m
JOIN menus root ON root.code = 'savings_root'
CROSS JOIN (
    VALUES
        ('savings_accounts', 'Rekening Siswa', '/savings/accounts', 'wallet', 'savings:account:read', 1),
        ('savings_tx_group', 'Transaksi', NULL, 'arrow-left-right', NULL, 2),
        ('savings_reports', 'Laporan Tabungan', '/savings/reports', 'file-bar-chart', 'savings:report:read', 3)
) AS item(code, label, path, icon, permission_code, sort_order)
WHERE m.code = 'savings'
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
SELECT
    m.id,
    tx_group.id,
    item.code,
    item.label,
    item.path,
    item.icon,
    item.permission_code,
    item.sort_order,
    TRUE
FROM modules m
JOIN menus tx_group ON tx_group.code = 'savings_tx_group'
CROSS JOIN (
    VALUES
        ('savings_tx_list', 'Riwayat Transaksi', '/savings/transactions', 'list', 'savings:transaction:read', 1),
        ('savings_tx_create', 'Setor / Tarik', '/savings/transactions/new', 'plus-circle', 'savings:transaction:create', 2)
) AS item(code, label, path, icon, permission_code, sort_order)
WHERE m.code = 'savings'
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
