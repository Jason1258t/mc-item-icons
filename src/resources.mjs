/**
 * Ресурсы клиента сборки (assets/: блокстейты, модели, текстуры, переводы) по слоям,
 * как их видит игра — первый слой, где файл есть, побеждает.
 *
 * Общие примитивы ZIP, слоёв, моделей и блокстейтов берутся из @jason1258t/mc-resources 0.1.0
 * и реэкспортируются здесь; модуль оставляет адаптеры путей сборки (MC_*), сборку слоёв
 * и раскрытие общих jar-слоёв для атласов.
 *
 * Все пути настраиваются через createLayers(options) — нет жёсткой привязки к
 * структуре TFC (instance/, tools/, KubeJS). Слои передаются явно.
 *
 * Слои по умолчанию (если createLayers вызван без опций):
 *   1. resourcepacks — папки/zip в <work>/instance/resourcepacks
 *   2. kubejs — <kubejs>/<layer>/assets
 *   3. addons — <tools>/<mod>/src/main/resources
 *   4. jar модов — <mods>/*.jar (общий индекс по путям)
 *   5. Minecraft — client-extra jar (TFC_MINECRAFT_RESOURCES)
 *   6. NeoForge — platform jar (TFC_PLATFORM_JAR)
 */
import fs from "node:fs";
import path from "node:path";
import {
  atlasSprites as sharedAtlasSprites,
  blockstatePath,
  dirLayer,
  findResource,
  loadModel as sharedLoadModel,
  modelPath,
  parseState,
  pickVariant,
  readJsonRes,
  resLoc,
  resolveFaceTexture,
  resolveTexture,
  statePropsOf,
  stateText,
  texturePath,
  whenMatches,
  zipLayer,
} from "@jason1258t/mc-resources";
import { jarList, jarToc, platform, readEntry } from "./jars.mjs";

export {
  blockstatePath,
  findResource,
  modelPath,
  parseState,
  pickVariant,
  readJsonRes,
  resLoc,
  resolveFaceTexture,
  resolveTexture,
  statePropsOf,
  stateText,
  texturePath,
  whenMatches,
};

const WORK = process.env.MC_RESOURCES_WORK_DIR ?? path.resolve(".");
const KUBEJS =
  process.env.MC_RESOURCES_KUBEJS_DIR ?? path.join(WORK, "instance", "kubejs");
const TOOLS_DIR = path.join(WORK, "tools");

const BASE = WORK;

/** Jar мода из mods/ — через оглавление jars.mjs */
function jarLayer(jar) {
  return {
    label: `jar ${jar}`,
    kind: "jar",
    jar,
    has: (p) => jarToc(jar).some((e) => e.name === p),
    read: (p) => readEntry(jar, p)?.data ?? null,
    list: (prefix) =>
      jarToc(jar)
        .filter((e) => e.name.startsWith(prefix) && !e.name.endsWith("/"))
        .map((e) => e.name),
  };
}

/** Папки аддонов: tools/<мод>/src/main/resources с assets/ или data/ */
export function addonDirs() {
  const out = [];
  if (!fs.existsSync(TOOLS_DIR)) return out;
  for (const mod of fs.readdirSync(TOOLS_DIR).sort()) {
    const res = path.join(TOOLS_DIR, mod, "src/main/resources");
    if (
      fs.existsSync(path.join(res, "assets")) ||
      fs.existsSync(path.join(res, "data"))
    )
      out.push({ name: mod, dir: path.join(TOOLS_DIR, mod), res });
  }
  return out;
}

/** Ресурсы Minecraft: client-extra jar по пути TFC_MINECRAFT_RESOURCES */
export function minecraftResources() {
  const f = process.env.TFC_MINECRAFT_RESOURCES;
  return f && fs.existsSync(f) ? f : null;
}

/** Jar модов — общий индекс по путям */
let jarIndex = null;
function jarFor(p, skip = null) {
  const jars = jarList();
  const tocs = jars.map((j) => jarToc(j));
  if (
    !jarIndex ||
    jarIndex.tocs.length !== tocs.length ||
    jarIndex.tocs.some((t, i) => t !== tocs[i])
  ) {
    const byPath = new Map();
    jars.forEach((j, i) => {
      for (const e of tocs[i]) {
        if (!e.name.startsWith("assets/")) continue;
        const list = byPath.get(e.name);
        if (list) list.push(j);
        else byPath.set(e.name, [j]);
      }
    });
    jarIndex = { tocs, byPath };
  }
  return jarIndex.byPath.get(p)?.find((j) => !skip?.has(j)) ?? null;
}

