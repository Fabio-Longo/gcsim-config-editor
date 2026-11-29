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
    try {
      const response = await fetch(`https://enka.network/api/uid/${uid}/`, {
        signal: AbortSignal.timeout(8000), redirect: "error",
        headers: { "User-Agent": "gcsim-config-editor/1.0 (github.com/Fabio-Longo/gcsim-config-editor)", Accept: "application/json" },
      });
      if (response.status === 404) return fail(404, "not_found");
      if (response.status === 429) {
        const retry = response.headers.get("Retry-After");
        if (retry) headers.set("Retry-After", retry);
        return fail(429, "rate_limited");
      }
      if (!response.ok) return fail(502, "upstream");
      const data = await response.json();
      if (!data || typeof data !== "object" || Array.isArray(data)) return fail(502, "upstream");
      const avatars = data.avatarInfoList;
      if (avatars === undefined && data.playerInfo && typeof data.playerInfo === "object") return fail(404, "empty");
      if (!Array.isArray(avatars)) return fail(502, "upstream");
      if (!avatars.length) return fail(404, "empty");
      if (Number.isInteger(data.ttl) && data.ttl > 0) {
        headers.set("Cache-Control", `private, max-age=${Math.min(data.ttl, 300)}`);
      }
      return reply(200, { avatars: avatars.map(projectAvatar) });
    } catch {
      return fail(502, "upstream");
    }
  },
};
