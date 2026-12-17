import {
  Check,
  KeyRound,
  LoaderCircle,
  LockKeyhole,
  Shield,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useAuth } from "../../auth/AuthProvider";
import { apiRequest } from "../../lib/api";
import type { ModuleRecord, PermissionRecord, Role } from "../../types/rbac";
import {
  ResourceManager,
  type ResourceConfig,
  type ResourceRecord,
} from "./ResourceManager";

const rolesConfig: ResourceConfig = {
  title: "Roles",
  description: "Bentuk role yang dapat digunakan lintas modul dan aplikasi.",
  endpoint: "/rbac/roles",
  readPermission: "core:role:read",
  managePermission: "core:role:manage",
  searchFields: ["code", "name"],
  createLabel: "Buat role",
  fields: [
    { name: "name", label: "Nama role", type: "text", requiredOnCreate: true },
    { name: "code", label: "Kode role", type: "text", requiredOnCreate: true, hint: "Gunakan huruf kecil, angka, dan underscore." },
    { name: "is_system", label: "System role", type: "checkbox", defaultValue: false, hint: "Pengelolaan system role memerlukan permission wildcard." },
  ],
  columns: [
    {
      key: "name",
      label: "ROLE",
      render: (row) => (
        <div className="role-name-cell">
          <div className="table-icon table-icon--violet"><KeyRound size={16} /></div>
          <div>
            <strong>{String(row.name ?? "—")}</strong>
            <small>{String(row.code ?? "")}</small>
          </div>
        </div>
      ),
    },
    {
      key: "is_system",
      label: "TIPE",
      render: (row) =>
        row.is_system ? (
          <span className="mini-badge">SYSTEM</span>
        ) : (
          <span className="status-pill status-pill--muted">Custom</span>
        ),
    },
    { key: "created_at", label: "DIBUAT" },
  ],
};

const permissionsConfig: ResourceConfig = {
  title: "Permissions",
  description: "Daftarkan aksi yang dapat diberikan kepada role.",
  endpoint: "/rbac/permissions",
  readPermission: "core:role:read",
  managePermission: "core:role:manage",
  searchFields: ["code", "description", "module_code"],
  createLabel: "Tambah permission",
  fields: [
    {
      name: "module_id",
      label: "Modul",
      type: "select",
      numeric: true,
      requiredOnCreate: true,
      loadOptions: async () => {
        const modules = await apiRequest<ModuleRecord[]>("/rbac/modules");
        return modules.map((module) => ({
          value: String(module.id),
          label: `${module.name} (${module.code})`,
        }));
      },
    },
    {
      name: "code",
      label: "Permission code",
      type: "text",
      requiredOnCreate: true,
      hint: "Format wajib: module:resource:action, misalnya finance:tuition:verify.",
    },
    { name: "description", label: "Deskripsi", type: "textarea" },
  ],
  columns: [
    {
      key: "module_name",
      label: "MODUL",
      render: (row) => (
        <span className="module-tag">
          <span className="module-tag-dot" />
          {String(row.module_code ?? "—")}
        </span>
      ),
    },
    {
      key: "code",
      label: "PERMISSION",
      render: (row) => <code className="permission-code">{String(row.code ?? "")}</code>,
    },
    { key: "description", label: "DESKRIPSI" },
  ],
};

export function RolesPage() {
  const [tab, setTab] = useState<"roles" | "permissions">("roles");
  const [selectedRole, setSelectedRole] = useState<Role | null>(null);

  return (
    <section>
      <div className="page-heading page-heading--compact">
        <div>
          <p className="eyebrow">RBAC CONTROL PLANE</p>
          <h2>Roles & permissions</h2>
          <p className="page-description">Atur koleksi role dan hak akses untuk seluruh modul.</p>
        </div>
      </div>
      <div className="segmented-tabs">
        <button
          className={tab === "roles" ? "segmented-tab segmented-tab--active" : "segmented-tab"}
          onClick={() => setTab("roles")}
        >
          <KeyRound size={15} /> Roles
        </button>
        <button
          className={tab === "permissions" ? "segmented-tab segmented-tab--active" : "segmented-tab"}
          onClick={() => setTab("permissions")}
        >
          <LockKeyhole size={15} /> Permissions
        </button>
      </div>
      {tab === "roles" ? (
        <ResourceManager
          config={rolesConfig}
          manageAction={{
            label: "Atur permissions",
            icon: <Shield size={15} />,
            onClick: (row: ResourceRecord) => setSelectedRole({
              id: row.id,
              code: String(row.code ?? ""),
              name: String(row.name ?? ""),
              is_system: Boolean(row.is_system),
            }),
          }}
        />
      ) : (
        <ResourceManager config={permissionsConfig} />
      )}
      {selectedRole && (
        <RolePermissionsDialog
          role={selectedRole}
          onClose={() => setSelectedRole(null)}
        />
      )}
    </section>
  );
}

