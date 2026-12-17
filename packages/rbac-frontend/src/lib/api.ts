let apiBaseUrl = "http://localhost:3000/api";
let tokenStorageKey = "frame-rbac-token";

export interface ApiClientConfig {
  baseUrl?: string;
  tokenStorageKey?: string;
}

export function configureApi(config: ApiClientConfig): void {
  if (config.baseUrl !== undefined) {
    apiBaseUrl = config.baseUrl.replace(/\/$/, "");
  }
  if (config.tokenStorageKey !== undefined && config.tokenStorageKey.trim()) {
    tokenStorageKey = config.tokenStorageKey.trim();
  }
}

export function getApiBaseUrl(): string {
  return apiBaseUrl;
}

export class ApiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

export function getStoredToken(): string | null {
  return sessionStorage.getItem(tokenStorageKey);
}

export function storeToken(token: string): void {
  sessionStorage.setItem(tokenStorageKey, token);
}

export function clearStoredToken(): void {
  sessionStorage.removeItem(tokenStorageKey);
}

export async function apiRequest<T>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const token = getStoredToken();
  if (token && path !== "/auth/login") {
    headers.set("Authorization", `Bearer ${token}`);
  }

  const response = await fetch(`${apiBaseUrl}${path}`, {
    ...init,
    headers,
  });

  if (response.status === 204) return undefined as T;

  const responseText = await response.text();
  let payload: unknown;
  if (responseText) {
    try {
      payload = JSON.parse(responseText);
    } catch {
      payload = responseText;
    }
  }

  if (!response.ok) {
    const message =
      typeof payload === "object" &&
      payload !== null &&
      "message" in payload &&
      typeof payload.message === "string"
        ? payload.message
        : `Request failed (${response.status})`;
    throw new ApiError(message, response.status);
  }

  return payload as T;
}
