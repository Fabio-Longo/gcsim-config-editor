# Showcase Import Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Import playable public Genshin showcase builds by UID into the existing team editor.

**Architecture:** GitHub Pages hosts Vite's static frontend; a separate Cloudflare Worker fetches and projects Enka data. A pure mapper converts the public avatar payload using generated gcsim metadata; team state applies selected builds atomically.

**Tech Stack:** React, TypeScript, Vite, Node test tools, Cloudflare Workers.

**Spec:** `docs/superpowers/specs/2026-11-29-showcase-import-design.md`

## Global Constraints

- Preserve existing GitHub Pages hosting and work when `VITE_SHOWCASE_API_URL` is unset.
- Only public showcase data; no automatic replacement or changes to rotation/settings.
- Use base combat talent levels and equipped artifact stats only; gcsim applies set bonuses.

## Review Focus

- Gateway errors remain readable by the allowed Pages origin; malformed payloads are not presented as empty showcases.
- Separate a Traveler's elemental forms by skill depot and read talents by ID, not object order.
- Inactive off-set pieces still contribute stats; don't add an inactive set effect.
- A full team may update existing heroes, but an over-capacity mixed selection must not mutate it.
- Production build without Worker URL must not try a relative API request to Pages.

### Task 1: Worker

- [ ] Write `tests/showcase-worker.test.mjs`: assert status/CORS for allowed and denied origins, no fetch on invalid UID, dispatch of 404/429/5xx or malformed data, timeout/fixed upstream route, and response with avatar data but no `playerInfo`.
- [ ] Run that file with `node --test` and confirm RED.
- [ ] Create `worker/src/index.mjs` with default `fetch(request, env)`, `GET /api/showcase/<uid>`, and success `{avatars:[...]}` or error `{error:code}`. Add `worker/wrangler.toml` with Pages origin setting. Forward only fields needed by the mapper.
- [ ] Run Worker tests and commit `feat: add Genshin showcase gateway`.

### Task 2: Conversion and import semantics

- [ ] Write mapper and state tests for one sample and Traveler, missing/unknown mappings, weapon refinement, stats conversion, ascension caps, 2+2/4+1 and an empty slot, existing slots and atomic capacity. Verify config text and unchanged rotation/settings.
- [ ] Run tests and confirm RED.
- [ ] Create `scripts/fetch-showcase-data.mjs` to generate `src/data/showcase.json` from upstream gcsim identifier tables. Implement `convertShowcase(avatars: unknown[]): {builds: CharConfig[]; issues: ImportIssue[]}` in `src/showcase.ts`. Add state action `importShowcase` with `builds: CharConfig[]` and a pure capacity check used by reducer and UI.
- [ ] Run mapper and state tests and commit `feat: convert showcases into gcsim builds`.

### Task 3: UI and static deploy

- [ ] Write tests for API URL validation and worker error classification, and exercise dialog in browser: absent URL, async lookup, cancel, selection/apply, and full team.
- [ ] Add `src/components/ShowcaseImport.tsx`, styles, team-header entry point, English and Russian translation keys, GitHub Pages build variable, and README setup. Do not deploy without account access.
- [ ] Run full tests and `npm run build` with and without `VITE_SHOWCASE_API_URL`; smoke test deployed shape locally against one public showcase and generated config. Commit `feat: import public showcases from the team editor`.
