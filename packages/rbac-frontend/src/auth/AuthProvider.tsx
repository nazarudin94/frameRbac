import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  ApiError,
  apiRequest,
  clearStoredToken,
  configureApi,
  getStoredToken,
  storeToken,
} from "../lib/api";
import type { AccessPayload } from "../types/rbac";

export interface AuthContextValue {
  access: AccessPayload | null;
  loading: boolean;
  bootstrapError: string | null;
  login: (username: string, password: string) => Promise<void>;
  refreshAccess: () => Promise<void>;
  logout: () => void;
}

export interface AuthProviderProps {
  children: ReactNode;
  apiBaseUrl?: string;
  tokenStorageKey?: string;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({
  children,
  apiBaseUrl,
  tokenStorageKey,
}: AuthProviderProps) {
  if (apiBaseUrl !== undefined || tokenStorageKey !== undefined) {
    configureApi({ baseUrl: apiBaseUrl, tokenStorageKey });
  }
  const [access, setAccess] = useState<AccessPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [bootstrapError, setBootstrapError] = useState<string | null>(null);

  const refreshAccess = useCallback(async () => {
    if (!getStoredToken()) {
      setAccess(null);
      return;
    }
    try {
      const payload = await apiRequest<AccessPayload>("/auth/me/access");
      storeToken(payload.token);
      setAccess(payload);
      setBootstrapError(null);
    } catch (error: unknown) {
      if (error instanceof ApiError && error.status === 401) {
        clearStoredToken();
        setAccess(null);
      }
      throw error;
    }
  }, []);

  useEffect(() => {
    if (!getStoredToken()) {
      setLoading(false);
      return;
    }

    refreshAccess()
      .catch((error: unknown) => {
        setAccess(null);
        setBootstrapError(
          error instanceof Error ? error.message : "Tidak dapat memulihkan sesi.",
        );
      })
      .finally(() => setLoading(false));
  }, [refreshAccess]);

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
    () => ({ access, loading, bootstrapError, login, refreshAccess, logout }),
    [access, loading, bootstrapError, login, refreshAccess, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used inside AuthProvider");
  return context;
}
