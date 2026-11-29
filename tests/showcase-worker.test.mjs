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
    assert.equal(init.redirect, "error");
    assert.ok(init.signal instanceof AbortSignal);
    return Response.json({ttl: 42, playerInfo: {nickname: "not imported"}, avatarInfoList: [{avatarId: 10000021, fightPropMap: {1: 999}}]});
  });
  const response = await request(route);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {avatars: [{avatarId: 10000021}]});
  assert.equal(response.headers.get("Cache-Control"), "private, max-age=42");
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

test("distinguishes a hidden or empty showcase from a malformed upstream payload", async (t) => {
  t.mock.method(globalThis, "fetch", async () => Response.json({playerInfo: {}}));
  assert.deepEqual(await (await request(route)).json(), {error: "empty"});
});
