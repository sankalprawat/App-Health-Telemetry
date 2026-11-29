import { API_BASE_URL, STORAGE_KEYS } from "@/config/constants";

export function isAbortError(err: unknown): boolean {
  if (typeof DOMException !== "undefined" && err instanceof DOMException) {
    return err.name === "AbortError";
  }
  return err instanceof Error && err.name === "AbortError";
}

export function getStoredToken(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(STORAGE_KEYS.accessToken);
}

export function setStoredToken(token: string): void {
  if (typeof window !== "undefined") {
    window.localStorage.setItem(STORAGE_KEYS.accessToken, token);
  }
}

export function clearStoredToken(): void {
  if (typeof window !== "undefined") {
    window.localStorage.removeItem(STORAGE_KEYS.accessToken);
  }
}

export async function request<T>(
  path: string,
  options: RequestInit = {},
  auth = true
): Promise<T> {
  const headers = new Headers(options.headers);
  if (!headers.has("Content-Type") && options.body) {
    headers.set("Content-Type", "application/json");
  }
  if (auth) {
    const token = getStoredToken();
    if (token) {
      headers.set("Authorization", `Bearer ${token}`);
    }
  }

  const fetchBase = typeof window !== "undefined" ? "" : API_BASE_URL;
  const res = await fetch(`${fetchBase}/api/v1${path}`, {
    ...options,
    headers,
  });

  if (!res.ok) {
    if (res.status === 401 && auth) {
      clearStoredToken();
      if (
        typeof window !== "undefined" &&
        window.location.pathname !== "/login" &&
        window.location.pathname !== "/signup"
      ) {
        window.location.replace("/login");
      }
    }

    let message = `Request failed (${res.status})`;
    try {
      const body = (await res.json()) as {
        detail?: string | Array<{ msg?: string; loc?: Array<string | number> }>;
      };
      if (typeof body.detail === "string" && body.detail.trim()) {
        message = body.detail;
      } else if (Array.isArray(body.detail) && body.detail.length > 0) {
        const formatted = body.detail
          .map((item) => {
            const field = Array.isArray(item.loc)
              ? item.loc.filter((part) => part !== "body").join(".")
              : "";
            const text = item.msg || "Invalid input";
            return field ? `${field}: ${text}` : text;
          })
          .join("; ");
        if (formatted) message = formatted;
      }
    } catch {
      // Ignore JSON parse errors on empty error responses
    }
    throw new Error(message);
  }

  if (res.status === 204) {
    return undefined as T;
  }

  return (await res.json()) as T;
}
