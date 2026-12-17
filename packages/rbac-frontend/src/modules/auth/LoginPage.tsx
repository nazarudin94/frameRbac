import { ArrowRight, Eye, EyeOff, KeyRound, LockKeyhole, ShieldCheck } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "../../auth/AuthProvider";

export interface LoginPageProps {
  brandTitle?: string;
  brandSubtitle?: string;
  defaultRedirect?: string;
}

export function LoginPage({
  brandTitle = "FRAME/RBAC",
  brandSubtitle = "Reusable access framework",
  defaultRedirect = "/dashboard",
}: LoginPageProps = {}) {
  const { access, bootstrapError, login, loading } = useAuth();
  const location = useLocation();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const rawFrom = (location.state as { from?: unknown } | null)?.from;
  const redirectTo =
    typeof rawFrom === "string" &&
    rawFrom.startsWith("/") &&
    !rawFrom.startsWith("//") &&
    rawFrom !== "/login"
      ? rawFrom
      : defaultRedirect;

  if (loading) {
    return <div className="full-screen-state"><span className="loader-dot" /> Memeriksa sesi...</div>;
  }
  if (access) return <Navigate to={redirectTo} replace />;

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await login(username.trim(), password);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Login gagal. Periksa kembali kredensial Anda.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="login-page">
      <section className="login-story">
        <div className="login-brand">
          <div className="brand-mark brand-mark--light"><ShieldCheck size={22} /></div>
          <div><strong>{brandTitle}</strong><small>{brandSubtitle}</small></div>
        </div>
        <div className="login-story-copy">
          <p className="eyebrow eyebrow--light">ONE FRAMEWORK · ANY APPLICATION</p>
          <h1>Access that moves<br />with your product.</h1>
          <p>
            Satu lapisan kontrol untuk identitas, permission, dan navigasi
            modular. Dibangun agar dapat digunakan kembali di berbagai aplikasi.
          </p>
          <div className="login-feature-list">
            <div><span><KeyRound size={16} /></span><strong>Permission-first</strong><small>Kontrol akses granular tanpa ketergantungan pada nama role.</small></div>
            <div><span><LockKeyhole size={16} /></span><strong>Unified identity</strong><small>Login sekali, akses seluruh modul sesuai hak pengguna.</small></div>
          </div>
        </div>
        <div className="login-story-footer">
          <span>FRAME/RBAC</span><span>Modular by design</span>
        </div>
      </section>

      <section className="login-form-side">
        <div className="login-form-wrap">
          <div className="login-mobile-brand">
            <div className="brand-mark"><ShieldCheck size={21} /></div>
            <strong>{brandTitle}</strong>
          </div>
          <div className="login-heading">
            <p className="eyebrow">WELCOME BACK</p>
            <h2>Masuk ke workspace</h2>
            <p>Gunakan akun Anda untuk melanjutkan ke access console.</p>
          </div>

          {(error || bootstrapError) && (
            <div className="notice notice--error" role="alert">
              <LockKeyhole size={16} />
              <span>{error ?? bootstrapError}</span>
            </div>
          )}

          <form className="login-form" onSubmit={(event) => void submit(event)}>
            <label>
              Username
              <input
                autoComplete="username"
                autoFocus
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                placeholder="Masukkan username"
                required
              />
            </label>
            <label>
              Password
              <div className="password-input-wrap">
                <input
                  autoComplete="current-password"
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="Masukkan password"
                  required
                />
                <button
                  type="button"
                  className="password-toggle"
                  onClick={() => setShowPassword((current) => !current)}
                  aria-label={showPassword ? "Sembunyikan password" : "Lihat password"}
                  aria-pressed={showPassword}
                  title={showPassword ? "Sembunyikan password" : "Lihat password"}
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </label>
            <button type="submit" className="button button--login" disabled={submitting}>
              {submitting ? "Memverifikasi..." : "Masuk"}
              {!submitting && <ArrowRight size={17} />}
            </button>
          </form>

          <div className="login-security-note">
            <LockKeyhole size={14} />
            <span>Sesi terlindungi dengan autentikasi token dan permission.</span>
          </div>
          <p className="login-copyright">© {new Date().getFullYear()} FRAME/RBAC · Access workspace</p>
        </div>
      </section>
    </main>
  );
}
