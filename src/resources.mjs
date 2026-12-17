/**
 * Ресурсы клиента сборки (assets/: блокстейты, модели, текстуры, переводы) по слоям,
 * как их видит игра — первый слой, где файл есть, побеждает.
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
  jarList,
  jarToc,
  platform,
  readEntry,
  zipEntries,
  zipRead,
} from "./jars.mjs";

const WORK = process.env.MC_RESOURCES_WORK_DIR ?? path.resolve(".");
const MODS = process.env.MC_RESOURCES_MODS_DIR ?? path.join(WORK, "mods");
const KUBEJS =
  process.env.MC_RESOURCES_KUBEJS_DIR ?? path.join(WORK, "instance", "kubejs");
const TOOLS_DIR = path.join(WORK, "tools");

const BASE = WORK;

/** Папка с assets/: файлы читаются с диска по запросу */
function dirLayer(label, root, kind) {
  return {
    label,
    kind,
    root,
    has: (p) => fs.existsSync(path.join(root, p)),
    read: (p) => {
      try {
        return fs.readFileSync(path.join(root, p));
      } catch {
        return null;
      }
    },
    list(prefix) {
      const out = [];
      const walk = (rel) => {
        const abs = path.join(root, rel);
        let names;
        try {
          names = fs.readdirSync(abs, { withFileTypes: true });
        } catch {
          return;
        }
        for (const d of names) {
          const r = rel ? `${rel}/${d.name}` : d.name;
          if (d.isDirectory()) walk(r);
          else out.push(r);
        }
      };
      walk(prefix.replace(/\/$/, ""));
      return out;
    },
  };
}

const zipCache = new Map();
function zipLayer(label, file, kind) {
  const toc = () => {
    const mtime = fs.statSync(file).mtimeMs;
    let c = zipCache.get(file);
    if (!c || c.mtime !== mtime) {
      c = { mtime, byName: new Map(zipEntries(file).map((e) => [e.name, e])) };
      zipCache.set(file, c);
    }
    return c.byName;
  };
  return {
    label,
    kind,
    has: (p) => toc().has(p),
    read: (p) => {
      const e = toc().get(p);
      return e ? zipRead(file, e) : null;
    },
    list: (prefix) =>
      [...toc().keys()].filter((n) => n.startsWith(prefix) && !n.endsWith("/")),
  };
}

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
      for (const e of tocs[i])
        if (e.name.startsWith("assets/"))
          (byPath.get(e.name) ?? byPath.set(e.name, [])).push(j);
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

/** Текстуры, которые атлас собирает при загрузке игры из палитры */
export function atlasSprites(layers) {
  const out = new Set();
  const add = (buf) => {
    let j;
    try {
      j = JSON.parse(buf.toString("utf8").replace(/^﻿/, ""));
    } catch {
      return;
    }
    for (const s of j?.sources ?? []) {
      if (
        String(s.type ?? "").replace(/^minecraft:/, "") !==
        "paletted_permutations"
      )
        continue;
      const sep = s.separator ?? "_";
      for (const t of s.textures ?? [])
        for (const k of Object.keys(s.permutations ?? {})) {
          const { ns, path: p } = resLoc(t);
          out.add(`${ns}:${p}${sep}${k}`);
        }
    }
  };
  const isAtlas = (p) => /^assets\/[^/]+\/atlases\/[^/]+\.json$/.test(p);
  for (const l of layers) {
    if (l.kind === "jars") {
      jarFor("");
      for (const [p, jars] of jarIndex.byPath)
        if (isAtlas(p))
          for (const j of jars) add(readEntry(j, p)?.data ?? Buffer.alloc(0));
    } else
      for (const p of l.list("assets/"))
        if (isAtlas(p)) add(l.read(p) ?? Buffer.alloc(0));
  }
  return out;
}

/** Файл из первого слоя, где он есть: { data, layer, from } или null */
export function findResource(layers, p) {
  for (const l of layers) {
    const data = l.read(p);
    if (data)
      return { data, layer: l, from: l.which ? `jar ${l.which(p)}` : l.label };
  }
  return null;
}

// ---------------------------------------------------------------- имена ресурсов

/** «ns:path» → { ns, path }; без namespace — minecraft */
export function resLoc(id, def = "minecraft") {
  const s = String(id ?? "").trim();
  const i = s.indexOf(":");
  return i < 0
    ? { ns: def, path: s }
    : { ns: s.slice(0, i), path: s.slice(i + 1) };
}

export const modelPath = (id) => {
  const { ns, path: p } = resLoc(id);
  return `assets/${ns}/models/${p}.json`;
};
export const texturePath = (id) => {
  const { ns, path: p } = resLoc(id);
  return `assets/${ns}/textures/${p}.png`;
};
export const blockstatePath = (id) => {
  const { ns, path: p } = resLoc(id);
  return `assets/${ns}/blockstates/${p}.json`;
};

export function readJsonRes(layers, p) {
  const r = findResource(layers, p);
  if (!r) return null;
  try {
    const text = r.data.toString("utf8").replace(/^﻿/, "");
    return { ...r, json: JSON.parse(text) };
  } catch (e) {
    return { ...r, json: null, error: e.message };
  }
}

// ---------------------------------------------------------------- модели: parent и текстуры

const BUILTIN = new Set([
  "builtin/generated",
  "builtin/entity",
  "builtin/missing",
]);

/**
 * Модель с цепочкой parent: { id, chain: [{ id, from }], textures (слитые),
 * elements (ближайшие), display (слитые по ключу), generated, entity,
 * missing: [id], loader, loaderJson, children, overrides, errors }.
 */
