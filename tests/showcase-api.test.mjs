import { after, test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "vite";
const vite = await createServer({ server: {middlewareMode: true, ws: false}, appType: "custom", optimizeDeps: {noDiscovery: true, include: []} });
after(() => vite.close());
const api = () => vite.ssrLoadModule("/src/showcaseApi.ts");

test("doesn't treat an absent or relative gateway as a Pages route", async () => {
  const { getShowcaseEndpoint } = await api();
  for (const url of [undefined, "", "/api", "https://a.example/?x=1", "http://a.example", "https://u:p@a.example"]) assert.equal(getShowcaseEndpoint(url), null);
  assert.equal(getShowcaseEndpoint(" https://worker.example/ "), "https://worker.example");
  assert.equal(getShowcaseEndpoint("http://127.0.0.1:8787"), "http://127.0.0.1:8787");
});

test("reports Worker errors and never returns a malformed success", async (t) => {
  const { fetchShowcase } = await api();
  const backend = t.mock.method(globalThis, "fetch", async () => Response.json({error: "empty"}, {status:404}));
  await assert.rejects(fetchShowcase("https://worker.example", "618285856"), {code:"empty"});
  assert.equal(backend.mock.calls[0].arguments[0], "https://worker.example/api/showcase/618285856");
  backend.mock.mockImplementation(async () => Response.json({avatars: "invalid"}));
  await assert.rejects(fetchShowcase("https://worker.example", "618285856"), {code:"upstream"});
  await assert.rejects(fetchShowcase("https://worker.example", "61828585x"), {code:"invalid_uid"});
  assert.equal(backend.mock.callCount(), 2);
});
