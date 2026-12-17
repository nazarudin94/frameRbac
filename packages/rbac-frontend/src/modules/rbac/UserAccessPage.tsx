import {
  Check,
  FolderTree,
  KeyRound,
  LoaderCircle,
  Lock,
  RefreshCw,
  RotateCcw,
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
  type AccessUser,
  type PermissionOverrideEffect,
  type UserAccessMatrix,
  type UserAccessMenuEntry,
} from "../../types/rbac";

interface MenuMatrixNode extends UserAccessMenuEntry {
  children: MenuMatrixNode[];
}

type MatrixFilter = "all" | "accessible" | "overridden";

function buildModuleMenuTrees(
  menus: readonly UserAccessMenuEntry[],
): Array<{ moduleCode: string; moduleName: string; roots: MenuMatrixNode[] }> {
  const byModule = new Map<
    string,
    { moduleCode: string; moduleName: string; items: UserAccessMenuEntry[] }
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
    roots: MenuMatrixNode[];
  }> = [];

  for (const group of byModule.values()) {
    const nodes = new Map<number, MenuMatrixNode>();
    for (const item of group.items) {
      nodes.set(item.id, { ...item, children: [] });
    }
    const roots: MenuMatrixNode[] = [];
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
      roots,
    });
  }

  return groups;
}

function serializeOverrideMap(
  map: Map<number, PermissionOverrideEffect>,
): string {
  return [...map.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([id, effect]) => `${id}:${effect}`)
    .join("|");
}