export function loadModel(layers, id) {
  const out = {
    id,
    chain: [],
    textures: {},
    elements: null,
    display: {},
    generated: false,
    entity: false,
    missing: [],
    errors: [],
    loader: null,
    children: null,
  };
  let cur = id;
  const seen = new Set();
  while (cur) {
    const { ns, path: p } = resLoc(cur);
    const key = `${ns}:${p}`;
    if (seen.has(key)) {
      out.errors.push(`цикл parent на ${key}`);
      break;
    }
    seen.add(key);
    if (BUILTIN.has(p) && ns === "minecraft") {
      out.chain.push({ id: key, from: "встроенная" });
      if (p === "builtin/generated") out.generated = true;
      if (p === "builtin/entity") out.entity = true;
      break;
    }
    const r = readJsonRes(layers, modelPath(key));
    if (!r) {
      out.missing.push(key);
      break;
    }
    out.chain.push({ id: key, from: r.from });
    if (!r.json) {
      out.errors.push(`${key}: JSON не разобрался (${r.error})`);
      break;
    }
    const m = r.json;
    for (const [k, v] of Object.entries(m.textures ?? {}))
      if (!(k in out.textures)) out.textures[k] = v;
    if (!out.elements && Array.isArray(m.elements)) out.elements = m.elements;
    for (const [k, v] of Object.entries(m.display ?? {}))
      if (!(k in out.display)) out.display[k] = v;
    if (!out.overrides && Array.isArray(m.overrides))
      out.overrides = m.overrides;
    if (!out.loader && m.loader) {
      out.loader = m.loader;
      out.loaderJson = m;
      if (m.children) out.children = m.children;
    }
    cur = typeof m.parent === "string" ? m.parent : null;
  }
  return out;
}

/** Текстура по ссылке: «#side» → textures.side; готовый ResourceLocation остаётся как есть. */
export function resolveTexture(textures, ref) {
  let r = ref;
  for (let i = 0; i < 16 && typeof r === "string" && r.startsWith("#"); i++)
    r = textures[r.slice(1)];
  if (r && typeof r === "object") r = r.sprite;
  return typeof r === "string" && !r.startsWith("#") ? r : null;
}

/** faces.texture — ключ textures с «#» или без него, по правилам BlockModel.getMaterial. */
export function resolveFaceTexture(textures, ref) {
  if (typeof ref !== "string") return null;
  return resolveTexture(textures, ref.startsWith("#") ? ref : `#${ref}`);
}

// ---------------------------------------------------------------- блокстейты

/** «facing=north,roll=false» → { facing: 'north', roll: 'false' } */
export function parseState(s) {
  const out = {};
  for (const part of String(s ?? "").split(",")) {
    const [k, v] = part.split("=").map((x) => x?.trim());
    if (k && v != null) out[k] = v;
  }
  return out;
}
export const stateText = (st) =>
  Object.entries(st)
    .map(([k, v]) => `${k}=${v}`)
    .join(",");

/** Подходит ли условие multipart «when» к состоянию */
export function whenMatches(when, st) {
  if (!when) return true;
  if (Array.isArray(when.OR)) return when.OR.some((w) => whenMatches(w, st));
  if (Array.isArray(when.AND)) return when.AND.every((w) => whenMatches(w, st));
  return Object.entries(when).every(([k, v]) => {
    const neg = String(v).startsWith("!");
    const vals = String(v).replace(/^!/, "").split("|");
    return neg ? !vals.includes(st[k]) : vals.includes(st[k]);
  });
}

/** Свойства и значения, упомянутые в блокстейте: Map(свойство → Set(значения)) */
export function statePropsOf(bs) {
  const props = new Map();
  const add = (k, v) =>
    (props.get(k) ?? props.set(k, new Set()).get(k)).add(String(v));
  for (const key of Object.keys(bs.variants ?? {}))
    for (const [k, v] of Object.entries(parseState(key))) add(k, v);
  const walk = (w) => {
    if (!w) return;
    if (Array.isArray(w.OR)) return w.OR.forEach(walk);
    if (Array.isArray(w.AND)) return w.AND.forEach(walk);
    for (const [k, v] of Object.entries(w))
      for (const x of String(v).replace(/^!/, "").split("|")) add(k, x);
  };
  for (const p of bs.multipart ?? []) walk(p.when);
  return props;
}

const firstModel = (v) => (Array.isArray(v) ? v[0] : v);

/** Модели блокстейта для состояния: [{ model, x, y, uvlock }], ключ варианта */
export function pickVariant(bs, want) {
  if (bs.variants) {
    const keys = Object.keys(bs.variants);
    const key =
      keys.find(
        (k) =>
          Object.entries(parseState(k)).every(
            ([p, v]) => want[p] == null || want[p] === v,
          ) && Object.keys(want).every((p) => p in parseState(k) || !k),
      ) ??
      keys.find((k) =>
        Object.entries(want).every(([p, v]) => parseState(k)[p] === v),
      ) ??
      keys[0];
    const v = firstModel(bs.variants[key]);
    return { key, parts: v ? [v] : [] };
  }
  const st = { ...want };
  for (const [k, vals] of statePropsOf(bs))
    if (st[k] == null) st[k] = [...vals][0];
  const parts = [];
  for (const p of bs.multipart ?? [])
    if (whenMatches(p.when, st)) parts.push(...[p.apply].flat().slice(0, 1));
  return { key: stateText(st), parts };
}
