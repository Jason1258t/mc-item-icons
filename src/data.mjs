/**
 * Минимальные данные сборки для автономного пакета.
 * mods() возвращает карту модов по id (namespace) — из pack-manifest.json если есть, иначе пустую.
 * pack-manifest.json задаётся через переменную окружения MC_RESOURCES_PACK_MANIFEST
 * или ищется по умолчанию в ./pack-manifest.json.
 */
import fs from "node:fs";
import path from "node:path";

const MANIFEST =
  process.env.MC_RESOURCES_PACK_MANIFEST ?? path.resolve("pack-manifest.json");

let modsCache = null;
let modsMtime = null;

/** Моды сборки по id (namespace): название, версия, jar — из pack-manifest.json */
export function mods() {
  try {
    const mtime = fs.statSync(MANIFEST).mtimeMs;
    if (modsCache !== null && modsMtime === mtime) return modsCache;
    const raw = JSON.parse(fs.readFileSync(MANIFEST, "utf8"));
    const map = new Map((raw?.mods ?? []).map((x) => [x.id, x]));
    modsCache = map;
    modsMtime = mtime;
    return map;
  } catch {
    return new Map();
  }
}
