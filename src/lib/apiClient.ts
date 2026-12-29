const RAW_BASE = process.env.NEXT_PUBLIC_API_BASE_URL?.trim() || "";
const NORMALIZED_BASE = RAW_BASE.replace(/\/+$/, "");

/**
 * Resolves backend API URLs cleanly:
 * - Same-origin unified deployment (default): returns relative `/api/...`
 * - Decoupled frontend -> backend deployment: prepends `NEXT_PUBLIC_API_BASE_URL`
 */
export function apiUrl(path: string): string {
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  return NORMALIZED_BASE ? `${NORMALIZED_BASE}${normalizedPath}` : normalizedPath;
}

export async function apiFetch(
  path: string,
  init: RequestInit = {}
): Promise<Response> {
  return fetch(apiUrl(path), {
    credentials: "include",
    ...init,
  });
}
