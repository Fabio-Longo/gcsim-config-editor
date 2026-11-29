export const isShowcaseUid = (uid: string) => /^[1-9][0-9]{8,9}$/.test(uid);

export function getShowcaseEndpoint(configured: string | undefined): string | null {
  if (!configured?.trim()) return null;
  try {
    const u = new URL(configured.trim());
    const local = ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname);
    if (u.protocol !== "https:" && !(local && u.protocol === "http:")) return null;
    if (u.username || u.password || u.search || u.hash || u.pathname !== "/") return null;
    return u.origin;
  } catch {
    return null;
  }
}

export class ShowcaseApiError extends Error {
  constructor(readonly code: "invalid_uid" | "empty" | "profile_unavailable" | "not_found" | "rate_limited" | "upstream") { super(code); }
}

export async function fetchShowcase(base: string, uid: string, signal?: AbortSignal): Promise<unknown[]> {
  if (!isShowcaseUid(uid)) throw new ShowcaseApiError("invalid_uid");
  const response = await fetch(`${base}/api/showcase/${uid}`, { signal, credentials: "omit", redirect: "error" });
  const body = await response.json().catch(() => null);
  if (response.ok && Array.isArray(body?.avatars)) return body.avatars;
  if (response.status === 429) throw new ShowcaseApiError("rate_limited");
  if (response.status === 404) throw new ShowcaseApiError(body?.error === "empty" || body?.error === "profile_unavailable" ? body.error : "not_found");
  if (response.status === 400 && body?.error === "invalid_uid") throw new ShowcaseApiError("invalid_uid");
  throw new ShowcaseApiError("upstream");
}
