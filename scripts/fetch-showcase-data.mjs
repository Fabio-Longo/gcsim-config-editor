// Generate the compact Enka-to-gcsim maps without updating names or downloading images.
import fs from "node:fs/promises";

const revision = process.argv[2] ?? "main";
const base = `https://raw.githubusercontent.com/genshinsim/gcsim/${revision}/ui/packages/ui/src/data/`;
const [characters, weapons, sets] = await Promise.all(["character", "weapon", "artifact"].map(async (type) => {
  const response = await fetch(`${base}${type}.dm.json`, { signal: AbortSignal.timeout(20000) });
  if (!response.ok) throw new Error(`${type}: HTTP ${response.status}`);
  return (await response.json()).data;
}));
const characterEntries = Object.entries(characters).flatMap(([key, row]) => {
  const { id, sub_id, skill_details: talents } = row;
  const ids = [talents?.attack, talents?.skill, talents?.burst];
  if (!Number.isInteger(id) || !ids.every((n) => Number.isInteger(n) && n > 0)) return [];
  return [[id === 10000005 || id === 10000007 ? `${id}-${sub_id}` : id, [key, ...ids]]];
});
const idEntries = (items, field) => Object.entries(items).flatMap(([key, row]) => row[field] > 0 ? [[row[field], key]] : []);
const toMap = (entries) => {
  const map = Object.fromEntries(entries);
  if (!entries.length || Object.keys(map).length !== entries.length) throw new Error("Empty or duplicate showcase IDs");
  return map;
};
const data = { characters: toMap(characterEntries), weapons: toMap(idEntries(weapons, "id")), sets: toMap(idEntries(sets, "text_map_id")) };
await fs.writeFile(new URL("../src/data/showcase.json", import.meta.url), JSON.stringify(data) + "\n");
console.log(Object.fromEntries(Object.entries(data).map(([kind, map]) => [kind, Object.keys(map).length])));
