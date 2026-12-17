import {
  Check,
  FolderTree,
  Info,
  KeyRound,
  LoaderCircle,
  Lock,
  RefreshCw,
  Search,
  ShieldCheck,
  Users,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useAuth } from "../../auth/AuthProvider";
import { apiRequest } from "../../lib/api";
import {
  hasPermission,
  type Role,
  type RoleAccessMatrix,
  type RoleAccessMenuEntry,
} from "../../types/rbac";

interface RoleMenuNode extends RoleAccessMenuEntry {
  children: RoleMenuNode[];
}

type MatrixFilter = "all" | "allowed" | "denied";

function buildModuleMenuTrees(
  menus: readonly RoleAccessMenuEntry[],
): Array<{
  moduleCode: string;
  moduleName: string;
  permissionIds: number[];
  roots: RoleMenuNode[];
}> {
  const byModule = new Map<
    string,
    { moduleCode: string; moduleName: string; items: RoleAccessMenuEntry[] }
  >();
  for (const menu of menus) {
    const existing = byModule.get(menu.module_code);
    if (existing) {
      existing.items.push(menu);
    } else {
      byModule.set(menu.module_code, {
        moduleCode: menu.module_code,
        moduleName: menu.module_name,
        items: [menu],
      });
    }
  }

  const groups: Array<{
    moduleCode: string;
    moduleName: string;
    permissionIds: number[];
    roots: RoleMenuNode[];
  }> = [];

  for (const group of byModule.values()) {
    const nodes = new Map<number, RoleMenuNode>();
    const permIdSet = new Set<number>();
    for (const item of group.items) {
      nodes.set(item.id, { ...item, children: [] });
      if (item.permission_id !== null && item.permission_code !== null) {
        permIdSet.add(item.permission_id);
      }
    }
    const roots: RoleMenuNode[] = [];
    for (const node of nodes.values()) {
      if (node.parent_id !== null) {
        const parent = nodes.get(node.parent_id);
        if (parent) {
          parent.children.push(node);
          continue;
        }
      }
      roots.push(node);
    }
    groups.push({
      moduleCode: group.moduleCode,
      moduleName: group.moduleName,
      permissionIds: [...permIdSet],
      roots,
    });
  }

  return groups;
}

function serializeIds(ids: ReadonlySet<number>): string {
  return [...ids].sort((a, b) => a - b).join(",");
}

