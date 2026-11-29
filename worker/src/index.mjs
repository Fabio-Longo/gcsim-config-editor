const only = (object, keys) => object && typeof object === "object"
  ? Object.fromEntries(keys.filter((key) => Object.hasOwn(object, key)).map((key) => [key, object[key]]))
  : undefined;

function projectAvatar(avatar) {
  const result = only(avatar, ["avatarId", "skillDepotId", "talentIdList", "skillLevelMap"]);
  if (!result) return null;
  if (avatar.propMap) result.propMap = only(avatar.propMap, ["1002", "4001"]);
  if (Array.isArray(avatar.equipList)) {
    result.equipList = avatar.equipList.map((item) => {
      if (!item || typeof item !== "object") return null;
      return {
        itemId: item.itemId,
        weapon: only(item.weapon, ["level", "promoteLevel", "affixMap"]),
        flat: only(item.flat, ["itemType", "setNameTextMapHash", "equipType", "reliquaryMainstat", "reliquarySubstats"]),
      };
    });
  }
  return result;
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin");
    const allowed = (env.ALLOWED_ORIGINS ?? "").split(",").map((item) => item.trim());
    const headers = new Headers({ Vary: "Origin", "Cache-Control": "no-store" });
    if (origin && allowed.includes(origin)) headers.set("Access-Control-Allow-Origin", origin);
    const reply = (status, body) => Response.json(body, { status, headers });
    const fail = (status, error) => reply(status, { error });
    if (origin && !headers.has("Access-Control-Allow-Origin")) return fail(403, "origin_denied");
    const path = new URL(request.url).pathname;
    if (!path.startsWith("/api/showcase/")) return fail(404, "not_found");
    const uid = path.slice("/api/showcase/".length);
    if (!/^[1-9][0-9]{8,9}$/.test(uid)) return fail(400, "invalid_uid");
    if (request.method === "OPTIONS" && request.headers.get("Access-Control-Request-Method") === "GET") {
      headers.set("Access-Control-Allow-Methods", "GET, OPTIONS");
      return new Response(null, { status: 204, headers });
    }
    if (request.method !== "GET") {
      headers.set("Allow", "GET, OPTIONS");
      return fail(405, "method_not_allowed");
    }
    // Cache the projected public payload, never the caller's CORS headers.
    const cache = globalThis.caches?.default;
    const key = new Request(new URL(path, request.url).href);
    const cached = await cache?.match(key).catch(() => undefined);
    if (cached) {
      headers.set("Content-Type", "application/json");
      return new Response(cached.body, { status: cached.status, headers });
    }
    const cacheable = async (status, body, ttl) => {
      if (Number.isInteger(ttl) && ttl > 0) {
        const seconds = Math.min(ttl, 300);
        if (cache) await cache.put(key, Response.json(body, {
          status, headers: { "Cache-Control": `public, max-age=${seconds}` },
        })).catch(() => {});
        headers.set("Cache-Control", `private, max-age=${seconds}`);
      }
      return reply(status, body);
    };
    try {
      const response = await fetch(`https://enka.network/api/uid/${uid}/`, {
        // workerd supports manual redirects; any upstream 3xx fails the response.ok check.
        signal: AbortSignal.timeout(8000), redirect: "manual",
        headers: { "User-Agent": "gcsim-config-editor/1.0 (github.com/Fabio-Longo/gcsim-config-editor)", Accept: "application/json" },
      });
      if (response.status === 400 || response.status === 404) {
        const data = await response.json().catch(() => null);
        if (response.status === 400 && data?.code === "wrong_uid") return fail(400, "invalid_uid");
        if (response.status === 404) return cacheable(404, {
          error: data?.code === "profile_unavailable" ? "profile_unavailable" : "not_found",
        }, data?.ttl);
      }
      if (response.status === 429) {
        const retry = response.headers.get("Retry-After");
        if (retry) headers.set("Retry-After", retry);
        return fail(429, "rate_limited");
      }
      if (!response.ok) return fail(502, "upstream");
      const data = await response.json();
      if (!data || typeof data !== "object" || Array.isArray(data)) return fail(502, "upstream");
      const avatars = data.avatarInfoList;
      if ((avatars === undefined && data.playerInfo && typeof data.playerInfo === "object") ||
          (Array.isArray(avatars) && !avatars.length)) return cacheable(404, { error: "empty" }, data.ttl);
      if (!Array.isArray(avatars)) return fail(502, "upstream");
      return cacheable(200, { avatars: avatars.map(projectAvatar) }, data.ttl);
    } catch {
      return fail(502, "upstream");
    }
  },
};
