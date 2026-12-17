import { AlertCircle, LoaderCircle, LockKeyhole } from "lucide-react";
import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "../auth/AuthProvider";
import { hasPermission } from "../types/rbac";

export function RequireAuth() {
  const { access, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="full-screen-state">
        <LoaderCircle className="spin" size={24} />
        <span>Memulihkan sesi...</span>
      </div>
    );
  }
  if (!access) {
    const from = `${location.pathname}${location.search}`;
    return <Navigate to="/login" replace state={{ from }} />;
  }
  return <Outlet />;
}

export function RequirePermission({ code }: { code: string }) {
  const { access } = useAuth();
  if (!access) return <Navigate to="/login" replace />;
  if (!hasPermission(access.permissions, code, access.denied_permissions)) {
    return (
      <section className="state-card">
        <div className="state-icon state-icon--warning">
          <LockKeyhole size={22} />
        </div>
        <p className="eyebrow">Akses terbatas</p>
        <h1>Anda belum memiliki izin ini</h1>
        <p className="muted">
          Hubungi administrator untuk meminta permission{" "}
          <code>{code}</code>.
        </p>
        <AlertCircle size={16} className="muted" />
      </section>
    );
  }
  return <Outlet />;
}
