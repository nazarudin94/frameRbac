import { ArrowLeft, CircleHelp } from "lucide-react";
import {
  BrowserRouter,
  Navigate,
  Route,
  Routes,
  useLocation,
  useNavigate,
} from "react-router-dom";
import {
  AppShell,
  AuthProvider,
  DashboardPage,
  LoginPage,
  MenusPage,
  ModulesPage,
  RequireAuth,
  RequirePermission,
  RoleAccessPage,
  RolesPage,
  UsersPage,
} from "@nazarudin94/framerbac-frontend";
import { AccountsPage } from "./modules/savings/AccountsPage";
import { RiwayatPage } from "./modules/savings/RiwayatPage";

const API_BASE_URL =
  import.meta.env.VITE_API_URL ?? "http://localhost:3000/api";

function NotFoundPage() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  return (
    <section className="state-card">
      <div className="state-icon">
        <CircleHelp size={22} />
      </div>
      <p className="eyebrow">404 · NOT FOUND</p>
      <h1>Halaman tidak ditemukan</h1>
      <p className="muted">
        Alamat <code>{pathname}</code> belum terdaftar sebagai route aplikasi.
        Periksa kembali URL atau tambahkan route untuk halaman tersebut.
      </p>
      <button
        className="button button--primary"
        onClick={() => navigate("/dashboard")}
      >
        <ArrowLeft size={16} /> Kembali ke dashboard
      </button>
    </section>
  );
}

function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route element={<RequireAuth />}>
        <Route element={<AppShell />}>
          <Route index element={<Navigate to="/dashboard" replace />} />
          <Route path="dashboard" element={<DashboardPage />} />
          <Route element={<RequirePermission code="core:user:read" />}>
            <Route path="core/users" element={<UsersPage />} />
          </Route>
          <Route element={<RequirePermission code="core:role:read" />}>
            <Route path="core/roles" element={<RolesPage />} />
            <Route path="core/role-access" element={<RoleAccessPage />} />
          </Route>
          <Route element={<RequirePermission code="core:menu:read" />}>
            <Route path="core/menus" element={<MenusPage />} />
          </Route>
          <Route element={<RequirePermission code="core:module:read" />}>
            <Route path="core/modules" element={<ModulesPage />} />
          </Route>
          <Route element={<RequirePermission code="savings:account:read" />}>
            <Route path="savings/accounts" element={<AccountsPage />} />
          </Route>
          <Route
            element={<RequirePermission code="savings:transaction:read" />}
          >
            <Route path="savings/transactions" element={<RiwayatPage />} />
          </Route>
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Route>
      <Route path="*" element={<Navigate to="/dashboard" replace />} />
    </Routes>
  );
}

function App() {
  return (
    <BrowserRouter>
      <AuthProvider apiBaseUrl={API_BASE_URL}>
        <AppRoutes />
      </AuthProvider>
    </BrowserRouter>
  );
}

export default App;
