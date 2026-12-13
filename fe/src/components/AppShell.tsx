import {
  ArrowLeftRight,
  BookOpen,
  ChevronDown,
  CircleDot,
  BarChart3,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu as MenuIcon,
  PanelLeftClose,
  PanelLeftOpen,
  PiggyBank,
  Settings2,
  Shield,
  ShieldCheck,
  UserRound,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../auth/AuthProvider";
import { API_BASE_URL } from "../lib/api";
import type { MenuNode } from "../types/rbac";

const apiDocsUrl = `${API_BASE_URL.replace(/\/api\/?$/, "")}/api-docs`;

const iconRegistry: Record<string, LucideIcon> = {
  "layout-dashboard": LayoutDashboard,
  shield: Shield,
  users: Users,
  "key-round": KeyRound,
  menu: MenuIcon,
  "piggy-bank": PiggyBank,
  wallet: Wallet,
  "arrow-left-right": ArrowLeftRight,
  "file-bar-chart": BarChart3,
  "shield-check": ShieldCheck,
  "settings-2": Settings2,
  book: BookOpen,
};

function MenuGlyph({ name, size = 17 }: { name: string | null; size?: number }) {
  const Icon = name ? iconRegistry[name] ?? CircleDot : CircleDot;
  return <Icon size={size} strokeWidth={1.8} aria-hidden="true" />;
}

function branchContainsPath(node: MenuNode, pathname: string): boolean {
  return node.path === pathname || node.children.some((child) => branchContainsPath(child, pathname));
}

function MenuBranch({
  node,
  depth = 0,
  onNavigate,
}: {
  node: MenuNode;
  depth?: number;
  onNavigate: () => void;
}) {
  const hasChildren = node.children.length > 0;
  const safePath = node.path?.startsWith("/") ? node.path : null;
  const { pathname } = useLocation();
  const isCurrentBranch = branchContainsPath(node, pathname);
  const [expanded, setExpanded] = useState(isCurrentBranch);

  useEffect(() => {
    if (isCurrentBranch) setExpanded(true);
  }, [isCurrentBranch]);

  if (!hasChildren) {
    if (!safePath) return null;
    return (
      <NavLink
        end
        to={safePath}
        onClick={onNavigate}
        className={({ isActive }) =>
          `nav-link${isActive ? " nav-link--active" : ""}`
        }
      >
        <MenuGlyph name={node.icon} />
        <span>{node.label}</span>
      </NavLink>
    );
  }

  const toggleButton = (
    <button
      type="button"
      className={`nav-group-toggle${expanded ? " nav-group-toggle--expanded" : ""}`}
      aria-label={`${expanded ? "Tutup" : "Buka"} submenu ${node.label}`}
      aria-expanded={expanded}
      aria-controls={`nav-children-${node.id}`}
      onClick={() => setExpanded((current) => !current)}
    >
      <ChevronDown size={14} />
    </button>
  );

  return (
    <div className={`nav-group${depth ? " nav-group--nested" : ""}`}>
      {safePath ? (
        <div className="nav-group-heading">
          <NavLink
            to={safePath}
            onClick={onNavigate}
            className={({ isActive }) =>
              `nav-group-title nav-group-link${isActive ? " nav-group-link--active" : ""}`
            }
          >
            <MenuGlyph name={node.icon} />
            <span>{node.label}</span>
          </NavLink>
          {toggleButton}
        </div>
      ) : (
        <button
          type="button"
          className={`nav-group-title nav-group-title--static nav-group-toggle--full${expanded ? " nav-group-toggle--expanded" : ""}`}
          aria-label={`${expanded ? "Tutup" : "Buka"} submenu ${node.label}`}
          aria-expanded={expanded}
          aria-controls={`nav-children-${node.id}`}
          onClick={() => setExpanded((current) => !current)}
        >
          <MenuGlyph name={node.icon} />
          <span>{node.label}</span>
          <ChevronDown
            size={14}
            className={expanded ? "nav-group-chevron--expanded" : ""}
          />
        </button>
      )}
      <div
        className="nav-children"
        id={`nav-children-${node.id}`}
        hidden={!expanded}
      >
        {node.children.map((child) => (
          <MenuBranch
            key={child.id}
            node={child}
            depth={depth + 1}
            onNavigate={onNavigate}
          />
        ))}
      </div>
    </div>
  );
}

export function AppShell() {
  const { access, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const pageTitle = useMemo(() => {
    if (!access) return "Workspace";
    const visit = (nodes: MenuNode[]): string | undefined => {
      for (const node of nodes) {
        if (node.path === location.pathname) return node.label;
        const childMatch = visit(node.children);
        if (childMatch) return childMatch;
      }
      return undefined;
    };
    return visit(access.menus) ?? "Workspace";
  }, [access, location.pathname]);

  if (!access) return null;
  const initials = access.user.full_name
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");

  const leavePage = () => setSidebarOpen(false);

  return (
    <div className="app-frame">
      {sidebarOpen && (
        <button
          className="mobile-backdrop"
          aria-label="Tutup menu"
          onClick={leavePage}
        />
      )}
      <aside className={`sidebar${sidebarOpen ? " sidebar--open" : ""}`}>
        <div className="brand-lockup">
          <div className="brand-mark">
            <ShieldCheck size={21} />
          </div>
          <div className="brand-copy">
            <strong>FRAME<span>/</span>RBAC</strong>
            <small>Access workspace</small>
          </div>
          <button
            className="icon-button sidebar-collapse"
            title="Tutup sidebar"
            onClick={leavePage}
          >
            <PanelLeftClose size={17} />
          </button>
        </div>

        <div className="workspace-switcher">
          <div className="workspace-avatar">F</div>
          <div>
            <span className="workspace-label">WORKSPACE</span>
            <strong>Default environment</strong>
          </div>
          <ChevronDown size={15} />
        </div>

        <nav className="primary-nav" aria-label="Navigasi utama">
          <p className="nav-caption">MENU</p>
          {access.menus.map((node) => (
            <MenuBranch
              key={node.id}
              node={node}
              onNavigate={leavePage}
            />
          ))}
          <div className="nav-bottom">
            <a
              href={apiDocsUrl}
              target="_blank"
              rel="noreferrer"
              className="nav-link nav-link--external"
            >
              <BookOpen size={17} />
              <span>API documentation</span>
            </a>
          </div>
        </nav>

        <div className="sidebar-profile">
          <div className="avatar avatar--small">{initials || <UserRound size={15} />}</div>
          <div className="profile-copy">
            <strong>{access.user.full_name}</strong>
            <span>{access.roles.map((role) => role.name).join(", ") || "No roles"}</span>
          </div>
          <button
            className="icon-button logout-button"
            title="Keluar"
            onClick={() => {
              logout();
              navigate("/login", { replace: true });
            }}
          >
            <LogOut size={16} />
          </button>
        </div>
      </aside>

      <div className="main-column">
        <header className="topbar">
          <button
            className="icon-button mobile-menu-button"
            aria-label="Buka menu"
            onClick={() => setSidebarOpen(true)}
          >
            <PanelLeftOpen size={19} />
          </button>
          <div className="topbar-title">
            <span className="breadcrumb">Access workspace</span>
            <h1>{pageTitle}</h1>
          </div>
          <div className="topbar-actions">
            <span className="api-indicator">
              <span className="status-dot" />
              Session active
            </span>
            <div className="avatar avatar--top">{initials || <UserRound size={15} />}</div>
          </div>
        </header>
        <main className="page-content">
          <Outlet />
        </main>
        <footer className="app-footer">
          <span>FRAME/RBAC</span>
          <span>Modular access control</span>
        </footer>
      </div>
    </div>
  );
}
