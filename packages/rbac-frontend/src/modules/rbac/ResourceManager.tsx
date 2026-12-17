import {
  Check,
  ChevronDown,
  CirclePlus,
  LoaderCircle,
  Pencil,
  RefreshCw,
  Search,
  SearchX,
  ShieldCheck,
  Trash2,
  X,
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ChangeEvent,
  type FormEvent,
  type ReactNode,
} from "react";
import { apiRequest } from "../../lib/api";
import { hasPermission } from "../../types/rbac";
import { useAuth } from "../../auth/AuthProvider";

export interface ResourceRecord {
  id: number;
  [key: string]: unknown;
}

export interface SelectOption {
  value: string;
  label: string;
  meta?: Record<string, unknown>;
}

export interface ResourceField {
  name: string;
  label: string;
  type: "text" | "email" | "password" | "number" | "select" | "checkbox" | "textarea";
  requiredOnCreate?: boolean;
  requiredOnEdit?: boolean;
  nullable?: boolean;
  numeric?: boolean;
  minLength?: number;
  readOnlyOnEdit?: boolean;
  hint?: string;
  placeholder?: string;
  defaultValue?: string | boolean;
  loadOptions?: () => Promise<SelectOption[]>;
  filterOptions?: (
    options: SelectOption[],
    values: Record<string, string | boolean>,
    editing: ResourceRecord | null,
  ) => SelectOption[];
}

export interface ResourceColumn {
  key: string;
  label: string;
  render?: (row: ResourceRecord) => ReactNode;
}

export interface ResourceConfig {
  title: string;
  description: string;
  endpoint: string;
  readPermission: string;
  managePermission: string;
  searchFields: string[];
  fields: ResourceField[];
  columns: ResourceColumn[];
  createLabel?: string;
  canDelete?: (row: ResourceRecord) => boolean;
  deleteWarning?: string;
}

interface ResourceManagerProps {
  config: ResourceConfig;
  manageAction?: {
    label: string;
    icon: ReactNode;
    onClick: (row: ResourceRecord) => void;
  };
}

function isResourceRecord(value: unknown): value is ResourceRecord {
  return (
    typeof value === "object" &&
    value !== null &&
    "id" in value &&
    typeof value.id === "number"
  );
}

