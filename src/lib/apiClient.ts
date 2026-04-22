/**
 * HTTP client for DataSense API — base URL, JSON defaults, typed errors.
 */

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly body?: unknown
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export type ApiSuccessBody<T> = {
  success: true;
  message: string;
  data: T;
};

type ApiErrorBody = {
  success: false;
  message: string;
};

/**
 * API base URL.
 * - Set `VITE_API_URL` for production or direct calls to Flask.
 * - In dev, leave unset to use the Vite proxy (`/api/*` → Flask); see `vite.config.ts`.
 */
export function getApiBaseUrl(): string {
  const raw = import.meta.env.VITE_API_URL;
  const trimmed = typeof raw === "string" ? raw.trim() : "";

  // إذا فيه ENV → استخدمه
  if (trimmed) return trimmed.replace(/\/$/, "");

  // في التطوير فقط
  if (import.meta.env.DEV) return "";

  // ❗ في الإنتاج لا تستخدم localhost
  throw new Error("VITE_API_URL is not set in production");
}

function joinUrl(path: string): string {
  const base = getApiBaseUrl();
  const p = path.startsWith("/") ? path : `/${path}`;
  if (base) return `${base}${p}`;
  // Dev only: same-origin `/api/login` → proxied to Flask `/login`
  return `/api${p}`;
}

async function parseBody(res: Response): Promise<unknown> {
  const text = await res.text();
  if (!text) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

function networkHelpMessage(): string {
  const direct = getApiBaseUrl();
  if (direct) {
    return `Cannot reach the API at ${direct}. Start the Flask server (cd backend && python app.py) and confirm the URL in .env.`;
  }
  return "Cannot reach the API. Start the Flask server on port 5000 (cd backend && python app.py), then retry.";
}

function messageFromUnknown(json: unknown, fallback: string): string {
  if (json && typeof json === "object" && "message" in json) {
    const m = (json as { message?: unknown }).message;
    if (typeof m === "string" && m.trim()) return m;
  }
  return fallback;
}

export const apiClient = {
  async get<TData>(path: string): Promise<ApiSuccessBody<TData>> {
    let res: Response;
    try {
      res = await fetch(joinUrl(path), {
        method: "GET",
        headers: {
          Accept: "application/json",
        },
      });
    } catch (cause) {
      throw new ApiError(networkHelpMessage(), 0, cause);
    }

    const json = await parseBody(res);

    if (!res.ok) {
      const msg = messageFromUnknown(json, res.statusText || "Request failed");
      throw new ApiError(msg, res.status, json);
    }

    if (
      json &&
      typeof json === "object" &&
      "success" in json &&
      (json as ApiErrorBody).success === false
    ) {
      throw new ApiError(
        messageFromUnknown(json, "Request failed"),
        res.status,
        json
      );
    }

    return json as ApiSuccessBody<TData>;
  },

  async post<TData>(path: string, body: unknown): Promise<ApiSuccessBody<TData>> {
    let res: Response;
    try {
      res = await fetch(joinUrl(path), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify(body),
      });
    } catch (cause) {
      throw new ApiError(networkHelpMessage(), 0, cause);
    }

    const json = await parseBody(res);

    if (!res.ok) {
      const msg = messageFromUnknown(json, res.statusText || "Request failed");
      throw new ApiError(msg, res.status, json);
    }

    if (
      json &&
      typeof json === "object" &&
      "success" in json &&
      (json as ApiErrorBody).success === false
    ) {
      throw new ApiError(
        messageFromUnknown(json, "Request failed"),
        res.status,
        json
      );
    }

    return json as ApiSuccessBody<TData>;
  },
};
