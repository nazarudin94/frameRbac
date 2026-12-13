import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { ApiError, apiRequest, clearStoredToken, getStoredToken, storeToken } from "../lib/api";
import type { AccessPayload } from "../types/rbac";

interface AuthContextValue {
  access: AccessPayload | null;
  loading: boolean;
  bootstrapError: string | null;
  login: (username: string, password: string) => Promise<void>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [access, setAccess] = useState<AccessPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [bootstrapError, setBootstrapError] = useState<string | null>(null);

  useEffect(() => {
    if (!getStoredToken()) {
      setLoading(false);
      return;
    }

    apiRequest<AccessPayload>("/auth/me/access")
      .then((payload) => {
        storeToken(payload.token);
        setAccess(payload);
      })
      .catch((error: unknown) => {
        if (error instanceof ApiError && error.status === 401) {
          clearStoredToken();
        }
        setAccess(null);
        setBootstrapError(
          error instanceof Error ? error.message : "Tidak dapat memulihkan sesi.",
        );
      })
      .finally(() => setLoading(false));
  }, []);

  const login = useCallback(async (username: string, password: string) => {
    const payload = await apiRequest<AccessPayload>("/auth/login", {
      method: "POST",
      body: JSON.stringify({ username, password }),
    });
    storeToken(payload.token);
    setAccess(payload);
    setBootstrapError(null);
  }, []);

  const logout = useCallback(() => {
    clearStoredToken();
    setAccess(null);
  }, []);

  const value = useMemo(
    () => ({ access, loading, bootstrapError, login, logout }),
    [access, loading, bootstrapError, login, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used inside AuthProvider");
  return context;
}
