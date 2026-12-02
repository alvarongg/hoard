import { notifyAutoAssigned } from "../lib/autoAssignNotice";
import { enqueueIfOffline } from "../offline/offlineMutation";

export const API_BASE_URL = import.meta.env.VITE_API_URL || "/api";

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly statusText: string,
    public readonly detail: string,
    /** Per-field messages of a FastAPI request-validation 422, keyed by field name. */
    public readonly fieldErrors: Record<string, string> = {},
  ) {
    super(detail);
    this.name = "ApiError";
  }
}

interface ValidationIssue {
  loc: (string | number)[];
  msg: string;
}

function isValidationIssue(value: unknown): value is ValidationIssue {
  return (
    typeof value === "object" &&
    value !== null &&
    Array.isArray((value as ValidationIssue).loc) &&
    typeof (value as ValidationIssue).msg === "string"
  );
}

/** Message and per-field errors from a ``{detail}`` body (string or FastAPI issue list). */
export function parseErrorDetail(body: unknown): {
  detail: string | null;
  fieldErrors: Record<string, string>;
} {
  if (typeof body !== "object" || body === null || !("detail" in body)) {
    return { detail: null, fieldErrors: {} };
  }
  const raw = (body as { detail: unknown }).detail;
  if (typeof raw === "string") return { detail: raw, fieldErrors: {} };
  if (!Array.isArray(raw)) return { detail: null, fieldErrors: {} };
  const fieldErrors: Record<string, string> = {};
  for (const issue of raw.filter(isValidationIssue)) {
    // ["body", "sub_category_ids", 0] -> "sub_category_ids" (skip list indexes).
    const names = issue.loc.filter((part): part is string => typeof part === "string");
    const field = names[names.length - 1] ?? "body";
    fieldErrors[field] ??= issue.msg;
  }
  const detail = Object.entries(fieldErrors)
    .map(([field, msg]) => `${field}: ${msg}`)
    .join("; ");
  return { detail: detail || null, fieldErrors };
}

function snakeToCamel(str: string): string {
  return str.replace(/_([a-z])/g, (_, letter: string) => letter.toUpperCase());
}

function camelToSnake(str: string): string {
  return str.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);
}

export function transformKeys<T>(
  obj: unknown,
  transformer: (key: string) => string,
): T {
  if (Array.isArray(obj)) {
    return obj.map((item) => transformKeys(item, transformer)) as T;
  }
  if (obj !== null && typeof obj === "object" && !(obj instanceof Date)) {
    const result: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(obj)) {
      result[transformer(key)] = transformKeys(value, transformer);
    }
    return result as T;
  }
  return obj as T;
}

export function toCamelCase<T>(obj: unknown): T {
  return transformKeys<T>(obj, snakeToCamel);
}

export function toSnakeCase<T>(obj: unknown): T {
  return transformKeys<T>(obj, camelToSnake);
}

export async function fetchApi<T>(
  endpoint: string,
  options: RequestInit = {},
): Promise<T> {
  const queued = await enqueueIfOffline(endpoint, options);
  if (queued) {
    // Offline: the mutation is stored in the queue and sent on reconnect.
    // The caller gets the submitted data back (undefined for DELETE).
    const method = (options.method ?? "GET").toUpperCase();
    return (
      method === "DELETE" ? undefined : toCamelCase(queued.optimistic)
    ) as T;
  }

  const url = `${API_BASE_URL}${endpoint}`;

  const headers: HeadersInit = {
    ...options.headers,
  };

  if (!(options.body instanceof FormData)) {
    (headers as Record<string, string>)["Content-Type"] = "application/json";
  }

  const response = await fetch(url, {
    ...options,
    headers,
  });

  if (!response.ok) {
    if (response.status === 401 && !endpoint.startsWith("/auth/")) {
      // Session expired or missing: let the app send the user to the login.
      window.dispatchEvent(new Event("hoard:unauthorized"));
    }
    let detail = response.statusText;
    let fieldErrors: Record<string, string> = {};
    try {
      const parsed = parseErrorDetail(await response.json());
      detail = parsed.detail ?? detail;
      fieldErrors = parsed.fieldErrors;
    } catch {
      // Not JSON: use statusText as fallback
    }
    throw new ApiError(response.status, response.statusText, detail, fieldErrors);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  const data: unknown = await response.json();
  const camel = toCamelCase<T>(data);
  notifyAutoAssigned(camel);
  return camel;
}
