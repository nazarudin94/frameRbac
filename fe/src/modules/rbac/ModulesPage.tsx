import { Boxes } from "lucide-react";
import {
  ResourceManager,
  type ResourceConfig,
  type ResourceRecord,
} from "./ResourceManager";

const modulesConfig: ResourceConfig = {
  title: "Modul",
  description: "Kelola registrasi modul yang menjadi namespace permission dan menu aplikasi.",
  endpoint: "/rbac/modules",
  readPermission: "core:module:read",
  managePermission: "core:module:manage",
  searchFields: ["code", "name", "icon"],
  createLabel: "Tambah modul",
  deleteWarning: "Menu, permission, dan assignment permission terkait akan ikut terhapus.",
  canDelete: (row: ResourceRecord) => row.code !== "core",
  fields: [
    {
      name: "code",
      label: "Kode modul",
      type: "text",
      requiredOnCreate: true,
      readOnlyOnEdit: true,
      hint: "Gunakan huruf kecil, angka, atau underscore. Kode tidak dapat diubah setelah dibuat.",
    },
    { name: "name", label: "Nama modul", type: "text", requiredOnCreate: true },
    {
      name: "icon",
      label: "Nama icon",
      type: "text",
      nullable: true,
      placeholder: "contoh: boxes",
    },
    { name: "sort_order", label: "Urutan", type: "number", defaultValue: "0" },
    { name: "is_active", label: "Modul aktif", type: "checkbox", defaultValue: true },
  ],
  columns: [
    {
      key: "code",
      label: "MODUL",
      render: (row) => (
        <div className="menu-name-cell">
          <div className="table-icon table-icon--violet"><Boxes size={16} /></div>
          <div>
            <strong>{String(row.name ?? "—")}</strong>
            <small>{String(row.code ?? "")}</small>
          </div>
        </div>
      ),
    },
    { key: "icon", label: "ICON" },
    { key: "sort_order", label: "URUTAN" },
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

export function ModulesPage() {
  return <ResourceManager config={modulesConfig} />;
}