export function UserAccessPage() {
  const { access, refreshAccess } = useAuth();
  const canManage = Boolean(
    access &&
      hasPermission(
        access.permissions,
        "core:user:manage",
        access.denied_permissions,
      ),
  );

  const [users, setUsers] = useState<AccessUser[]>([]);
  const [usersLoading, setUsersLoading] = useState(true);
  const [userSearch, setUserSearch] = useState("");
  const [selectedUserId, setSelectedUserId] = useState<number | null>(null);

  const [matrix, setMatrix] = useState<UserAccessMatrix | null>(null);
  const [matrixLoading, setMatrixLoading] = useState(false);
  const [draftOverrides, setDraftOverrides] = useState<
    Map<number, PermissionOverrideEffect>
  >(new Map());
  const [menuSearch, setMenuSearch] = useState("");
  const [filter, setFilter] = useState<MatrixFilter>("all");
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{
    kind: "success" | "error";
    text: string;
  } | null>(null);

  const loadUsers = useCallback(async () => {
    setUsersLoading(true);
    try {
      const list = await apiRequest<AccessUser[]>("/rbac/users");
      setUsers(list);
      setSelectedUserId((current) => {
        if (current !== null && list.some((item) => item.id === current)) {
          return current;
        }
        return list[0]?.id ?? null;
      });
    } catch (error) {
      setNotice({
        kind: "error",
        text:
          error instanceof Error
            ? error.message
            : "Gagal memuat daftar pengguna.",
      });
    } finally {
      setUsersLoading(false);
    }
  }, []);

  const loadUserMatrix = useCallback(async (userId: number) => {
    setMatrixLoading(true);
    setNotice(null);
    try {
      const data = await apiRequest<UserAccessMatrix>(
        `/rbac/users/${userId}/access`,
      );
      setMatrix(data);
      setDraftOverrides(
        new Map(
          data.overrides.map((item) => [item.permission_id, item.effect]),
        ),
      );
    } catch (error) {
      setMatrix(null);
      setNotice({
        kind: "error",
        text:
          error instanceof Error
            ? error.message
            : "Gagal memuat hak akses pengguna.",
      });
    } finally {
      setMatrixLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

  useEffect(() => {
    if (selectedUserId !== null) {
      void loadUserMatrix(selectedUserId);
    } else {
      setMatrix(null);
    }
  }, [loadUserMatrix, selectedUserId]);

  const visibleUsers = useMemo(() => {
    const query = userSearch.trim().toLocaleLowerCase();
    if (!query) return users;
    return users.filter((user) =>
      [user.full_name, user.username, user.email].some((field) =>
        field.toLocaleLowerCase().includes(query),
      ),
    );
  }, [userSearch, users]);

  const savedSignature = useMemo(() => {
    if (!matrix) return "";
    return serializeOverrideMap(
      new Map(
        matrix.overrides.map((item) => [item.permission_id, item.effect]),
      ),
    );
  }, [matrix]);

  const draftSignature = useMemo(
    () => serializeOverrideMap(draftOverrides),
    [draftOverrides],
  );
  const isDirty = Boolean(matrix && savedSignature !== draftSignature);

  const getEffectiveAccess = useCallback(
    (menu: UserAccessMenuEntry): boolean => {
      if (menu.permission_code === null || menu.permission_id === null) {
        return true;
      }
      const override = draftOverrides.get(menu.permission_id);
      if (override === "allow") return true;
      if (override === "deny") return false;
      return menu.granted_by_role;
    },
    [draftOverrides],
  );

  const toggleMenuAccess = useCallback(
    (menu: UserAccessMenuEntry, nextAllowed: boolean) => {
      if (menu.permission_id === null || menu.permission_code === null) return;
      setDraftOverrides((current) => {
        const next = new Map(current);
        if (nextAllowed === menu.granted_by_role) {
          next.delete(menu.permission_id!);
        } else {
          next.set(menu.permission_id!, nextAllowed ? "allow" : "deny");
        }
        return next;
      });
    },
    [],
  );

  const stats = useMemo(() => {
    if (!matrix) return { accessibleMenus: 0, totalMenus: 0, allows: 0, denies: 0 };
    const leafMenus = matrix.menus.filter((item) => Boolean(item.path));
    const accessibleMenus = leafMenus.filter((item) =>
      getEffectiveAccess(item),
    ).length;
    let allows = 0;
    let denies = 0;
    for (const effect of draftOverrides.values()) {
      if (effect === "allow") allows += 1;
      else denies += 1;
    }
    return {
      accessibleMenus,
      totalMenus: leafMenus.length,
      allows,
      denies,
    };
  }, [draftOverrides, getEffectiveAccess, matrix]);

  const moduleGroups = useMemo(() => {
    if (!matrix) return [];
    const groups = buildModuleMenuTrees(matrix.menus);
    const query = menuSearch.trim().toLocaleLowerCase();

    const matchesNode = (node: MenuMatrixNode): boolean => {
      const override =
        node.permission_id !== null
          ? (draftOverrides.get(node.permission_id) ?? null)
          : null;
      const effective = getEffectiveAccess(node);

      const queryMatch =
        !query ||
        [node.label, node.code, node.path ?? "", node.permission_code ?? ""].some(
          (value) => value.toLocaleLowerCase().includes(query),
        );
      const filterMatch =
        filter === "all" ||
        (filter === "accessible" && Boolean(node.path) && effective) ||
        (filter === "overridden" && override !== null);

      return queryMatch && filterMatch;
    };

    const filterTree = (nodes: MenuMatrixNode[]): MenuMatrixNode[] => {
      const result: MenuMatrixNode[] = [];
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
  }, [draftOverrides, filter, getEffectiveAccess, matrix, menuSearch]);

  const saveOverrides = async () => {
    if (!matrix) return;
    setSaving(true);
    setNotice(null);
    try {
      const overrides = [...draftOverrides.entries()].map(
        ([permission_id, effect]) => ({ permission_id, effect }),
      );
      await apiRequest(`/rbac/users/${matrix.user.id}/permissions`, {
        method: "PUT",
        body: JSON.stringify({ overrides }),
      });
      await loadUserMatrix(matrix.user.id);
      void refreshAccess().catch(() => {});
      setNotice({
        kind: "success",
        text: `Hak akses menu untuk ${matrix.user.full_name} berhasil diperbarui.`,
      });
    } catch (error) {
      setNotice({
        kind: "error",
        text:
          error instanceof Error
            ? error.message
            : "Gagal menyimpan hak akses pengguna.",
      });
    } finally {
      setSaving(false);
    }
  };

  const resetToRoles = () => {
    setDraftOverrides(new Map());
  };

  const revertDraft = () => {
    if (!matrix) return;
    setDraftOverrides(
      new Map(
        matrix.overrides.map((item) => [item.permission_id, item.effect]),
      ),
    );
  };

  const renderMenuNode = (node: MenuMatrixNode, depth = 0) => {
    const isFolder = !node.path && node.permission_code === null;
    const isPublic = Boolean(node.path) && node.permission_code === null;
    const override =
      node.permission_id !== null
        ? (draftOverrides.get(node.permission_id) ?? null)
        : null;
    const effective = getEffectiveAccess(node);

    return (
      <div
        key={node.id}
        className={`access-tree-branch${depth > 0 ? " access-tree-branch--nested" : ""}`}
      >
        {isFolder ? (
          <div className="access-tree-folder">
            <FolderTree size={14} />
            <strong>{node.label}</strong>
            <small>Folder otomatis mengikuti submenu aktif</small>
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
                  Publik (Semua User)
                </span>
              </div>
            </div>
          </div>
        ) : (
          <label
            className={`access-menu-row${!canManage ? " access-menu-row--readonly" : ""}${override === "allow" ? " access-menu-row--allow" : ""}${override === "deny" ? " access-menu-row--deny" : ""}`}
          >
            <input
              type="checkbox"
              checked={effective}
              disabled={!canManage || node.permission_id === null}
              onChange={(event) =>
                toggleMenuAccess(node, event.target.checked)
              }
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
              {override === "allow" ? (
                <span className="access-badge access-badge--allow">
                  + Ditambah
                </span>
              ) : override === "deny" ? (
                <span className="access-badge access-badge--deny">
                  − Dicabut
                </span>
              ) : effective ? (
                <span className="access-badge access-badge--role">
                  Dari Role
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
          <h2>Hak akses pengguna</h2>
          <p className="page-description">
            Lihat seluruh menu yang didapat tiap pengguna, lalu tambah atau
            cabut akses menu secara khusus tanpa mengubah role pengguna lain.
          </p>
        </div>
        <button
          className="icon-button refresh-button"
          title="Muat ulang"
          onClick={() => {
            void loadUsers();
            if (selectedUserId !== null) void loadUserMatrix(selectedUserId);
          }}
        >
          <RefreshCw
            size={16}
            className={usersLoading || matrixLoading ? "spin" : ""}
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
                <Users size={16} />
              </span>
              <strong>Pengguna</strong>
              <span className="count-badge">{users.length}</span>
            </div>
            <label className="search-field search-field--full">
              <Search size={15} />
              <input
                value={userSearch}
                onChange={(event) => setUserSearch(event.target.value)}
                placeholder="Cari pengguna..."
                aria-label="Cari pengguna"
              />
            </label>
          </div>
          <div className="user-access-list">
            {usersLoading ? (
              <div className="dialog-loading">
                <LoaderCircle className="spin" size={18} /> Memuat pengguna...
              </div>
            ) : visibleUsers.length === 0 ? (
              <div className="empty-inline">Pengguna tidak ditemukan.</div>
            ) : (
              visibleUsers.map((user) => (
                <button
                  type="button"
                  key={user.id}
                  className={`user-select-item${selectedUserId === user.id ? " user-select-item--active" : ""}`}
                  onClick={() => setSelectedUserId(user.id)}
                >
                  <div className="avatar avatar--table">
                    {user.full_name.slice(0, 1).toUpperCase()}
                  </div>
                  <div className="user-select-copy">
                    <strong>{user.full_name}</strong>
                    <small>@{user.username}</small>
                  </div>
                  <span
                    className={`status-dot${user.is_active ? " status-dot--active" : " status-dot--muted"}`}
                    title={user.is_active ? "Aktif" : "Nonaktif"}
                  />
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
                  <LoaderCircle className="spin" size={20} /> Memuat hak akses
                  menu...
                </>
              ) : (
                "Pilih pengguna di sebelah kiri untuk melihat menu yang dapat diakses."
              )}
            </div>
          ) : (
            <>
              <div className="user-access-summary">
                <div>
                  <div className="user-access-identity">
                    <h3>{matrix.user.full_name}</h3>
                    <span className="muted">@{matrix.user.username}</span>
                    {matrix.has_wildcard && (
                      <span className="mini-badge mini-badge--danger">
                        WILDCARD *
                      </span>
                    )}
                  </div>
                  <div className="role-chip-list">
                    {matrix.roles.map((role) => (
                      <span className="role-chip" key={role.id}>
                        <KeyRound size={12} /> {role.name}
                      </span>
                    ))}
                    {matrix.roles.length === 0 && (
                      <span className="muted">Belum memiliki role</span>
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
                    <strong className="text-allow">+{stats.allows}</strong>
                    <span>Ditambah</span>
                  </div>
                  <div>
                    <strong className="text-deny">−{stats.denies}</strong>
                    <span>Dicabut</span>
                  </div>
                </div>
              </div>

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
                      filter === "accessible"
                        ? "segmented-tab segmented-tab--active"
                        : "segmented-tab"
                    }
                    onClick={() => setFilter("accessible")}
                  >
                    Dapat diakses
                  </button>
                  <button
                    type="button"
                    className={
                      filter === "overridden"
                        ? "segmented-tab segmented-tab--active"
                        : "segmented-tab"
                    }
                    onClick={() => setFilter("overridden")}
                  >
                    Di-override
                  </button>
                </div>
              </div>

              <div className="user-access-modules">
                {moduleGroups.length === 0 ? (
                  <div className="empty-inline">
                    Tidak ada menu yang cocok dengan filter ini.
                  </div>
                ) : (
                  moduleGroups.map((group) => (
                    <section
                      className="access-module-group"
                      key={group.moduleCode}
                    >
                      <div className="permission-group-heading">
                        <span className="module-tag-dot" />
                        <strong>{group.moduleName}</strong>
                        <span>{group.moduleCode}</span>
                      </div>
                      <div className="access-tree">
                        {group.roots.map((root) => renderMenuNode(root))}
                      </div>
                    </section>
                  ))
                )}
              </div>

              {canManage && (
                <div className="user-access-footer">
                  <div className="user-access-footer-note">
                    <ShieldCheck size={15} />
                    <span>
                      Centang / lepas menu otomatis menyinkronkan izin ke
                      sidebar dan proteksi API.
                    </span>
                  </div>
                  <div className="user-access-actions">
                    <button
                      type="button"
                      className="button button--secondary"
                      disabled={saving || draftOverrides.size === 0}
                      onClick={resetToRoles}
                    >
                      <RotateCcw size={15} /> Reset ke role
                    </button>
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
                      onClick={() => void saveOverrides()}
                    >
                      {saving ? (
                        <LoaderCircle size={16} className="spin" />
                      ) : (
                        <Check size={16} />
                      )}
                      {saving ? "Menyimpan..." : "Simpan hak akses"}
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
