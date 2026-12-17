import {
  Check,
  KeyRound,
  LoaderCircle,
  Pencil,
  Plus,
  Shield,
  Trash2,
  X,
} from "lucide-react";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useAuth } from "../../auth/AuthProvider";
import { apiRequest } from "../../lib/api";
import type { Role, UserScope, AccessUser } from "../../types/rbac";
import {
  ResourceManager,
  type ResourceConfig,
  type ResourceRecord,
} from "./ResourceManager";

const userConfig: ResourceConfig = {
  title: "Pengguna",
  description: "Kelola identitas, status akun, dan cakupan akses pengguna.",
  endpoint: "/rbac/users",
  readPermission: "core:user:read",
  managePermission: "core:user:manage",
  searchFields: ["username", "email", "full_name"],
  createLabel: "Tambah pengguna",
  fields: [
    { name: "full_name", label: "Nama lengkap", type: "text", requiredOnCreate: true },
    { name: "username", label: "Username", type: "text", requiredOnCreate: true },
    { name: "email", label: "Email", type: "email", requiredOnCreate: true },
    {
      name: "password",
      label: "Password",
      type: "password",
      requiredOnCreate: true,
      minLength: 12,
      hint: "Minimal 12 karakter. Saat edit, kosongkan jika tidak ingin mengganti password.",
    },
    { name: "is_active", label: "Akun aktif", type: "checkbox", defaultValue: true },
  ],
  columns: [
    {
      key: "full_name",
      label: "PENGGUNA",
      render: (row) => (
        <div className="identity-cell">
          <div className="avatar avatar--table">
            {String(row.full_name ?? "U").slice(0, 1).toUpperCase()}
          </div>
          <div>
            <strong>{String(row.full_name ?? "—")}</strong>
            <small>@{String(row.username ?? "")}</small>
          </div>
        </div>
      ),
    },
    { key: "email", label: "EMAIL" },
    {
      key: "is_active",
      label: "STATUS",
      render: (row) => (
        <span className={`status-pill${row.is_active ? " status-pill--active" : " status-pill--muted"}`}>
          <span className="status-dot" />
          {row.is_active ? "Aktif" : "Nonaktif"}
        </span>
      ),
    },
    { key: "created_at", label: "DIBUAT" },
  ],
};

export function UsersPage() {
  const [selectedUser, setSelectedUser] = useState<AccessUser | null>(null);

  return (
    <>
      <ResourceManager
        config={userConfig}
        manageAction={{
          label: "Kelola role dan scope",
          icon: <Shield size={15} />,
          onClick: (row: ResourceRecord) => setSelectedUser({
            id: row.id,
            username: String(row.username ?? ""),
            email: String(row.email ?? ""),
            full_name: String(row.full_name ?? ""),
            is_active: Boolean(row.is_active),
          }),
        }}
      />
      {selectedUser && (
        <UserAccessDialog
          user={selectedUser}
          onClose={() => setSelectedUser(null)}
        />
      )}
    </>
  );
}