function RolePermissionsDialog({
  role,
  onClose,
}: {
  role: Role;
  onClose: () => void;
}) {
  const { refreshAccess } = useAuth();
  const [permissions, setPermissions] = useState<PermissionRecord[]>([]);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    Promise.all([
      apiRequest<PermissionRecord[]>("/rbac/permissions"),
      apiRequest<PermissionRecord[]>(`/rbac/roles/${role.id}/permissions`),
    ])
      .then(([allPermissions, assigned]) => {
        if (!active) return;
        setPermissions(allPermissions);
        setSelectedIds(assigned.map((permission) => permission.id));
      })
      .catch((reason: unknown) => {
        if (active) setError(reason instanceof Error ? reason.message : "Gagal memuat permissions.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [role.id]);

  const groupedPermissions = useMemo(() => {
    const groups = new Map<string, PermissionRecord[]>();
    for (const permission of permissions) {
      const current = groups.get(permission.module_name) ?? [];
      current.push(permission);
      groups.set(permission.module_name, current);
    }
    return [...groups.entries()];
  }, [permissions]);

  const save = useCallback(async () => {
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      await apiRequest(`/rbac/roles/${role.id}/permissions`, {
        method: "PUT",
        body: JSON.stringify({ permission_ids: selectedIds }),
      });
      void refreshAccess().catch(() => {});
      setSuccess("Permissions role berhasil diperbarui.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Gagal menyimpan permissions.");
    } finally {
      setSaving(false);
    }
  }, [refreshAccess, role.id, selectedIds]);

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget && !saving) onClose();
    }}>
      <section className="modal-card permission-modal" role="dialog" aria-modal="true" aria-labelledby="permission-modal-title">
        <div className="modal-heading">
          <div>
            <p className="eyebrow">ROLE ACCESS</p>
            <h3 id="permission-modal-title">{role.name}</h3>
            <p className="modal-subtitle">{role.code} · pilih permission yang diberikan</p>
          </div>
          <button className="icon-button" onClick={onClose} aria-label="Tutup">
            <X size={18} />
          </button>
        </div>
        {error && <div className="notice notice--error"><X size={16} />{error}</div>}
        {success && <div className="notice notice--success"><Check size={16} />{success}</div>}
        {loading ? (
          <div className="dialog-loading"><LoaderCircle className="spin" size={20} /> Memuat permissions...</div>
        ) : (
          <div className="permission-groups">
            {groupedPermissions.map(([moduleName, group]) => (
              <section className="permission-group" key={moduleName}>
                <div className="permission-group-heading">
                  <span className="module-tag-dot" />
                  <strong>{moduleName}</strong>
                  <span>{group.length} permissions</span>
                </div>
                {group.map((permission) => (
                  <label className="permission-check" key={permission.id}>
                    <input
                      type="checkbox"
                      checked={selectedIds.includes(permission.id)}
                      onChange={(event) =>
                        setSelectedIds((current) =>
                          event.target.checked
                            ? [...current, permission.id]
                            : current.filter((id) => id !== permission.id),
                        )
                      }
                    />
                    <span className="checkmark"><Check size={12} /></span>
                    <span className="check-copy">
                      <strong>{permission.code}</strong>
                      <small>{permission.description || "No description"}</small>
                    </span>
                    {permission.code === "*" && <span className="mini-badge mini-badge--danger">FULL ACCESS</span>}
                  </label>
                ))}
              </section>
            ))}
            {!permissions.length && <div className="empty-inline">Belum ada permission terdaftar.</div>}
          </div>
        )}
        {!loading && (
          <div className="modal-actions">
            <button className="button button--secondary" onClick={onClose}>Tutup</button>
            <button className="button button--primary" disabled={saving} onClick={() => void save()}>
              {saving ? <LoaderCircle size={16} className="spin" /> : <Check size={16} />}
              Simpan permissions
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
