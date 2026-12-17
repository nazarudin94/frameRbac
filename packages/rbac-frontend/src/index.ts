export { AuthProvider, useAuth } from "./auth/AuthProvider";
export type { AuthContextValue, AuthProviderProps } from "./auth/AuthProvider";

export { AppShell, defaultIconRegistry } from "./components/AppShell";
export type { AppShellProps } from "./components/AppShell";

export { RequireAuth, RequirePermission } from "./components/ProtectedRoute";

export {
  ApiError,
  apiRequest,
  clearStoredToken,
  configureApi,
  getApiBaseUrl,
  getStoredToken,
  storeToken,
} from "./lib/api";
export type { ApiClientConfig } from "./lib/api";

export { LoginPage } from "./modules/auth/LoginPage";
export type { LoginPageProps } from "./modules/auth/LoginPage";

export { DashboardPage } from "./modules/rbac/DashboardPage";
export { MenusPage } from "./modules/rbac/MenusPage";
export { ModulesPage } from "./modules/rbac/ModulesPage";
export { ResourceManager } from "./modules/rbac/ResourceManager";
export type {
  ResourceColumn,
  ResourceConfig,
  ResourceField,
  ResourceRecord,
  SelectOption,
} from "./modules/rbac/ResourceManager";
export { RolesPage } from "./modules/rbac/RolesPage";
export { UserAccessPage } from "./modules/rbac/UserAccessPage";
export { UsersPage } from "./modules/rbac/UsersPage";

export { hasPermission } from "./types/rbac";
export type {
  AccessPayload,
  AccessUser,
  MenuNode,
  ModuleRecord,
  PermissionOverrideEffect,
  PermissionRecord,
  Role,
  UserAccessMatrix,
  UserAccessMenuEntry,
  UserPermissionOverride,
  UserScope,
} from "./types/rbac";
