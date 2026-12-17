import { FolderTree } from "lucide-react";
import { apiRequest } from "../../lib/api";
import type { ModuleRecord, PermissionRecord } from "../../types/rbac";
import {
  ResourceManager,
  type ResourceConfig,
  type ResourceRecord,
} from "./ResourceManager";

const menuConfig: ResourceConfig = {
  title: "Menus",
  description: "Atur navigasi modular, hierarki parent-child, dan permission yang melindungi setiap menu.",
  endpoint: "/rbac/menus",
  readPermission: "core:menu:read",
  managePermission: "core:menu:manage",
  searchFields: ["label", "code", "path", "permission_code", "module_code"],
  createLabel: "Buat menu",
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
      name: "parent_id",
      label: "Parent menu",
      type: "select",
      numeric: true,
      nullable: true,
      hint: "Kosongkan untuk menu tingkat teratas.",
      loadOptions: async () => {
        const menus = await apiRequest<ResourceRecord[]>("/rbac/menus");
        return menus.map((menu) => ({
          value: String(menu.id),
          label: `${String(menu.module_code ?? "module")} / ${String(menu.label ?? menu.code)}`,
          meta: { module_id: String(menu.module_id ?? ""), id: menu.id },
        }));
      },
      filterOptions: (options, values, editing) => {
        const selectedModuleId = typeof values.module_id === "string" ? values.module_id : "";
        return options.filter((option) => {
          if (editing && option.meta?.id === editing.id) return false;
          if (!selectedModuleId) return true;
          return option.meta?.module_id === selectedModuleId;
        });
      },
    },
    { name: "label", label: "Label menu", type: "text", requiredOnCreate: true },
    {
      name: "code",
      label: "Kode menu",
      type: "text",
      requiredOnCreate: true,
      hint: "Unik dan gunakan huruf kecil, angka, atau underscore.",
    },
    { name: "path", label: "Route path", type: "text", nullable: true, placeholder: "/module/resource" },
    { name: "icon", label: "Nama icon", type: "text", nullable: true, placeholder: "layout-dashboard" },
    {
      name: "permission_code",
      label: "Permission code",
      type: "select",
      nullable: true,
      hint: "Tanpa permission berarti menu dapat dilihat semua user yang terautentikasi.",
      loadOptions: async () => {
        const permissions = await apiRequest<PermissionRecord[]>("/rbac/permissions");
        return permissions.map((permission) => ({
          value: permission.code,
          label: permission.code,
          meta: { module_id: String(permission.module_id) },
        }));
      },
      filterOptions: (options, values) => {
        const selectedModuleId = typeof values.module_id === "string" ? values.module_id : "";
        if (!selectedModuleId) return options;
        return options.filter(
          (option) =>
            option.value === "*" || option.meta?.module_id === selectedModuleId,
        );
      },
    },
    { name: "sort_order", label: "Urutan", type: "number", defaultValue: "0" },
    { name: "is_active", label: "Menu aktif", type: "checkbox", defaultValue: true },
  ],
  columns: [
    {
      key: "label",
      label: "MENU",
      render: (row) => (
        <div className="menu-name-cell">
          <div className="table-icon table-icon--blue"><FolderTree size={16} /></div>
          <div>
            <strong>{String(row.label ?? "—")}</strong>
            <small>{String(row.code ?? "")}</small>
          </div>
        </div>
      ),
    },
    {
      key: "module_code",
      label: "MODUL",
      render: (row) => (
        <span className="module-tag">
          <span className="module-tag-dot" />
          {String(row.module_code ?? "—")}
        </span>
      ),
    },
    {
      key: "parent_id",
      label: "PARENT",
      render: (row) => row.parent_id ? `#${String(row.parent_id)}` : <span className="table-empty-value">Root</span>,
    },
    {
      key: "path",
      label: "PATH",
      render: (row) => row.path
        ? <code className="route-code">{String(row.path)}</code>
        : <span className="table-empty-value">Folder</span>,
    },
    {
      key: "permission_code",
      label: "PERMISSION",
      render: (row) => row.permission_code
        ? <code className="permission-code">{String(row.permission_code)}</code>
        : <span className="status-pill status-pill--muted">Public</span>,
    },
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
  ],
};

export function MenusPage() {
  return <ResourceManager config={menuConfig} />;
}
