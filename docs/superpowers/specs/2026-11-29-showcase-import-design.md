# Public Genshin showcase import

## Intent and scope

Turn playable builds already exposed on the public Genshin showcase into editable gcsim team entries. Keep the existing GitHub Pages frontend, export format, and manual editor. Do not import hidden builds, saved Enka profile builds, player-identifying metadata other than the UID needed for lookup, or simulate effects that gcsim cannot represent.

## Approaches

- Separate Cloudflare Worker (selected): one UID lookup from the browser without moving the frontend. Requires a separately deployed endpoint.
- Manual Enka JSON upload: no infrastructure, but users must leave the editor to fetch data. Not selected.
- Direct browser fetch: the tested Enka response did not allow the Pages origin via CORS. Not viable as tested.

## Deployment and API

The frontend continues to build with Vite and publish `dist` through GitHub Pages. A public HTTPS Worker URL is injected at build time via `VITE_SHOWCASE_API_URL` (GitHub Actions repository variable); it is not a secret. If missing, the rest of the editor remains usable and the import control explains why it is unavailable. Document how to deploy the Worker separately, configure its Pages/local-development origin allowlist, set the variable, and rebuild Pages. Do not add credentials to the frontend or assume access to a Cloudflare account.

The Worker handles only `GET /api/showcase/<uid>` and its preflight, accepts strictly validated UIDs, and requests only the fixed Enka UID endpoint with a bounded timeout and explicit User-Agent. Reject redirects rather than forwarding them. Set CORS for explicitly configured origins and `Vary: Origin`, including errors. Return a narrow response with only the fields needed for import and distinguish invalid UID, missing/empty showcase, upstream rate limits, and temporary failure. Respect Enka cache lifetime and document that CORS is not authentication or a rate limit. Do not log UIDs in application code.

## Conversion and editor behavior

Add an Import from showcase dialog alongside the team: UID → preview supported builds and any import issues → select builds → apply. Use gcsim's generated metadata for avatar, Traveler skill-depot, talent order, weapon, and set identifiers; update the editor's existing data generator or a reproducible companion step. Use base combat talent levels, not constellation-boosted display levels. Read explicit character and weapon levels, ascension and weapon refinement. Aggregate only equipped artifact main stats and substats, in the editor's current units. Emit supported set counts at their active thresholds; gcsim applies the bonuses itself. Never derive artifact stats from the full character sheet. A missing artifact slot is valid; report unsupported mappings rather than silently inserting defaults or incomplete builds. Import need not retain artifact piece metadata not represented in gcsim's config.

Update existing characters by key without touching their rotations; put new characters into unoccupied slots. If there is insufficient room, tell the user which selections do not fit and ask them to free slots; never silently replace a different character. No auto-apply after lookup. Preserve simulation settings and all non-imported slots. Reuse translation infrastructure and ensure both Russian and English copy is clear.

## Verification and release

Verify mapper cases including Traveler, talent ordering and base levels, ascension boundaries, refinements, 2+2 and 4+1 sets, missing artifact pieces, units, and unknown IDs. Verify Worker routing, CORS allow/deny and failure handling against mocked Enka; verify a live public showcase separately. Verify import into empty and existing slots, full-team protection, preservation of rotation/settings, generated gcsim text, and the production build with and without the endpoint. Local test success is not a claim of production deployment; verify live Pages → Worker separately if deployment access is available.
