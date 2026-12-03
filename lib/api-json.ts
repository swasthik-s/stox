import { isDesktop } from "@/services/platform";

/**
 * JSON fetch helper for the STOX API routes.
 *
 * The packaged desktop app is served from the Tauri asset protocol, where an
 * unknown path answers with `index.html`. Parsing that as JSON raised the
 * confusing `Unexpected token '<', "<!doctype "... is not valid JSON`, so every
 * API call goes through here: the reply type is checked first and failures are
 * reported as a readable message instead of a parse crash.
 */

export type ApiErrorCode = "unsupported" | "http" | "network" | "invalid";

export class ApiError extends Error {
  readonly code: ApiErrorCode;
  readonly status?: number;

  constructor(code: ApiErrorCode, message: string, status?: number) {
    super(message);
    this.name = "ApiError";
    this.code = code;
    this.status = status;
  }
}

const API_UNAVAILABLE =
  "This feature runs on the STOX web service and is not part of the desktop bundle yet. Open STOX in the browser to use it.";

type FetchJsonOptions = { unavailableMessage?: string };

function serverMessage(data: unknown, status: number): string {
  if (data && typeof data === "object") {
    const record = data as Record<string, unknown>;
    const candidate = record.error ?? record.message;
    if (typeof candidate === "string" && candidate.trim()) return candidate.trim();
  }
  return `The server could not complete the request (HTTP ${status}).`;
}

export async function fetchJson<T>(
  path: string,
  init?: RequestInit,
  options: FetchJsonOptions = {}
): Promise<T> {
  // The desktop shell has no Next.js routes; a fetch would land on the static
  // asset server and come back as HTML.
  if (isDesktop() && path.startsWith("/api/")) {
    throw new ApiError("unsupported", options.unavailableMessage ?? API_UNAVAILABLE);
  }

  let response: Response;
  try {
    response = await fetch(path, init);
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    throw new ApiError(
      "network",
      "Could not reach the STOX service. Check your connection and try again."
    );
  }

  const raw = await response.text().catch(() => "");
  let data: unknown;
  let parsed = false;
  if (raw.trim()) {
    try {
      data = JSON.parse(raw);
      parsed = true;
    } catch {
      parsed = false;
    }
  }

  if (!response.ok) {
    throw new ApiError("http", serverMessage(parsed ? data : null, response.status), response.status);
  }

  if (!parsed || data === undefined) {
    throw new ApiError(
      "invalid",
      "The server answered with a page instead of data. " + API_UNAVAILABLE
    );
  }

  return data as T;
}

/** Readable text for any thrown value, so the UI never shows "[object Object]". */
export function describeApiError(
  error: unknown,
  fallback = "Something went wrong. Please try again."
): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof DOMException && error.name === "AbortError") return "Request cancelled.";
  if (error instanceof Error && error.message.trim()) return error.message.trim();
  return fallback;
}