function displayValue(value: unknown): ReactNode {
  if (value === null || value === undefined || value === "") {
    return <span className="table-empty-value">—</span>;
  }
  if (typeof value === "boolean") {
    return (
      <span className={`status-pill${value ? " status-pill--active" : " status-pill--muted"}`}>
        <span className="status-dot" />
        {value ? "Aktif" : "Nonaktif"}
      </span>
    );
  }
  if (typeof value === "string" && /^\d{4}-\d\d-\d\dT/.test(value)) {
    return new Intl.DateTimeFormat("id-ID", {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date(value));
  }
  return String(value);
}

function initialValues(
  fields: ResourceField[],
  row?: ResourceRecord,
): Record<string, string | boolean> {
  return Object.fromEntries(
    fields.map((field) => {
      if (field.type === "checkbox") {
        return [
          field.name,
          row ? Boolean(row[field.name]) : (field.defaultValue as boolean | undefined) ?? false,
        ];
      }
      if (field.type === "password") return [field.name, ""];
      const value = row?.[field.name];
      return [
        field.name,
        value === null || value === undefined
          ? (field.defaultValue as string | undefined) ?? ""
          : String(value),
      ];
    }),
  );
}

function fieldRequired(field: ResourceField, editing: boolean): boolean {
  return editing
    ? field.requiredOnEdit === true
    : field.requiredOnCreate === true;
}

export function ResourceManager({
  config,
  manageAction,
}: ResourceManagerProps) {
  const { access, refreshAccess } = useAuth();
  const canManage = Boolean(
    access && hasPermission(access.permissions, config.managePermission),
  );
  const [rows, setRows] = useState<ResourceRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<ResourceRecord | null>(null);
  const [values, setValues] = useState<Record<string, string | boolean>>({});
  const [options, setOptions] = useState<Record<string, SelectOption[]>>({});
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ kind: "success" | "error"; text: string } | null>(null);

  const loadRows = useCallback(async () => {
    setLoading(true);
    try {
      const result = await apiRequest<unknown>(config.endpoint);
      if (!Array.isArray(result)) {
        throw new Error("API mengembalikan format data yang tidak sesuai.");
      }
      const records = result.filter(isResourceRecord);
      if (records.length !== result.length) {
        throw new Error("API mengembalikan record tanpa ID yang valid.");
      }
      setRows(records);
    } catch (error) {
      setNotice({
        kind: "error",
        text: error instanceof Error ? error.message : "Gagal memuat data.",
      });
    } finally {
      setLoading(false);
    }
  }, [config.endpoint]);

  useEffect(() => {
    void loadRows();
  }, [loadRows]);

  const visibleRows = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    if (!query) return rows;
    return rows.filter((row) =>
      config.searchFields.some((field) =>
        String(row[field] ?? "").toLocaleLowerCase().includes(query),
      ),
    );
  }, [config.searchFields, rows, search]);
  const hasActions = canManage;

  const openForm = async (row?: ResourceRecord) => {
    setEditing(row ?? null);
    setValues(initialValues(config.fields, row));
    setOptions({});
    setNotice(null);
    setFormOpen(true);
    const optionFields = config.fields.filter((field) => field.loadOptions);
    try {
      const optionEntries = await Promise.all(
        optionFields.map(async (field) => [
          field.name,
          await field.loadOptions!(),
        ] as const),
      );
      setOptions(Object.fromEntries(optionEntries));
    } catch (error) {
      setNotice({
        kind: "error",
        text: error instanceof Error ? error.message : "Gagal memuat pilihan form.",
      });
    }
  };

  const closeForm = () => {
    if (!saving) setFormOpen(false);
  };

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    setNotice(null);
    const body: Record<string, unknown> = {};

    for (const field of config.fields) {
      if (editing && field.readOnlyOnEdit) continue;
      let value = values[field.name];
      if (field.type === "select" && field.filterOptions && typeof value === "string" && value !== "") {
        const allowed = field.filterOptions(options[field.name] ?? [], values, editing);
        if (!allowed.some((option) => option.value === value)) {
          value = "";
        }
      }
      if (field.type === "password" && value === "") continue;
      if (field.nullable && value === "") {
        body[field.name] = null;
      } else if (field.type === "checkbox") {
        body[field.name] = Boolean(value);
      } else if (field.type === "number") {
        if (value !== "") body[field.name] = Number(value);
      } else if (field.type === "select" && field.numeric && value !== "") {
        body[field.name] = Number(value);
      } else if (value !== undefined) {
        body[field.name] = value;
      }
    }

    try {
      await apiRequest(
        editing
          ? `${config.endpoint}/${editing.id}`
          : config.endpoint,
        {
          method: editing ? "PATCH" : "POST",
          body: JSON.stringify(body),
        },
      );
      setFormOpen(false);
      setNotice({
        kind: "success",
        text: `${config.title} berhasil ${editing ? "diperbarui" : "ditambahkan"}.`,
      });
      await loadRows();
      void refreshAccess().catch(() => {});
    } catch (error) {
      setNotice({
        kind: "error",
        text: error instanceof Error ? error.message : "Gagal menyimpan data.",
      });
    } finally {
      setSaving(false);
    }
  };

  const remove = async (row: ResourceRecord) => {
    const warning = config.deleteWarning ? ` ${config.deleteWarning}` : "";
    if (!window.confirm(`Hapus item ini?${warning} Tindakan ini tidak dapat dibatalkan.`)) return;
    setNotice(null);
    try {
      await apiRequest(`${config.endpoint}/${row.id}`, { method: "DELETE" });
      setNotice({ kind: "success", text: "Data berhasil dihapus." });
      await loadRows();
      void refreshAccess().catch(() => {});
    } catch (error) {
      setNotice({
        kind: "error",
        text: error instanceof Error ? error.message : "Gagal menghapus data.",
      });
    }
  };

  return (
    <section className="resource-page">
      <div className="page-heading">
        <div>
          <p className="eyebrow">RBAC CONTROL PLANE</p>
          <h2>{config.title}</h2>
          <p className="page-description">{config.description}</p>
        </div>
        {canManage && (
          <button className="button button--primary" onClick={() => void openForm()}>
            <CirclePlus size={17} />
            {config.createLabel ?? "Tambah data"}
          </button>
        )}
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

      <div className="resource-card">
        <div className="table-toolbar">
          <div className="table-title">
            <span className="table-title-mark"><ShieldCheck size={16} /></span>
            <strong>Daftar {config.title.toLocaleLowerCase()}</strong>
            <span className="count-badge">{rows.length}</span>
          </div>
          <div className="toolbar-actions">
            <label className="search-field">
              <Search size={16} />
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Cari data..."
                aria-label={`Cari ${config.title}`}
              />
              {search && (
                <button
                  type="button"
                  className="icon-button search-clear"
                  aria-label="Hapus pencarian"
                  onClick={() => setSearch("")}
                >
                  <X size={14} />
                </button>
              )}
            </label>
            <button
              className="icon-button refresh-button"
              onClick={() => void loadRows()}
              title="Muat ulang"
              disabled={loading}
            >
              <RefreshCw size={16} className={loading ? "spin" : ""} />
            </button>
          </div>
        </div>

        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                {config.columns.map((column) => (
                  <th key={column.key}>{column.label}</th>
                ))}
                {hasActions && <th className="actions-heading">Aksi</th>}
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={config.columns.length + Number(hasActions)} className="table-state">
                    <LoaderCircle className="spin" size={20} />
                    Memuat data...
                  </td>
                </tr>
              ) : visibleRows.length === 0 ? (
                <tr>
                  <td colSpan={config.columns.length + Number(hasActions)} className="table-state">
                    <SearchX size={21} />
                    {search ? "Tidak ada hasil untuk pencarian ini." : "Belum ada data."}
                  </td>
                </tr>
              ) : (
                visibleRows.map((row) => (
                  <tr key={row.id}>
                    {config.columns.map((column) => (
                      <td key={column.key}>
                        {column.render
                          ? column.render(row)
                          : displayValue(row[column.key])}
                      </td>
                    ))}
                    {canManage && (
                      <td>
                        <div className="row-actions">
                          {manageAction && (
                            <button
                              className="icon-button row-action-button"
                              title={manageAction.label}
                              aria-label={manageAction.label}
                              onClick={() => manageAction.onClick(row)}
                            >
                              {manageAction.icon}
                            </button>
                          )}
                          {canManage && (
                            <>
                              <button
                                className="icon-button row-action-button"
                                title="Edit"
                                aria-label="Edit"
                                onClick={() => void openForm(row)}
                              >
                                <Pencil size={15} />
                              </button>
                              {(config.canDelete?.(row) ?? true) && (
                                <button
                                  className="icon-button row-action-button row-action-button--danger"
                                  title="Hapus"
                                  aria-label="Hapus"
                                  onClick={() => void remove(row)}
                                >
                                  <Trash2 size={15} />
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <div className="table-foot">
          <span>Menampilkan {visibleRows.length} dari {rows.length} data</span>
          <span>Perubahan tersimpan langsung ke API</span>
        </div>
      </div>

      {formOpen && (
        <div
          className="modal-backdrop"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeForm();
          }}
        >
          <section className="modal-card" role="dialog" aria-modal="true" aria-labelledby="resource-modal-title">
            <div className="modal-heading">
              <div>
                <p className="eyebrow">{editing ? "EDIT RECORD" : "NEW RECORD"}</p>
                <h3 id="resource-modal-title">{editing ? "Perbarui" : "Tambah"} {config.title}</h3>
              </div>
              <button className="icon-button" onClick={closeForm} aria-label="Tutup">
                <X size={18} />
              </button>
            </div>
            {notice && (
              <div className={`notice notice--${notice.kind}`} role="status">
                {notice.kind === "success" ? <Check size={16} /> : <X size={16} />}
                <span>{notice.text}</span>
              </div>
            )}
            <form className="resource-form" onSubmit={(event) => void save(event)}>
              {config.fields.map((field) => {
                const required = fieldRequired(field, Boolean(editing));
                const fieldValue = values[field.name];
                const common = {
                  id: `field-${field.name}`,
                  name: field.name,
                  required,
                  disabled: Boolean(editing && field.readOnlyOnEdit),
                  value: typeof fieldValue === "string" ? fieldValue : "",
                  onChange: (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
                    setValues((current) => ({ ...current, [field.name]: event.target.value })),
                };
                return (
                  <div className={`form-field${field.type === "checkbox" ? " form-field--check" : ""}`} key={field.name}>
                    {field.type === "checkbox" ? (
                      <label className="switch-label" htmlFor={common.id}>
                        <input
                          id={common.id}
                          name={field.name}
                          type="checkbox"
                          checked={Boolean(values[field.name])}
                          onChange={(event) =>
                            setValues((current) => ({ ...current, [field.name]: event.target.checked }))
                          }
                        />
                        <span className="switch-track"><span /></span>
                        <span>
                          <strong>{field.label}</strong>
                          {field.hint && <small>{field.hint}</small>}
                        </span>
                      </label>
                    ) : (
                      <>
                        <label htmlFor={common.id}>
                          {field.label}
                          {required && <span className="required-mark"> *</span>}
                        </label>
                        {field.type === "textarea" ? (
                          <textarea
                            {...common}
                            rows={3}
                            placeholder={field.placeholder}
                          />
                        ) : field.type === "select" ? (
                          <div className="select-wrap">
                            <select {...common}>
                              <option value="">
                                {field.nullable ? "Tanpa pilihan" : "Pilih..."}
                              </option>
                              {(field.filterOptions
                                ? field.filterOptions(options[field.name] ?? [], values, editing)
                                : (options[field.name] ?? [])
                              ).map((option) => (
                                <option key={option.value} value={option.value}>
                                  {option.label}
                                </option>
                              ))}
                            </select>
                            <ChevronDown size={16} />
                          </div>
                        ) : (
                          <input
                            {...common}
                            type={field.type}
                            min={field.type === "number" ? 0 : undefined}
                            minLength={field.minLength}
                            placeholder={field.placeholder}
                            autoComplete={field.type === "password" ? "new-password" : undefined}
                          />
                        )}
                        {field.hint && <small className="field-hint">{field.hint}</small>}
                      </>
                    )}
                  </div>
                );
              })}
              <div className="modal-actions">
                <button type="button" className="button button--secondary" onClick={closeForm} disabled={saving}>
                  Batal
                </button>
                <button type="submit" className="button button--primary" disabled={saving}>
                  {saving ? <LoaderCircle size={16} className="spin" /> : <Check size={16} />}
                  {saving ? "Menyimpan..." : "Simpan"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </section>
  );
}
