import test from "node:test";
import assert from "node:assert/strict";
import worker from "../worker/src/index.mjs";

const origin = "https://fabio-longo.github.io";
const request = (path, method = "GET", from = origin) => worker.fetch(new Request(`https://worker.example${path}`, {method, headers: {Origin: from, ...(method === "OPTIONS" ? {"Access-Control-Request-Method": "GET"} : {})}}), {ALLOWED_ORIGINS: origin});
const route = "/api/showcase/618285856";

test("rejects bad UIDs and denied origins without contacting Enka", async (t) => {
  const outbound = t.mock.method(globalThis, "fetch", () => { throw new Error("unexpected upstream call"); });
  const bad = await request("/api/showcase/61828585x");
  assert.equal(bad.status, 400);
  assert.equal(bad.headers.get("Access-Control-Allow-Origin"), origin);
  const denied = await request(route, "GET", "https://other.example");
  assert.equal(denied.status, 403);
  assert.equal(denied.headers.get("Access-Control-Allow-Origin"), null);
  assert.equal(outbound.mock.callCount(), 0);
});

test("answers GET preflight", async () => {
  const response = await request(route, "OPTIONS");
  assert.equal(response.status, 204);
  assert.equal(response.headers.get("Access-Control-Allow-Origin"), origin);
  assert.equal(response.headers.get("Access-Control-Allow-Methods"), "GET, OPTIONS");
});

test("requests the fixed Enka URL and drops player metadata", async (t) => {
  t.mock.method(globalThis, "fetch", async (url, init) => {
    assert.equal(String(url), "https://enka.network/api/uid/618285856/");
    assert.equal(init.redirect, "manual");
    assert.ok(init.signal instanceof AbortSignal);
    return Response.json({ttl: 42, playerInfo: {nickname: "not imported"}, avatarInfoList: [{avatarId: 10000021, fightPropMap: {1: 999}}]});
  });
  const response = await request(route);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {avatars: [{avatarId: 10000021}]});
  assert.equal(response.headers.get("Cache-Control"), "private, max-age=42");
});

test("rejects an upstream redirect without fetching the new location", async (t) => {
  const upstream = t.mock.method(globalThis, "fetch", async () => Response.redirect("https://other.example/data", 302));
  const response = await request(route);
  assert.equal(response.status, 502);
  assert.deepEqual(await response.json(), {error: "upstream"});
  assert.equal(upstream.mock.callCount(), 1);
});

for (const [upstream, want, code] of [[404, 404, "not_found"], [429, 429, "rate_limited"], [500, 502, "upstream"], [200, 502, "upstream"]]) {
  test(`maps upstream ${upstream} ${code}`, async (t) => {
    t.mock.method(globalThis, "fetch", async () => new Response("invalid JSON", {status: upstream}));
    const response = await request(route);
    assert.equal(response.status, want);
    assert.equal(response.headers.get("Access-Control-Allow-Origin"), origin);
    assert.deepEqual(await response.json(), {error: code});
  });
}

test("reuses Enka TTL across callers without caching their CORS headers", async (t) => {
  const entries = new Map();
  globalThis.caches = {default: {
    async match(key) { return entries.get(key.url)?.clone(); },
    async put(key, value) { entries.set(key.url, value.clone()); },
  }};
  t.after(() => { delete globalThis.caches; });
  const upstream = t.mock.method(globalThis, "fetch", async () => Response.json({ttl: 42, playerInfo: {}}));
  const other = "https://custom.example";
  const a = await request(route);
  const b = await worker.fetch(new Request(`https://worker.example${route}?ignored=1`, {headers:{Origin:other}}), {ALLOWED_ORIGINS:other});
  assert.equal(a.status,404);
  assert.equal(b.status,404);
  assert.deepEqual(await b.json(), {error:"empty"});
  assert.equal(b.headers.get("Access-Control-Allow-Origin"),other);
  assert.equal(upstream.mock.callCount(),1);
});

for (const [status, body, want] of [[400, "wrong_uid", "invalid_uid"], [404, "profile_unavailable", "profile_unavailable"]]) {
  test(`preserves the upstream ${body} distinction`, async (t) => {
    t.mock.method(globalThis, "fetch", async () => Response.json({code: body}, {status}));
    const response = await request(route);
    assert.equal(response.status, status);
    assert.deepEqual(await response.json(), {error:want});
  });
}

test("distinguishes a hidden or empty showcase from a malformed upstream payload", async (t) => {
  t.mock.method(globalThis, "fetch", async () => Response.json({playerInfo: {}}));
  assert.deepEqual(await (await request(route)).json(), {error: "empty"});
});
