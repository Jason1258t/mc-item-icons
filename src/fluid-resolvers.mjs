/**
 * Определение жидкости и цветов красителей поверх явно переданных jar/platform
 * providers. Модуль внутренний: публичные `fluidLook`/`dyeColors` из fluids.mjs
 * и экземпляр `createRendererRuntime` собирают резолверы здесь, поэтому кеши
 * принадлежат вызывающему, а не модулю.
 *
 * Логика разбора классов та же, что в fluids.mjs: цвет — первое «цветовое»
 * int у константы перечисления / `new Record(…)`, `static final int <ИМЯ>_COLOR`,
 * `DyeColor.textureDiffuseColor`, анонимный IClientFluidTypeExtensions и
 * `make("имя", rl("…_still"), …)`; иначе своя текстура `block/fluid/<имя>_still`.
 */
import fs from "node:fs";
import {
  parseClass,
  clinitValues,
  instructions,
} from "jvm-class-inspector/classfile";

const WATER_STILL = "minecraft:block/water_still";
const MOLTEN_STILL = "tfc:block/molten_still";
const EXT =
  "net/neoforged/neoforge/client/extensions/common/IClientFluidTypeExtensions";

const colorLike = (v) =>
  typeof v === "number" && Number.isInteger(v) && (v < 0 || v > 0xffff);

/**
 * providers: { jarList, jarToc, readEntry, platform, platformAssets, stamp? }.
 * stamp — необязательная функция состояния провайдеров: при её изменении
 * кеши экземпляра сбрасываются, поэтому поздний setPlatformAssets виден.
 * caches: { ns, dyes, fluid } — изменяемые контейнеры экземпляра.
 */
