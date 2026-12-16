export interface ApiErrorShape {
  error?: string;
  message?: string;
}

function summarizeNonJsonBody(
  status: number,
  rawText: string,
  fallback: string,
  requestLabel?: string
): string {
  const cleaned = rawText
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (status === 413) {
    return "Upload chunk was rejected as too large by the server gateway (HTTP 413). Please try again.";
  }
  if (status === 502 || status === 503 || status === 504) {
    return `Server is temporarily busy or restarting (HTTP ${status}). Please wait a moment and try again.`;
  }
  if (status === 404) {
    const route = requestLabel ? ` for ${requestLabel}` : "";
    return `API route not found${route} (HTTP 404). Open the page from the DUBBER AI server URL and refresh.`;
  }
  if (cleaned) {
    const snippet = cleaned.length > 160 ? `${cleaned.slice(0, 160)}…` : cleaned;
    return `${fallback} (HTTP ${status}: ${snippet})`;
  }
  return `${fallback} (HTTP ${status})`;
}

export async function parseApiJson<T = Record<string, unknown>>(
  res: Response,
  fallbackError: string,
  requestLabel?: string
): Promise<T> {
  const rawText = await res.text();
  const contentType = res.headers.get("content-type") || "";
  const trimmed = rawText.trim();
  const looksLikeJson =
    contentType.includes("application/json") ||
    trimmed.startsWith("{") ||
    trimmed.startsWith("[");

  if (!looksLikeJson || !trimmed) {
    throw new Error(summarizeNonJsonBody(res.status, rawText, fallbackError, requestLabel));
  }

  let parsed: T & ApiErrorShape;
  try {
    parsed = JSON.parse(trimmed) as T & ApiErrorShape;
  } catch {
    throw new Error(summarizeNonJsonBody(res.status, rawText, fallbackError, requestLabel));
  }

  if (!res.ok) {
    const msg =
      (typeof parsed === "object" && parsed !== null && (parsed.error || parsed.message)) ||
      `${fallbackError} (HTTP ${res.status})`;
    throw new Error(String(msg));
  }

  return parsed;
}

export async function fetchApiJson<T = Record<string, unknown>>(
  input: RequestInfo | URL,
  init: RequestInit | undefined,
  fallbackError: string,
  retries = 2,
  allowRequestRetry = false
): Promise<T> {
  const request = typeof Request !== "undefined" && input instanceof Request ? input : undefined;
  const rawUrl = typeof input === "string" ? input : input instanceof URL ? input.href : request?.url || "";
  let requestLabel = rawUrl;
  try {
    const requestUrl = new URL(
      rawUrl,
      typeof window === "undefined" ? "http://localhost" : window.location.href
    );
    requestLabel = `${requestUrl.origin}${requestUrl.pathname}`;
  } catch {
    // Keep the raw request URL in the error when it cannot be parsed.
  }
  const method = (init?.method ?? request?.method ?? "GET").toUpperCase();
  const methodIsIdempotent = ["GET", "HEAD", "OPTIONS", "PUT", "DELETE"].includes(method);
  const canRetry = methodIsIdempotent || allowRequestRetry;
  let lastErr: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch(input, init);
      const isTransientGateway = res.status === 502 || res.status === 503 || res.status === 504;
      if (isTransientGateway && canRetry && attempt < retries) {
        await new Promise((r) => setTimeout(r, 1000 * (attempt + 1)));
        continue;
      }
      return await parseApiJson<T>(res, fallbackError, requestLabel);
    } catch (err) {
      lastErr = err;
      if (canRetry && attempt < retries && err instanceof TypeError) {
        await new Promise((r) => setTimeout(r, 1000 * (attempt + 1)));
        continue;
      }
      throw err;
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error(fallbackError);
}
