import { after, test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "vite";

const vite = await createServer({ server: { middlewareMode: true, ws: false }, appType: "custom", optimizeDeps: {noDiscovery: true, include: []} });
after(() => vite.close());
const load = (path) => vite.ssrLoadModule(path);
const piece = (hash, stat = "CRITICAL", value = 7.8) => ({flat: {itemType: "ITEM_RELIQUARY", setNameTextMapHash: String(hash), reliquaryMainstat: {mainPropId: `FIGHT_PROP_${stat}`, statValue: value}, reliquarySubstats: [{appendPropId: "FIGHT_PROP_ATTACK", statValue: 19}]}});
const emblem = 2276480251, glad = 1212345779;
const amber = {
  avatarId: 10000021, skillDepotId: 2101,
  propMap: {1002: {val: "5"}, 4001: {val: "70"}},
  skillLevelMap: {10017: 10, 10032: 8, 10041: 6}, talentIdList: [1, 2, 3, 4, 5],
  proudSkillExtraLevelMap: {2132: 3}, fightPropMap: {20: 99},
  equipList: [{itemId: 15401, flat: {itemType: "ITEM_WEAPON"}, weapon: {level: 70, promoteLevel: 4, affixMap: {1: 3}}}, piece(emblem, "HP", 4780), piece(emblem, "CHARGE_EFFICIENCY", 51.8), piece(glad), piece(glad), piece(999)],
};

test("imports base talent order, ascensions, refinement, 2+2 and all equipped stats", async () => {
  const { convertShowcase } = await load("/src/showcase.ts");
  const result = convertShowcase([amber]);
  assert.deepEqual(result.issues, []);
  assert.deepEqual(result.builds, [{key: "amber", level: 70, maxLevel: 80, cons: 5, talents: [6,8,10], weapon: {key: "favoniuswarbow", level: 70, maxLevel: 70, refine: 4}, sets: [{key: "emblemofseveredfate", count: 2}, {key: "gladiatorsfinale", count: 2}], stats: {hp: 4780, er: 51.8, atk: 95, cr: 23.4}}]);
  const { generateConfig } = await load("/src/config.ts");
  const config = generateConfig({team: result.builds, rotation: [], settings: {iterations: 1, duration: 1, loop: false}});
  assert.match(config, /amber char lvl=70\/80 cons=5 talent=6,8,10;/);
  assert.match(config, /amber add weapon="favoniuswarbow" refine=4 lvl=70\/70;/);
  assert.match(config, /amber add stats hp=4780 atk=95 er=0.518 cr=0.234;/);
});

test("uses Traveler depot and accepts missing artifact slots and absent refinement", async () => {
  const { convertShowcase } = await load("/src/showcase.ts");
  const input = {...amber, avatarId: 10000007, skillDepotId: 708, skillLevelMap: {10117: 5, 10118: 8, 100557: 2}, equipList: [{itemId: 11101, flat: {itemType: "ITEM_WEAPON"}, weapon: {level: 1}}, piece(glad)]};
  const result = convertShowcase([input]);
  assert.deepEqual(result.issues, []);
  assert.equal(result.builds[0].key, "luminedendro");
  assert.deepEqual(result.builds[0].talents, [2,5,8]);
  assert.deepEqual(result.builds[0].weapon, {key:"dullblade", level:1, maxLevel:20, refine:1});
  assert.deepEqual(result.builds[0].sets, []);
});

test("applies a single four-piece effect and flags unsupported active sets or builds", async () => {
  const { convertShowcase } = await load("/src/showcase.ts");
  const weapon = amber.equipList[0];
  const good = {...amber, equipList: [weapon, ...Array.from({length:4}, () => piece(glad)), piece(emblem)]};
  const badSet = {...amber, equipList: [weapon, piece(999), piece(999)]};
  const badWeapon = {...amber, equipList: [{...weapon, itemId: -1}]};
  const result = convertShowcase([good]);
  assert.equal(result.builds.length, 1);
  assert.deepEqual(result.builds[0].sets, [{key:"gladiatorsfinale", count:4}]);
  assert.deepEqual([badSet, badWeapon, {...amber, avatarId: -1}].map((input) => convertShowcase([input]).issues[0]?.code), ["set", "weapon", "character"]);
});

test("fills empty slots without changing rotation, and rejects over-capacity imports atomically", async () => {
  const { convertShowcase } = await load("/src/showcase.ts");
  const { importShowcaseTeam, reducer } = await load("/src/state.ts");
  const [updated] = convertShowcase([amber]).builds;
  const old = {...updated, level: 20};
  const other = {...old, key: "bennett"};
  const untouched = {...old, key: "xiangling"};
  const rotation = [{kind: "action", id: "a", char: "amber", action: "burst", count: 1}];
  const settings = {iterations: 1, duration: 2, loop: true};
  const state = {team: [null, old, untouched, null], rotation, settings};
  const next = reducer(state, {type: "importShowcase", builds: [other, updated]});
  assert.deepEqual(next.team, [other, updated, untouched, null]);
  assert.equal(next.rotation, rotation);
  assert.equal(next.settings, settings);
  const full = {...state, team: [other, old, untouched, {...old, key: "kaeya"}]};
  assert.equal(importShowcaseTeam(full.team, [updated, {...old, key:"razor"}]), null);
  assert.equal(reducer(full, {type:"importShowcase", builds: [updated, {...old, key:"razor"}]}), full);
  assert.deepEqual(importShowcaseTeam(full.team, [updated]), [other, updated, untouched, full.team[3]]);
});