function UserAccessDialog({
  user,
  onClose,
}: {
  user: AccessUser;
  onClose: () => void;
}) {
  const { refreshAccess } = useAuth();
  const [tab, setTab] = useState<"roles" | "scopes">("roles");
  const [roles, setRoles] = useState<Role[]>([]);
  const [selectedRoleIds, setSelectedRoleIds] = useState<number[]>([]);
  const [scopes, setScopes] = useState<UserScope[]>([]);
  const [scopeType, setScopeType] = useState("");
  const [scopeValue, setScopeValue] = useState("");
  const [editingScope, setEditingScope] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const loadRoles = useCallback(async () => {
    const [allRoles, assigned] = await Promise.all([
      apiRequest<Role[]>("/rbac/roles"),
      apiRequest<Role[]>(`/rbac/users/${user.id}/roles`),
    ]);
    setRoles(allRoles);
    setSelectedRoleIds(assigned.map((role) => role.id));
  }, [user.id]);

  const loadScopes = useCallback(async () => {
    setScopes(await apiRequest<UserScope[]>(`/rbac/users/${user.id}/scopes`));
  }, [user.id]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    const load = tab === "roles" ? loadRoles : loadScopes;
    load()
      .catch((reason: unknown) => {
        if (active) setError(reason instanceof Error ? reason.message : "Gagal memuat data akses.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [loadRoles, loadScopes, tab]);

  const saveRoles = async () => {
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      await apiRequest(`/rbac/users/${user.id}/roles`, {
        method: "PUT",
        body: JSON.stringify({ role_ids: selectedRoleIds }),
      });
      void refreshAccess().catch(() => {});
      setSuccess("Role pengguna berhasil diperbarui.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Gagal menyimpan role.");
    } finally {
      setSaving(false);
    }
  };

  const submitScope = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const endpoint = editingScope
        ? `/rbac/users/${user.id}/scopes/${editingScope}`
        : `/rbac/users/${user.id}/scopes`;
      await apiRequest(endpoint, {
        method: editingScope ? "PATCH" : "POST",
        body: JSON.stringify({ scope_type: scopeType, scope_id: scopeValue }),
      });
      setScopeType("");
      setScopeValue("");
      setEditingScope(null);
      await loadScopes();
      setSuccess(editingScope ? "Scope diperbarui." : "Scope ditambahkan.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Gagal menyimpan scope.");
    } finally {
      setSaving(false);
    }
  };

  const removeScope = async (scope: UserScope) => {
    if (!window.confirm(`Hapus scope ${scope.scope_type}:${scope.scope_id}?`)) return;
    setError(null);
    try {
      await apiRequest(`/rbac/users/${user.id}/scopes/${scope.id}`, { method: "DELETE" });
      await loadScopes();
      setSuccess("Scope dihapus.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Gagal menghapus scope.");
    }
  };

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget && !saving) onClose();
    }}>
      <section className="modal-card access-modal" role="dialog" aria-modal="true" aria-labelledby="access-modal-title">
        <div className="modal-heading">
          <div>
            <p className="eyebrow">ACCESS CONFIGURATION</p>
            <h3 id="access-modal-title">{user.full_name}</h3>
            <p className="modal-subtitle">@{user.username} · {user.email}</p>
          </div>
          <button className="icon-button" onClick={onClose} aria-label="Tutup">
            <X size={18} />
          </button>
        </div>

        <div className="dialog-tabs">
          <button className={tab === "roles" ? "dialog-tab dialog-tab--active" : "dialog-tab"} onClick={() => setTab("roles")}>
            <KeyRound size={15} /> Roles
          </button>
          <button className={tab === "scopes" ? "dialog-tab dialog-tab--active" : "dialog-tab"} onClick={() => setTab("scopes")}>
            <Shield size={15} /> User scopes
          </button>
        </div>

        {error && <div className="notice notice--error"><X size={16} />{error}</div>}
        {success && <div className="notice notice--success"><Check size={16} />{success}</div>}
        {loading ? (
          <div className="dialog-loading"><LoaderCircle className="spin" size={20} /> Memuat konfigurasi...</div>
        ) : tab === "roles" ? (
          <>
            <div className="checkbox-list">
              {roles.map((role) => (
                <label className="permission-check" key={role.id}>
                  <input
                    type="checkbox"
                    checked={selectedRoleIds.includes(role.id)}
                    onChange={(event) =>
                      setSelectedRoleIds((current) =>
                        event.target.checked
                          ? [...current, role.id]
                          : current.filter((id) => id !== role.id),
                      )
                    }
                  />
                  <span className="checkmark"><Check size={12} /></span>
                  <span className="check-copy">
                    <strong>{role.name}</strong>
                    <small>{role.code}{role.is_system ? " · system role" : ""}</small>
                  </span>
                  {role.is_system && <span className="mini-badge">SYSTEM</span>}
                </label>
              ))}
              {roles.length === 0 && <p className="muted">Belum ada role.</p>}
            </div>
            <div className="modal-actions">
              <button className="button button--secondary" onClick={onClose}>Tutup</button>
              <button className="button button--primary" disabled={saving} onClick={() => void saveRoles()}>
                {saving ? <LoaderCircle size={16} className="spin" /> : <Check size={16} />}
                Simpan role
              </button>
            </div>
          </>
        ) : (
          <div className="scope-manager">
            <form className="scope-form" onSubmit={(event) => void submitScope(event)}>
              <label>
                Tipe scope
                <input
                  value={scopeType}
                  onChange={(event) => setScopeType(event.target.value)}
                  placeholder="contoh: school"
                  required
                />
              </label>
              <label>
                Scope ID
                <input
                  value={scopeValue}
                  onChange={(event) => setScopeValue(event.target.value)}
                  placeholder="contoh: campus-01"
                  required
                />
              </label>
              <button className="button button--primary" disabled={saving}>
                {saving ? <LoaderCircle size={16} className="spin" /> : <Plus size={16} />}
                {editingScope ? "Perbarui" : "Tambah"}
              </button>
              {editingScope && (
                <button
                  type="button"
                  className="button button--secondary"
                  onClick={() => {
                    setEditingScope(null);
                    setScopeType("");
                    setScopeValue("");
                  }}
                >
                  Batal
                </button>
              )}
            </form>
            <div className="scope-list">
              {scopes.map((scope) => (
                <div className="scope-row" key={scope.id}>
                  <div className="scope-mark"><Shield size={15} /></div>
                  <div className="scope-copy">
                    <strong>{scope.scope_type}</strong>
                    <span>{scope.scope_id}</span>
                  </div>
                  <button
                    className="icon-button row-action-button"
                    title="Edit scope"
                    onClick={() => {
                      setEditingScope(scope.id);
                      setScopeType(scope.scope_type);
                      setScopeValue(scope.scope_id);
                    }}
                  >
                    <Pencil size={15} />
                  </button>
                  <button
                    className="icon-button row-action-button row-action-button--danger"
                    title="Hapus scope"
                    onClick={() => void removeScope(scope)}
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              ))}
              {!scopes.length && <div className="empty-inline">Belum ada scope untuk pengguna ini.</div>}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