/**
 * Слои ресурсов. options:
 *   { addon: папка аддона } — только он (+ Minecraft/NeoForge, если withDeps)
 *   { jar: путь к jar } — только этот jar (+ то же)
 *   { resourcepacks: [], kubejs: [], addons: [], jars: [], withDeps: true }
 *   без options — вся сборка по путям по умолчанию
 */
export function createLayers(options = null) {
  const withDeps = options?.withDeps !== false;
  const layers = [];
  const addDir = (label, root, kind) => {
    if (fs.existsSync(path.join(root, "assets")))
      layers.push(dirLayer(label, root, kind));
  };
  const addZip = (label, file, kind) => {
    if (fs.existsSync(file)) layers.push(zipLayer(label, file, kind));
  };

  if (!options) {
    const rp = path.join(BASE, "instance", "resourcepacks");
    if (fs.existsSync(rp))
      for (const f of fs.readdirSync(rp).sort()) {
        const abs = path.join(rp, f);
        if (fs.statSync(abs).isDirectory())
          addDir(`ресурспак ${f}`, abs, "resourcepack");
        else if (
          f.endsWith(".zip") &&
          !fs.existsSync(abs.replace(/\.zip$/, ""))
        )
          addZip(`ресурспак ${f}`, abs, "resourcepack");
      }
    if (fs.existsSync(KUBEJS))
      for (const l of fs.readdirSync(KUBEJS).sort()) {
        const dir = path.join(KUBEJS, l);
        if (fs.existsSync(path.join(dir, "assets")))
          addDir(`KubeJS ${l}`, dir, "kubejs");
      }
    for (const a of addonDirs())
      addDir(`аддон tools/${a.name}`, a.res, "addon");
    layers.push({
      label: "jar модов",
      kind: "jars",
      has: (p) => Boolean(jarFor(p)),
      read: (p) => {
        const j = jarFor(p);
        return j ? (readEntry(j, p)?.data ?? null) : null;
      },
      list: (prefix) => {
        jarFor("");
        return [...jarIndex.byPath.keys()].filter(
          (n) => n.startsWith(prefix) && !n.endsWith("/"),
        );
      },
    });
  } else if (options.addon) {
    addDir(`аддон ${options.addon}`, options.addon, "addon");
  } else if (options.jar) {
    layers.push(jarLayer(options.jar));
  }
  if (!options || withDeps) {
    const mc = minecraftResources();
    if (mc) layers.push(zipLayer("Minecraft", mc, "minecraft"));
    const nf = platform()?.classes;
    if (nf) layers.push(zipLayer("NeoForge", nf, "minecraft"));
  }
  return layers;
}

/** Алиас createLayers для совместимости с API render.mjs */
export const resourceLayers = createLayers;

/** Слой «jar модов» (общий индекс по путях) — запасной слой */
export function modJarsLayer() {
  return {
    label: "jar модов",
    kind: "jars",
    has: (p) => Boolean(jarFor(p)),
    read: (p) => {
      const j = jarFor(p);
      return j ? (readEntry(j, p)?.data ?? null) : null;
    },
    which: (p) => jarFor(p),
    list: () => [],
  };
}

/** Только ресурсы Minecraft и NeoForge — запасной слой */
export function platformLayers() {
  const out = [];
  const mc = minecraftResources();
  if (mc) out.push(zipLayer("Minecraft", mc, "minecraft"));
  const nf = platform()?.classes;
  if (nf) out.push(zipLayer("NeoForge", nf, "minecraft"));
  return out;
}

/** Отдельные слои по jar модов — чтобы один и тот же путь атласа читался из каждого jar */
function jarLayers() {
  return jarList().map((jar) => jarLayer(jar));
}

/**
 * Текстуры, которые атлас собирает при загрузке игры из палитры.
 * Общий слой kind="jars" раскрывается в отдельные jar-слои: одинаковый путь атласа
 * в разных jar должен быть прочитан из каждого, а не только из первого.
 */
export function atlasSprites(layers) {
  const expanded = [];
  for (const l of layers) {
    if (l.kind === "jars") expanded.push(...jarLayers());
    else expanded.push(l);
  }
  return sharedAtlasSprites(expanded);
}

/**
 * Модель с цепочкой parent; поля loaderJson/overrides без значения не добавляются,
 * как в прежнем контракте пакета (mc-resources 0.1.0 возвращает их null).
 */
export function loadModel(layers, id) {
  const m = sharedLoadModel(layers, id);
  if (m.loaderJson === null) delete m.loaderJson;
  if (m.overrides === null) delete m.overrides;
  return m;
}
