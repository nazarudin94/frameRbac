import {
  ArrowUpRight,
  KeyRound,
  Layers3,
  ShieldCheck,
  Users,
} from "lucide-react";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../../auth/AuthProvider";
import { apiRequest } from "../../lib/api";
import { hasPermission, type MenuNode } from "../../types/rbac";

interface DashboardStats {
  users: number | null;
  roles: number | null;
  permissions: number | null;
  menus: number | null;
}

function flattenMenus(nodes: MenuNode[]): MenuNode[] {
  return nodes.flatMap((node) => [node, ...flattenMenus(node.children)]);
}

export function DashboardPage() {
  const { access } = useAuth();
  const navigate = useNavigate();
  const [stats, setStats] = useState<DashboardStats>({
    users: null,
    roles: null,
    permissions: null,
    menus: null,
  });
  const [statsError, setStatsError] = useState<string | null>(null);

  useEffect(() => {
    if (!access) return;
    let active = true;
    const sources = [
      { key: "users" as const, path: "/rbac/users", permissions: ["core:user:read"] },
      { key: "roles" as const, path: "/rbac/roles", permissions: ["core:role:read"] },
      {
        key: "permissions" as const,
        path: "/rbac/permissions",
        permissions: ["core:role:read", "core:menu:read"],
      },
      { key: "menus" as const, path: "/rbac/menus", permissions: ["core:menu:read"] },
    ];

    Promise.all(
      sources.map(async (source) => {
        if (!source.permissions.some((permission) => hasPermission(access.permissions, permission))) {
          return [source.key, null] as const;
        }
        const rows = await apiRequest<unknown[]>(source.path);
        return [source.key, rows.length] as const;
      }),
    )
      .then((values) => {
        if (active) {
          setStats((current) => ({ ...current, ...Object.fromEntries(values) }));
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setStatsError(error instanceof Error ? error.message : "Sebagian ringkasan tidak dapat dimuat.");
        }
      });

    return () => {
      active = false;
    };
  }, [access]);

  if (!access) return null;
  const menuLinks = flattenMenus(access.menus).filter((menu) => menu.path?.startsWith("/"));
  const moduleNames = [...new Set(menuLinks.map((menu) => menu.module_name))];
  const cards = [
    { key: "users", title: "Pengguna", icon: Users, tone: "blue", permission: "core:user:read", path: "/core/users" },
    { key: "roles", title: "Roles", icon: KeyRound, tone: "violet", permission: "core:role:read", path: "/core/roles" },
    { key: "permissions", title: "Permissions", icon: ShieldCheck, tone: "green", permission: "core:role:read", path: "/core/roles" },
    { key: "menus", title: "Menu aktif", icon: Layers3, tone: "amber", permission: "core:menu:read", path: "/core/menus" },
  ] as const;

  return (
    <div className="dashboard-page">
      <section className="welcome-panel">
        <div className="welcome-content">
          <div className="welcome-pill"><span /> ACCESS CONTROL CENTER</div>
          <h2>Selamat datang, {access.user.full_name.split(" ")[0]}.</h2>
          <p>
            Satu kontrol akses untuk semua modul. Kelola identitas, role, dan
            navigasi aplikasi dari workspace ini.
          </p>
          <button
            className="button button--welcome"
            onClick={() => navigate("/core/roles")}
            disabled={!hasPermission(access.permissions, "core:role:read")}
          >
            Jelajahi role
            <ArrowUpRight size={16} />
          </button>
        </div>
        <div className="welcome-art" aria-hidden="true">
          <div className="orbit orbit--one" />
          <div className="orbit orbit--two" />
          <div className="orbit orbit--three" />
          <div className="art-shield"><ShieldCheck size={56} strokeWidth={1.4} /></div>
          <div className="art-node art-node--top"><KeyRound size={17} /></div>
          <div className="art-node art-node--left"><Users size={17} /></div>
          <div className="art-node art-node--right"><Layers3 size={17} /></div>
        </div>
      </section>

      <div className="section-heading">
        <div>
          <h3>Workspace overview</h3>
          <p>Ringkasan resource yang dapat Anda kelola.</p>
        </div>
        <span className="live-tag"><span /> LIVE DATA</span>
      </div>

      {statsError && <div className="notice notice--error">{statsError}</div>}
      <section className="stat-grid">
        {cards.map((card, index) => {
          if (!hasPermission(access.permissions, card.permission)) return null;
          const Icon = card.icon;
          const value = stats[card.key as keyof DashboardStats];
          return (
            <button
              className="stat-card"
              key={card.key}
              onClick={() => navigate(card.path)}
              style={{ animationDelay: `${index * 70}ms` }}
            >
              <div className={`stat-icon stat-icon--${card.tone}`}><Icon size={19} /></div>
              <div className="stat-card-copy">
                <span>{card.title}</span>
                <strong>{value === null ? "—" : value}</strong>
              </div>
              <ArrowUpRight className="stat-arrow" size={16} />
            </button>
          );
        })}
      </section>

      <section className="dashboard-lower-grid">
        <div className="surface-card access-summary">
          <div className="surface-heading">
            <div>
              <p className="eyebrow">YOUR ACCESS</p>
              <h3>Access footprint</h3>
            </div>
            <div className="surface-heading-icon"><ShieldCheck size={18} /></div>
          </div>
          <div className="footprint-stats">
            <div><strong>{access.roles.length}</strong><span>Roles assigned</span></div>
            <div><strong>{access.permissions.length}</strong><span>Permissions</span></div>
            <div><strong>{moduleNames.length}</strong><span>Modules visible</span></div>
          </div>
          <div className="role-chip-list">
            {access.roles.map((role) => (
              <span className="role-chip" key={role.id}>
                <KeyRound size={13} /> {role.name}
              </span>
            ))}
            {!access.roles.length && <span className="muted">Belum ada role yang diberikan.</span>}
          </div>
        </div>

        <div className="surface-card quick-start">
          <div className="surface-heading">
            <div>
              <p className="eyebrow">GET STARTED</p>
              <h3>Quick actions</h3>
            </div>
            <div className="surface-heading-icon surface-heading-icon--warm"><ArrowUpRight size={18} /></div>
          </div>
          <button
            className="quick-action"
            onClick={() => navigate("/core/users")}
            disabled={!hasPermission(access.permissions, "core:user:read")}
          >
            <span className="quick-action-icon"><Users size={16} /></span>
            <span><strong>Kelola pengguna</strong><small>Tambah akun dan tetapkan role</small></span>
            <ArrowUpRight size={15} />
          </button>
          <button
            className="quick-action"
            onClick={() => navigate("/core/roles")}
            disabled={!hasPermission(access.permissions, "core:role:read")}
          >
            <span className="quick-action-icon quick-action-icon--violet"><KeyRound size={16} /></span>
            <span><strong>Konfigurasi role</strong><small>Susun izin berbasis permission</small></span>
            <ArrowUpRight size={15} />
          </button>
          <button
            className="quick-action"
            onClick={() => navigate("/core/menus")}
            disabled={!hasPermission(access.permissions, "core:menu:read")}
          >
            <span className="quick-action-icon quick-action-icon--green"><Layers3 size={16} /></span>
            <span><strong>Rancang menu</strong><small>Bangun navigasi multi-modul</small></span>
            <ArrowUpRight size={15} />
          </button>
        </div>
      </section>

      <div className="framework-note">
        <div className="framework-note-mark"><ShieldCheck size={17} /></div>
        <p><strong>Designed to scale.</strong> FRAME/RBAC memisahkan role dari modul bisnis agar pola akses dapat digunakan kembali di berbagai aplikasi.</p>
        <span>{moduleNames.length} modul terhubung</span>
      </div>
    </div>
  );
}
