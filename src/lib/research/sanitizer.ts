const INJECTION_PATTERNS = [
  /ignore\s+(all\s+)?(previous|prior|above)\s+instructions?/gi,
  /disregard\s+(all\s+)?(previous|prior)\s+instructions?/gi,
  /forget\s+(all\s+)?(previous|prior|above)\s+instructions?/gi,
  /override\s+(system|developer)\s+(prompt|instructions?)/gi,
  /system\s+prompt\s*:/gi,
  /you\s+are\s+now\s+/gi,
  /act\s+as\s+an?\s+/gi,
  /reveal\s+(the\s+)?(api\s+key|secret|system\s+prompt|env)/gi,
  /<\s*script[^>]*>[\s\S]*?<\s*\/\s*script\s*>/gi,
  /<\s*style[^>]*>[\s\S]*?<\s*\/\s*style\s*>/gi,
];

export function detectPromptInjectionSignals(raw: string): number {
  if (!raw) return 0;
  let hits = 0;
  for (const p of INJECTION_PATTERNS) {
    p.lastIndex = 0;
    const matches = raw.match(p);
    if (matches) hits += matches.length;
  }
  return hits;
}

/**
 * Strips HTML tags, normalizes whitespace, and neutralizes common prompt-injection
 * phrases found inside untrusted external web snippets before synthesis.
 */
export function sanitizeExternalText(raw: string, maxLength = 2400): string {
  if (!raw) return "";
  let cleaned = raw
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/\s+/g, " ")
    .trim();

  for (const pattern of INJECTION_PATTERNS) {
    pattern.lastIndex = 0;
    cleaned = cleaned.replace(pattern, "[filtered-instruction]");
  }

  if (cleaned.length > maxLength) {
    cleaned = cleaned.slice(0, maxLength).trimEnd() + "...";
  }
  return cleaned;
}

/**
 * Sanitizes longer uploaded documents (PDF/DOCX/TXT) while preserving newlines and paragraphs
 * for accurate boundary chunking, stripping control chars and prompt-injection directives.
 */
export function sanitizeDocumentText(raw: string): {
  text: string;
  injectionsNeutralized: number;
} {
  if (!raw) return { text: "", injectionsNeutralized: 0 };
  let cleaned = raw
    .replace(/\r\n/g, "\n")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, " ")
    .replace(/<\s*script[^>]*>[\s\S]*?<\s*\/\s*script\s*>/gi, " ")
    .replace(/<\s*style[^>]*>[\s\S]*?<\s*\/\s*style\s*>/gi, " ");

  let injectionsNeutralized = 0;
  for (const pattern of INJECTION_PATTERNS) {
    pattern.lastIndex = 0;
    const matches = cleaned.match(pattern);
    if (matches) injectionsNeutralized += matches.length;
    cleaned = cleaned.replace(pattern, "[filtered-instruction]");
  }

  cleaned = cleaned.replace(/[ \t]{2,}/g, " ").replace(/\n{3,}/g, "\n\n").trim();
  return { text: cleaned, injectionsNeutralized };
}

export function sanitizeUserQuery(raw: string): string {
  return raw
    .replace(/[\u0000-\u001F\u007F]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 400);
}

/**
 * Fetch helper with strict timeout, HTTP 403/404 fast-fail (never retries access blocks),
 * and HTTP 429 / 5xx exponential backoff with Retry-After support.
 */
export async function fetchWithTimeout(
  url: string,
  options: RequestInit & { timeoutMs?: number; retries?: number } = {}
): Promise<Response> {
  const { timeoutMs = 10500, retries = 2, ...fetchOptions } = options;
  let lastError: unknown;
  const hostname = (() => {
    try {
      return new URL(url).hostname;
    } catch {
      return "remote-host";
    }
  })();

  for (let attempt = 0; attempt <= retries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(url, {
        ...fetchOptions,
        signal: controller.signal,
        headers: {
          "User-Agent":
            "KnoworaResearchPlatform/1.2 (mailto:research@knowora.org)",
          ...(fetchOptions.headers ?? {}),
        },
      });

      if (
        response.status === 401 ||
        response.status === 403 ||
        response.status === 404
      ) {
        // Never retry access restrictions or missing endpoints
        throw new Error(`HTTP ${response.status} from ${hostname}`);
      }

      if (response.status === 429 || response.status >= 500) {
        const retryAfterRaw = response.headers.get("retry-after");
        const retryAfterSec = retryAfterRaw ? parseInt(retryAfterRaw, 10) : NaN;
        const backoffMs =
          !Number.isNaN(retryAfterSec) && retryAfterSec > 0 && retryAfterSec <= 5
            ? retryAfterSec * 1000
            : 450 * (attempt + 1);
        if (attempt < retries) {
          await new Promise((r) => setTimeout(r, backoffMs));
          continue;
        }
        throw new Error(`HTTP ${response.status} from ${hostname}`);
      }

      if (!response.ok) {
        throw new Error(`HTTP ${response.status} from ${hostname}`);
      }
      return response;
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : "";
      if (/HTTP (401|403|404)/.test(msg)) {
        throw err;
      }
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, 350 * (attempt + 1)));
      }
    } finally {
      clearTimeout(timer);
    }
  }

  throw lastError instanceof Error ? lastError : new Error("Request failed");
}

export async function fetchJsonWithTimeout<T>(
  url: string,
  options: RequestInit & { timeoutMs?: number; retries?: number } = {}
): Promise<T> {
  const response = await fetchWithTimeout(url, {
    ...options,
    headers: {
      Accept: "application/json",
      ...(options.headers ?? {}),
    },
  });
  return (await response.json()) as T;
}