export function RoleAccessPage() {
  const { access, refreshAccess } = useAuth();
  const canManage = Boolean(
    access && hasPermission(access.permissions, "core:role:manage"),
  );

  const [roles, setRoles] = useState<Role[]>([]);
  const [rolesLoading, setRolesLoading] = useState(true);
  const [roleSearch, setRoleSearch] = useState("");
  const [selectedRoleId, setSelectedRoleId] = useState<number | null>(null);

  const [matrix, setMatrix] = useState<RoleAccessMatrix | null>(null);
  const [matrixLoading, setMatrixLoading] = useState(false);
  const [draftPermissionIds, setDraftPermissionIds] = useState<Set<number>>(
    new Set(),
  );
  const [menuSearch, setMenuSearch] = useState("");
  const [filter, setFilter] = useState<MatrixFilter>("all");
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{
    kind: "success" | "error";
    text: string;
  } | null>(null);

  const loadRoles = useCallback(async () => {
    setRolesLoading(true);
    try {
      const list = await apiRequest<Role[]>("/rbac/roles");
      setRoles(list);
      setSelectedRoleId((current) => {
        if (current !== null && list.some((item) => item.id === current)) {
          return current;
        }
        return list[0]?.id ?? null;
      });
    } catch (error) {
      setNotice({
        kind: "error",
        text:
          error instanceof Error ? error.message : "Gagal memuat daftar role.",
      });
    } finally {
      setRolesLoading(false);
    }
  }, []);

  const loadRoleMatrix = useCallback(async (roleId: number) => {
    setMatrixLoading(true);
    setNotice(null);
    try {
      const data = await apiRequest<RoleAccessMatrix>(
        `/rbac/roles/${roleId}/access`,
      );
      setMatrix(data);
      setDraftPermissionIds(new Set(data.permission_ids));
    } catch (error) {
      setMatrix(null);
      setNotice({
        kind: "error",
        text:
          error instanceof Error
            ? error.message
            : "Gagal memuat akses menu role.",
      });
    } finally {
      setMatrixLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadRoles();
  }, [loadRoles]);

  useEffect(() => {
    if (selectedRoleId !== null) {
      void loadRoleMatrix(selectedRoleId);
    } else {
      setMatrix(null);
    }
  }, [loadRoleMatrix, selectedRoleId]);

  const visibleRoles = useMemo(() => {
    const query = roleSearch.trim().toLocaleLowerCase();
    if (!query) return roles;
    return roles.filter((role) =>
      [role.name, role.code].some((field) =>
        field.toLocaleLowerCase().includes(query),
      ),
    );
  }, [roleSearch, roles]);

  const savedPermissionSet = useMemo(
    () => new Set(matrix?.permission_ids ?? []),
    [matrix],
  );
  const isDirty = Boolean(
    matrix &&
      serializeIds(savedPermissionSet) !== serializeIds(draftPermissionIds),
  );

  const menuPermissionIdSet = useMemo(() => {
    const ids = new Set<number>();
    for (const menu of matrix?.menus ?? []) {
      if (menu.permission_id !== null) ids.add(menu.permission_id);
    }
    return ids;
  }, [matrix]);

  const getMenuAccess = useCallback(
    (menu: RoleAccessMenuEntry): boolean => {
      if (menu.permission_code === null || menu.permission_id === null) {
        return true;
      }
      if (matrix?.has_wildcard) return true;
      return draftPermissionIds.has(menu.permission_id);
    },
    [draftPermissionIds, matrix?.has_wildcard],
  );

  const toggleMenu = useCallback(
    (menu: RoleAccessMenuEntry, nextAllowed: boolean) => {
      if (menu.permission_id === null || menu.permission_code === null) return;
      setDraftPermissionIds((current) => {
        const next = new Set(current);
        if (nextAllowed) {
          next.add(menu.permission_id!);
        } else {
          next.delete(menu.permission_id!);
        }
        return next;
      });
    },
    [],
  );

  const toggleModulePermissions = useCallback(
    (permissionIds: readonly number[], nextAllowed: boolean) => {
      setDraftPermissionIds((current) => {
        const next = new Set(current);
        for (const permissionId of permissionIds) {
          if (nextAllowed) {
            next.add(permissionId);
          } else {
            next.delete(permissionId);
          }
        }
        return next;
      });
    },
    [],
  );

  const stats = useMemo(() => {
    if (!matrix) {
      return {
        accessibleMenus: 0,
        totalMenus: 0,
        extraPermissions: 0,
        userCount: 0,
      };
    }
    const leafMenus = matrix.menus.filter((item) => Boolean(item.path));
    const accessibleMenus = leafMenus.filter((item) =>
      getMenuAccess(item),
    ).length;
    let extraPermissions = 0;
    for (const permissionId of draftPermissionIds) {
      if (!menuPermissionIdSet.has(permissionId)) {
        extraPermissions += 1;
      }
    }
    return {
      accessibleMenus,
      totalMenus: leafMenus.length,
      extraPermissions,
      userCount: matrix.users.length,
    };
  }, [draftPermissionIds, getMenuAccess, matrix, menuPermissionIdSet]);

  const moduleGroups = useMemo(() => {
    if (!matrix) return [];
    const groups = buildModuleMenuTrees(matrix.menus);
    const query = menuSearch.trim().toLocaleLowerCase();

    const matchesNode = (node: RoleMenuNode): boolean => {
      const allowed = getMenuAccess(node);
      const queryMatch =
        !query ||
        [node.label, node.code, node.path ?? "", node.permission_code ?? ""].some(
          (value) => value.toLocaleLowerCase().includes(query),
        );
      const filterMatch =
        filter === "all" ||
        (filter === "allowed" && Boolean(node.path) && allowed) ||
        (filter === "denied" && Boolean(node.path) && !allowed);

      return queryMatch && filterMatch;
    };

    const filterTree = (nodes: RoleMenuNode[]): RoleMenuNode[] => {
      const result: RoleMenuNode[] = [];
      for (const node of nodes) {
        const filteredChildren = filterTree(node.children);
        if (matchesNode(node) || filteredChildren.length > 0) {
          result.push({ ...node, children: filteredChildren });
        }
      }
      return result;
    };

    return groups
      .map((group) => ({ ...group, roots: filterTree(group.roots) }))
      .filter((group) => group.roots.length > 0);
  }, [filter, getMenuAccess, matrix, menuSearch]);

  const saveRoleMenus = async () => {
    if (!matrix) return;
    setSaving(true);
    setNotice(null);
    try {
      await apiRequest(`/rbac/roles/${matrix.role.id}/permissions`, {
        method: "PUT",
        body: JSON.stringify({ permission_ids: [...draftPermissionIds] }),
      });
      await loadRoleMatrix(matrix.role.id);
      void refreshAccess().catch(() => {});
      setNotice({
        kind: "success",
        text: `Akses menu untuk role ${matrix.role.name} berhasil diperbarui.`,
      });
    } catch (error) {
      setNotice({
        kind: "error",
        text:
          error instanceof Error
            ? error.message
            : "Gagal menyimpan akses menu role.",
      });
    } finally {
      setSaving(false);
    }
  };

  const revertDraft = () => {
    if (!matrix) return;
    setDraftPermissionIds(new Set(matrix.permission_ids));
  };

  const isEditable = Boolean(canManage && matrix && !matrix.has_wildcard);

  const renderMenuNode = (node: RoleMenuNode, depth = 0) => {
    const isFolder = !node.path && node.permission_code === null;
    const isPublic = Boolean(node.path) && node.permission_code === null;
    const allowed = getMenuAccess(node);
    const wasAllowed =
      node.permission_id !== null
        ? savedPermissionSet.has(node.permission_id)
        : true;
    const changed =
      !matrix?.has_wildcard &&
      node.permission_id !== null &&
      allowed !== wasAllowed;

    return (
      <div
        key={node.id}
        className={`access-tree-branch${depth > 0 ? " access-tree-branch--nested" : ""}`}
      >
        {isFolder ? (
          <div className="access-tree-folder">
            <FolderTree size={14} />
            <strong>{node.label}</strong>
            <small>Folder otomatis tampil bila ada submenu aktif</small>
          </div>
        ) : isPublic ? (
          <div className="access-menu-row access-menu-row--public">
            <span className="access-menu-lock" aria-hidden="true">
              <Lock size={13} />
            </span>
            <div className="access-menu-copy">
              <strong>{node.label}</strong>
              <div className="access-menu-meta">
                {node.path && <code className="route-code">{node.path}</code>}
                <span className="status-pill status-pill--muted">
                  Publik (Semua Role)
                </span>
              </div>
            </div>
          </div>
        ) : (
          <label
            className={`access-menu-row${!isEditable ? " access-menu-row--readonly" : ""}${changed && allowed ? " access-menu-row--allow" : ""}${changed && !allowed ? " access-menu-row--deny" : ""}`}
          >
            <input
              type="checkbox"
              checked={allowed}
              disabled={!isEditable || node.permission_id === null}
              onChange={(event) => toggleMenu(node, event.target.checked)}
            />
            <span className="checkmark">
              <Check size={12} />
            </span>
            <div className="access-menu-copy">
              <strong>{node.label}</strong>
              <div className="access-menu-meta">
                {node.path && <code className="route-code">{node.path}</code>}
                {node.permission_code && (
                  <code className="permission-code">{node.permission_code}</code>
                )}
              </div>
            </div>
            <div className="access-menu-badges">
              {matrix?.has_wildcard ? (
                <span className="access-badge access-badge--role">
                  Wildcard *
                </span>
              ) : changed && allowed ? (
                <span className="access-badge access-badge--allow">
                  + Akan ditambahkan
                </span>
              ) : changed && !allowed ? (
                <span className="access-badge access-badge--deny">
                  − Akan dicabut
                </span>
              ) : allowed ? (
                <span className="access-badge access-badge--role">
                  Diizinkan
                </span>
              ) : (
                <span className="access-badge access-badge--none">
                  Tidak ada akses
                </span>
              )}
            </div>
          </label>
        )}
        {node.children.length > 0 && (
          <div className="access-tree-children">
            {node.children.map((child) => renderMenuNode(child, depth + 1))}
          </div>
        )}
      </div>
    );
  };

  return (
    <section className="resource-page">
      <div className="page-heading page-heading--compact">
        <div>
          <p className="eyebrow">RBAC CONTROL PLANE</p>
          <h2>Akses menu role</h2>
          <p className="page-description">
            Pilih role untuk melihat dan mengatur menu apa saja yang dapat
            diakses. Perubahan langsung berlaku ke seluruh pengguna dalam role
            tersebut.
          </p>
        </div>
        <button
          className="icon-button refresh-button"
          title="Muat ulang"
          onClick={() => {
            void loadRoles();
            if (selectedRoleId !== null) void loadRoleMatrix(selectedRoleId);
          }}
        >
          <RefreshCw
            size={16}
            className={rolesLoading || matrixLoading ? "spin" : ""}
          />
        </button>
      </div>

      {notice && (
        <div className={`notice notice--${notice.kind}`} role="status">
          {notice.kind === "success" ? <Check size={16} /> : <X size={16} />}
          <span>{notice.text}</span>
          <button
            className="icon-button notice-dismiss"
            aria-label="Tutup notifikasi"
            onClick={() => setNotice(null)}
          >
            <X size={15} />
          </button>
        </div>
      )}

      <div className="user-access-layout">
        <aside className="resource-card user-access-sidebar">
          <div className="user-access-panel-head">
            <div className="table-title">
              <span className="table-title-mark">
                <KeyRound size={16} />
              </span>
              <strong>Daftar role</strong>
              <span className="count-badge">{roles.length}</span>
            </div>
            <label className="search-field search-field--full">
              <Search size={15} />
              <input
                value={roleSearch}
                onChange={(event) => setRoleSearch(event.target.value)}
                placeholder="Cari role..."
                aria-label="Cari role"
              />
            </label>
          </div>
          <div className="user-access-list">
            {rolesLoading ? (
              <div className="dialog-loading">
                <LoaderCircle className="spin" size={18} /> Memuat role...
              </div>
            ) : visibleRoles.length === 0 ? (
              <div className="empty-inline">Role tidak ditemukan.</div>
            ) : (
              visibleRoles.map((role) => (
                <button
                  type="button"
                  key={role.id}
                  className={`user-select-item${selectedRoleId === role.id ? " user-select-item--active" : ""}`}
                  onClick={() => setSelectedRoleId(role.id)}
                >
                  <div className="table-icon table-icon--violet">
                    <KeyRound size={15} />
                  </div>
                  <div className="user-select-copy">
                    <strong>{role.name}</strong>
                    <small>{role.code}</small>
                  </div>
                  {role.is_system && <span className="mini-badge">SYSTEM</span>}
                </button>
              ))
            )}
          </div>
        </aside>

        <div className="resource-card user-access-detail">
          {matrixLoading || !matrix ? (
            <div className="dialog-loading">
              {matrixLoading ? (
                <>
                  <LoaderCircle className="spin" size={20} /> Memuat akses menu
                  role...
                </>
              ) : (
                "Pilih role di sebelah kiri untuk melihat dan mengatur menu yang dapat diakses."
              )}
            </div>
          ) : (
            <>
              <div className="user-access-summary">
                <div>
                  <div className="user-access-identity">
                    <h3>{matrix.role.name}</h3>
                    <code className="permission-code">{matrix.role.code}</code>
                    {matrix.role.is_system && (
                      <span className="mini-badge">SYSTEM</span>
                    )}
                    {matrix.has_wildcard && (
                      <span className="mini-badge mini-badge--danger">
                        WILDCARD *
                      </span>
                    )}
                  </div>
                  <div className="role-chip-list">
                    {matrix.users.map((user) => (
                      <span className="role-chip" key={user.id}>
                        <Users size={12} /> {user.full_name} (@{user.username})
                      </span>
                    ))}
                    {matrix.users.length === 0 && (
                      <span className="muted">
                        Belum ada pengguna yang menggunakan role ini.
                      </span>
                    )}
                  </div>
                </div>
                <div className="user-access-counters">
                  <div>
                    <strong>
                      {stats.accessibleMenus}/{stats.totalMenus}
                    </strong>
                    <span>Menu aktif</span>
                  </div>
                  <div>
                    <strong>{stats.extraPermissions}</strong>
                    <span>Izin aksi lain</span>
                  </div>
                  <div>
                    <strong>{stats.userCount}</strong>
                    <span>Pengguna</span>
                  </div>
                </div>
              </div>

              {matrix.has_wildcard && (
                <div className="role-wildcard-banner">
                  <Info size={16} />
                  <span>
                    Role ini memiliki izin wildcard (<code>*</code>) sehingga
                    otomatis mengakses seluruh menu aktif. Kelola izin wildcard
                    melalui halaman <strong>Role &amp; Permission</strong>.
                  </span>
                </div>
              )}

              <div className="user-access-toolbar">
                <label className="search-field">
                  <Search size={15} />
                  <input
                    value={menuSearch}
                    onChange={(event) => setMenuSearch(event.target.value)}
                    placeholder="Cari menu, path, atau permission..."
                    aria-label="Cari menu"
                  />
                </label>
                <div className="segmented-tabs segmented-tabs--compact">
                  <button
                    type="button"
                    className={
                      filter === "all"
                        ? "segmented-tab segmented-tab--active"
                        : "segmented-tab"
                    }
                    onClick={() => setFilter("all")}
                  >
                    Semua
                  </button>
                  <button
                    type="button"
                    className={
                      filter === "allowed"
                        ? "segmented-tab segmented-tab--active"
                        : "segmented-tab"
                    }
                    onClick={() => setFilter("allowed")}
                  >
                    Diizinkan
                  </button>
                  <button
                    type="button"
                    className={
                      filter === "denied"
                        ? "segmented-tab segmented-tab--active"
                        : "segmented-tab"
                    }
                    onClick={() => setFilter("denied")}
                  >
                    Belum diizinkan
                  </button>
                </div>
              </div>

              <div className="user-access-modules">
                {moduleGroups.length === 0 ? (
                  <div className="empty-inline">
                    Tidak ada menu yang cocok dengan filter ini.
                  </div>
                ) : (
                  moduleGroups.map((group) => {
                    const allSelected =
                      group.permissionIds.length > 0 &&
                      group.permissionIds.every((id) =>
                        draftPermissionIds.has(id),
                      );
                    return (
                      <section
                        className="access-module-group"
                        key={group.moduleCode}
                      >
                        <div className="permission-group-heading access-module-heading">
                          <div className="access-module-heading-title">
                            <span className="module-tag-dot" />
                            <strong>{group.moduleName}</strong>
                            <span>{group.moduleCode}</span>
                          </div>
                          {isEditable && group.permissionIds.length > 0 && (
                            <button
                              type="button"
                              className="module-toggle-button"
                              onClick={() =>
                                toggleModulePermissions(
                                  group.permissionIds,
                                  !allSelected,
                                )
                              }
                            >
                              {allSelected ? "Lepas semua" : "Pilih semua"}
                            </button>
                          )}
                        </div>
                        <div className="access-tree">
                          {group.roots.map((root) => renderMenuNode(root))}
                        </div>
                      </section>
                    );
                  })
                )}
              </div>

              {isEditable && (
                <div className="user-access-footer">
                  <div className="user-access-footer-note">
                    <ShieldCheck size={15} />
                    <span>
                      Izin aksi non-menu (seperti <code>create</code> /{" "}
                      <code>manage</code>) tetap dipertahankan saat menyimpan.
                    </span>
                  </div>
                  <div className="user-access-actions">
                    {isDirty && (
                      <button
                        type="button"
                        className="button button--secondary"
                        disabled={saving}
                        onClick={revertDraft}
                      >
                        Batal
                      </button>
                    )}
                    <button
                      type="button"
                      className="button button--primary"
                      disabled={saving || !isDirty}
                      onClick={() => void saveRoleMenus()}
                    >
                      {saving ? (
                        <LoaderCircle size={16} className="spin" />
                      ) : (
                        <Check size={16} />
                      )}
                      {saving ? "Menyimpan..." : "Simpan akses menu"}
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </section>
  );
}