export function createFluidResolvers(providers, caches = {}) {
  const { jarList, jarToc, readEntry, platform, platformAssets, stamp } =
    providers;
  const nsCache = caches.ns ?? new Map();
  const dyesRef = caches.dyes ?? { value: null };
  const cache = caches.fluid ?? new Map();
  let lastStamp;

  const refresh = () => {
    if (typeof stamp !== "function") return;
    let next;
    try {
      next = stamp();
    } catch {
      next = "";
    }
    if (next === lastStamp) return;
    lastStamp = next;
    nsCache.clear();
    dyesRef.value = null;
    cache.clear();
  };

  /** Сведения из классов jar с assets/<ns>: [{ name (верхний регистр), color, metal }], особняки-расширения */
  function nsInfo(ns) {
    if (nsCache.has(ns)) return nsCache.get(ns);
    const records = [];
    const exts = [];
    const stills = [];
    for (const jar of jarList()) {
      const toc = jarToc(jar);
      if (!toc.some((e) => e.name.startsWith(`assets/${ns}/`))) continue;
      for (const e of toc) {
        if (!e.name.endsWith(".class")) continue;
        const data = readEntry(jar, e.name)?.data;
        if (!data) continue;
        let cls;
        try {
          cls = parseClass(data);
        } catch {
          continue;
        }
        const metal = /metal/i.test(cls.name);
        let v;
        try {
          v = clinitValues(cls);
        } catch {
          continue;
        }
        for (const c of v.constants) {
          const color = c.args.find(colorLike);
          if (color != null)
            records.push({ name: c.name, color, metal, from: cls.name });
        }
        const walk = (x, depth = 0) => {
          if (!x || typeof x !== "object" || depth > 6) return;
          if (Array.isArray(x)) return x.forEach((y) => walk(y, depth + 1));
          if (x.new && Array.isArray(x.args)) {
            const name = x.args.find((a) => typeof a === "string");
            const color = x.args.find(colorLike);
            if (name && color != null)
              records.push({
                name: name.toUpperCase(),
                color,
                metal: metal || /metal/i.test(x.new),
                from: cls.name,
              });
          }
          for (const k of ["args", "array"]) if (x[k]) walk(x[k], depth + 1);
        };
        for (const val of v.statics.values()) {
          walk(val);
          if (val?.call && typeof val.args?.[0] === "string") {
            const st = val.args.find(
              (a) =>
                a?.call &&
                a.args?.every((x) => typeof x === "string") &&
                /_still$/.test(a.args.at(-1)),
            );
            if (st)
              stills.push({
                name: val.args[0],
                still:
                  st.args.length === 2
                    ? st.args.join(":")
                    : `${ns}:${st.args[0]}`,
                from: cls.name,
              });
          }
        }
        for (const f of cls.fields) {
          const m = f.name.match(/^([A-Z0-9_]+)_COLOR$/);
          if (m && colorLike(f.constant))
            records.push({
              name: m[1],
              color: f.constant,
              metal,
              from: cls.name,
            });
        }
        for (const m of cls.methods) {
          if (!m.code) continue;
          let last = null;
          for (const i of instructions(m.code)) {
            if (i.op === 0x12 || i.op === 0x13) {
              const c = cls.constant(i.index);
              if (colorLike(c)) last = c;
            } else if (i.op === 0xb2 && last != null) {
              const r = cls.ref(i.index);
              if (/^[A-Z][A-Z0-9_]+$/.test(r.name) && /Fluid/.test(r.owner)) {
                records.push({
                  name: r.name,
                  color: last,
                  metal,
                  from: cls.name,
                });
                last = null;
              }
            }
          }
        }
        if (cls.interfaces?.includes(EXT)) {
          const still = stillOf(cls, jar);
          const tint = cls.methods.find(
            (m) =>
              m.name === "getTintColor" &&
              m.desc === "(Lnet/neoforged/neoforge/fluids/FluidStack;)I",
          );
          const ins = tint?.code ? instructions(tint.code) : [];
          const ldc = ins.find((i) => i.op === 0x12 || i.op === 0x13);
          const color = ldc ? cls.constant(ldc.index) : null;
          if (still && colorLike(color))
            exts.push({ still, color, from: cls.name });
        }
      }
    }
    const info = { records, exts, stills };
    nsCache.set(ns, info);
    return info;
  }

  function stillOf(cls, jar) {
    const m = cls.methods.find(
      (x) => x.name === "getStillTexture" && x.desc.startsWith("()"),
    );
    const get = m?.code && instructions(m.code).find((i) => i.op === 0xb2);
    if (!get) return null;
    const r = cls.ref(get.index);
    const data = readEntry(jar, `${r.owner}.class`)?.data;
    if (!data) return null;
    const v = clinitValues(parseClass(data)).statics.get(r.name);
    const args = v?.call ? v.args : null;
    return args?.length === 2 && args.every((a) => typeof a === "string")
      ? `${args[0]}:${args[1]}`
      : null;
  }

  /** DyeColor Minecraft: имя → textureDiffuseColor (первое «цветовое» int) */
  function dyeColors() {
    refresh();
    if (dyesRef.value) return dyesRef.value;
    const dyes = new Map();
    dyesRef.value = dyes;
    let jar = platform()?.classes;
    let cls = "net/minecraft/world/item/DyeColor";
    let names = null;
    if (!jar)
      ({ jar, cls, names } = obfuscated("net.minecraft.world.item.DyeColor"));
    const e = jar && cls && jarToc(jar).find((x) => x.name === `${cls}.class`);
    if (e) {
      const data = readEntry(jar, e.name)?.data;
      if (data)
        for (const c of clinitValues(parseClass(data)).constants) {
          const color = c.args.find(colorLike);
          if (color != null) dyes.set(names?.get(c.name) ?? c.name, color);
        }
    }
    return dyes;
  }

  function obfuscated(name) {
    const { minecraft: jar, mappings } = platformAssets();
    if (!jar || !mappings || !fs.existsSync(mappings)) return {};
    const lines = fs.readFileSync(mappings, "utf8").split("\n");
    const at = lines.findIndex((l) => l.startsWith(`${name} -> `));
    if (at < 0) return {};
    const cls = lines[at]
      .slice(name.length + 4)
      .replace(/:$/, "")
      .replaceAll(".", "/");
    const names = new Map();
    for (const l of lines.slice(at + 1)) {
      if (!l.startsWith(" ")) break;
      const m = l.match(/^\s+[\w.$[\]]+ (\w+) -> (\w+)$/);
      if (m) names.set(m[2], m[1]);
    }
    return { jar, cls, names };
  }

  /** Жидкость «ns:path» → { still, tint (0xAARRGGBB), from } или null */
  function fluidLook(id) {
    refresh();
    if (cache.has(id)) return cache.get(id);
    const [ns, p] = id.includes(":") ? id.split(":", 2) : ["minecraft", id];
    let out = null;
    try {
      out = lookup(ns, p);
    } catch {
      out = null;
    }
    cache.set(id, out);
    return out;
  }

  function lookup(ns, p) {
    const base = p.split("/").at(-1);
    const isMetal = p.includes("metal/");
    const dye = base.match(/^([a-z_]+)_dye$/);
    if (dye && dyeColors().has(dye[1].toUpperCase()))
      return {
        still: WATER_STILL,
        tint: (0xff000000 | dyeColors().get(dye[1].toUpperCase())) >>> 0,
        from: "DyeColor",
      };
    const names = new Set([base]);
    for (const pre of ["aged_", "inferior_", "molten_"])
      if (base.startsWith(pre)) names.add(base.slice(pre.length));
    for (const suf of ["_wine", "_fluid"])
      if (base.endsWith(suf)) names.add(base.slice(0, -suf.length));
    const { records, exts, stills } = nsInfo(ns);
    for (const n of names) {
      const hits = records.filter((r) => r.name === n.toUpperCase());
      const hit = hits.find((r) => r.metal === isMetal) ?? hits[0];
      if (hit)
        return {
          still: isMetal || hit.metal ? MOLTEN_STILL : WATER_STILL,
          tint:
            hit.color >>> 0 > 0xffffff
              ? hit.color >>> 0
              : (0xff000000 | hit.color) >>> 0,
          from: hit.from,
        };
    }
    const st = stills.find((x) => x.name === base);
    if (st) return { still: st.still, tint: 0xffffffff, from: st.from };
    if (exts.length === 1)
      return {
        still: exts[0].still,
        tint: exts[0].color >>> 0,
        from: exts[0].from,
      };
    for (const t of [
      `block/fluid/${base}_still`,
      `block/${base}_still`,
      `block/${base}`,
    ]) {
      const file = `assets/${ns}/textures/${t}.png`;
      if (jarList().some((j) => jarToc(j).some((e) => e.name === file)))
        return {
          still: `${ns}:${t}`,
          tint: 0xffffffff,
          from: `текстура ${ns}:${t}`,
        };
    }
    return null;
  }

  function reset() {
    nsCache.clear();
    dyesRef.value = null;
    cache.clear();
    lastStamp = undefined;
  }

  return { nsInfo, dyeColors, fluidLook, reset };
}
