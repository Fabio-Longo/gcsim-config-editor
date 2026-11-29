import { charByKey, setByKey, weaponByKey } from "./data";
import metadata from "./data/showcase.json";
import type { CharConfig } from "./state";

type Obj = Record<string, unknown>;
const object = (value: unknown): Obj | undefined =>
  value && typeof value === "object" && !Array.isArray(value) ? value as Obj : undefined;
const lookup = <T>(rows: Record<string, T>, key: string): T | undefined => Object.prototype.hasOwnProperty.call(rows, key) ? rows[key] : undefined;
const integer = (value: unknown, min: number, max: number): number | undefined => {
  const n = typeof value === "string" && /^\d+$/.test(value) ? Number(value) : value;
  return typeof n === "number" && Number.isInteger(n) && n >= min && n <= max ? n : undefined;
};
const caps = [20, 40, 50, 60, 70, 80, 90];
function levelPair(rawLevel: unknown, rawAsc: unknown, character = false) {
  const level = integer(rawLevel, 1, character ? 100 : 90);
  const phase = rawAsc === undefined ? 0 : integer(rawAsc, 0, 6);
  if (level === undefined || phase === undefined) return;
  const maxLevel = character && phase === 6 && level > 90 ? level : caps[phase];
  if (level > maxLevel) return;
  return { level, maxLevel };
}
const prop = (map: Obj | undefined, id: string) => object(map?.[id])?.val ?? object(map?.[id])?.ival;
const statsByProp = new Map(Object.entries({
  HP: "hp", HP_PERCENT: "hp%", ATTACK: "atk", ATTACK_PERCENT: "atk%", DEFENSE: "def", DEFENSE_PERCENT: "def%",
  ELEMENT_MASTERY: "em", CHARGE_EFFICIENCY: "er", CRITICAL: "cr", CRITICAL_HURT: "cd", HEAL_ADD: "heal",
  FIRE_ADD_HURT: "pyro%", WATER_ADD_HURT: "hydro%", ICE_ADD_HURT: "cryo%", ELEC_ADD_HURT: "electro%",
  WIND_ADD_HURT: "anemo%", ROCK_ADD_HURT: "geo%", GRASS_ADD_HURT: "dendro%", PHYSICAL_ADD_HURT: "phys%",
}).map(([key, stat]) => [`FIGHT_PROP_${key}`, stat]));

export interface ImportIssue {
  code: "character" | "levels" | "talents" | "weapon" | "set" | "artifact";
  avatarId?: number;
  key?: string;
}
class InvalidBuild extends Error {
  constructor(readonly code: ImportIssue["code"]) { super(code); }
}
function invalid(code: ImportIssue["code"]): never { throw new InvalidBuild(code); }

function convertBuild(avatar: Obj, key: string, ids: number[]): CharConfig {
  const props = object(avatar.propMap);
  const levels = levelPair(prop(props, "4001"), prop(props, "1002"), true) ?? invalid("levels");
  const constellations = avatar.talentIdList ?? [];
  if (!Array.isArray(constellations) || constellations.length > 6) invalid("talents");
  const skillMap = object(avatar.skillLevelMap);
  const talents = ids.map((id) => integer(skillMap?.[id], 1, 10) ?? invalid("talents"));
  const [attack, skill, burst] = talents;

  if (!Array.isArray(avatar.equipList)) invalid("weapon");
  const pieces = avatar.equipList.map((item) => object(item) ?? invalid("artifact"));
  const byType = (type: string) => pieces.filter((item) => object(item.flat)?.itemType === type);
  const equippedWeapons = byType("ITEM_WEAPON");
  if (equippedWeapons.length !== 1) invalid("weapon");
  const wornWeapon = equippedWeapons[0];
  const rawWeapon = object(wornWeapon.weapon);
  const weaponKey = lookup(metadata.weapons, String(wornWeapon.itemId));
  if (!weaponKey || weaponByKey.get(weaponKey)?.type !== charByKey.get(key)?.weapon) invalid("weapon");
  const weaponLevels = levelPair(rawWeapon?.level, rawWeapon?.promoteLevel) ?? invalid("weapon");
  const affix = rawWeapon?.affixMap;
  const ranks = Object.values(object(affix) ?? {});
  if ((affix !== undefined && !object(affix)) || ranks.length > 1) invalid("weapon");
  const refine = (ranks.length ? (integer(ranks[0], 0, 4) ?? invalid("weapon")) : 0) + 1;

  const artifacts = byType("ITEM_RELIQUARY");
  if (artifacts.length > 5 || artifacts.length + 1 !== pieces.length) invalid("artifact");
  const counts = new Map<string, number>();
  const stats: Record<string, number> = {};
  const addStat = (row: unknown, propKey: string) => {
    const prop = object(row);
    const key = statsByProp.get(String(prop?.[propKey]));
    const value = prop?.statValue;
    if (!key || typeof value !== "number" || !Number.isFinite(value) || value < 0) invalid("artifact");
    stats[key] = Math.round(((stats[key] ?? 0) + value) * 10000) / 10000;
  };
  for (const item of artifacts) {
    const flat = object(item.flat)!;
    const hash = integer(flat.setNameTextMapHash, 1, 0xffffffff) ?? invalid("set");
    counts.set(String(hash), (counts.get(String(hash)) ?? 0) + 1);
    addStat(flat.reliquaryMainstat, "mainPropId");
    const subs = flat.reliquarySubstats ?? [];
    if (!Array.isArray(subs)) invalid("artifact");
    for (const sub of subs) addStat(sub, "appendPropId");
  }
  const sets: CharConfig["sets"] = [];
  for (const [hash, count] of counts) {
    if (count < 2) continue;
    const setKey = lookup(metadata.sets, hash);
    if (!setKey || !setByKey.has(setKey)) invalid("set");
    sets.push({ key: setKey, count: count >= 4 ? 4 : 2 });
  }
  return { key, ...levels, cons: constellations.length, talents: [attack, skill, burst], weapon: { key: weaponKey, ...weaponLevels, refine }, sets, stats };
}

export function convertShowcase(avatars: unknown[]): { builds: CharConfig[]; issues: ImportIssue[] } {
  const builds = new Map<string, CharConfig>();
  const issues: ImportIssue[] = [];
  for (const value of avatars) {
    const avatar = object(value);
    const avatarId = integer(avatar?.avatarId, 1, Number.MAX_SAFE_INTEGER);
    const id = avatarId === 10000005 || avatarId === 10000007 ? `${avatarId}-${avatar?.skillDepotId}` : String(avatarId);
    const row = lookup(metadata.characters, id);
    const key = row?.[0];
    if (!avatar || !row || typeof key !== "string" || !charByKey.has(key)) {
      issues.push({ code: "character", avatarId });
      continue;
    }
    try {
      if (!builds.has(key)) builds.set(key, convertBuild(avatar, key, row.slice(1).map(Number)));
    } catch (error) {
      if (!(error instanceof InvalidBuild)) throw error;
      issues.push({ code: error.code, avatarId, key });
    }
  }
  return { builds: [...builds.values()], issues };
}
