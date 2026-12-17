/**
 * Приёмка scoped API createRendererRuntime: независимые экземпляры с явными
 * providers, fallback палитр/жидкостей/красителей, поздний platformAssets,
 * PNG-паритет прежних экспортов, TFC-подобный адаптер слоёв и makeRenderer.
 * Только синтетические данные, без игровых ресурсов и сети.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as mapPng from "../src/map-png.mjs";
import * as render from "../src/render.mjs";
import * as resources from "../src/resources.mjs";
import { makeRenderer } from "../src/icons3d.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const tmpRoot = path.join(root, ".tmp");
fs.mkdirSync(tmpRoot, { recursive: true });
const tmp = fs.mkdtempSync(path.join(tmpRoot, "verify-runtime-"));

// ---------------------------------------------------------------- синтетические слои и jar

const colorPng = (r, g, b, a = 255) =>
  mapPng.encodePng(1, 1, new Uint8Array([r, g, b, a]));

function makeLayer(label, files, kind = "test") {
  const map = new Map(
    Object.entries(files).map(([name, data]) => [
      name,
      Buffer.isBuffer(data) ? data : Buffer.from(data),
    ]),
  );
  return {
    label,
    kind,
    has: (p) => map.has(p),
    read: (p) => map.get(p) ?? null,
    list: (prefix = "") => [...map.keys()].filter((p) => p.startsWith(prefix)),
  };
}

function makeJarProvider(jars) {
  const data = new Map(
    Object.entries(jars).map(([id, entries]) => [
      id,
      new Map(
        Object.entries(entries).map(([name, content]) => [
          name,
          Buffer.isBuffer(content) ? content : Buffer.from(content),
        ]),
      ),
    ]),
  );
  return {
    jarList: () => [...data.keys()],
    jarToc: (jar) =>
      [...(data.get(jar)?.keys() ?? [])].map((name) => ({ name })),
    readEntry: (jar, name) => {
      const content = data.get(jar)?.get(name);
      return content ? { entry: { name }, data: content } : null;
    },
  };
}

// ---------------------------------------------------------------- минимальные class-файлы

const u1 = (n) => Buffer.from([n & 255]);
const u2 = (n) => {
  const b = Buffer.alloc(2);
  b.writeUInt16BE(n);
  return b;
};
const u4 = (n) => {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(n >>> 0);
  return b;
};

function buildClass({ name, fields = [], clinit = null }) {
  const pool = [null];
  const push = (tag, payload) => {
    pool.push({ tag, payload });
    return pool.length - 1;
  };
  const utf = (s) => {
    const b = Buffer.from(s, "utf8");
    return push(1, Buffer.concat([u2(b.length), b]));
  };
  const cls = (s) => push(7, u2(utf(s)));
  const str = (s) => push(8, u2(utf(s)));
  const int = (v) => {
    const b = Buffer.alloc(4);
    b.writeInt32BE(v);
    return push(3, b);
  };
  const nat = (n, d) => push(12, Buffer.concat([u2(utf(n)), u2(utf(d))]));
  const mref = (o, n, d) =>
    push(10, Buffer.concat([u2(cls(o)), u2(nat(n, d))]));
  const fref = (o, n, d) => push(9, Buffer.concat([u2(cls(o)), u2(nat(n, d))]));
  const thisIdx = cls(name);
  const superIdx = cls("java/lang/Object");
  const codeAttr = utf("Code");
  const constAttr = utf("ConstantValue");
  const fieldBufs = fields.map((f) => {
    let attrs = u2(0);
    if (f.constant !== undefined)
      attrs = Buffer.concat([u2(1), u2(constAttr), u4(2), u2(int(f.constant))]);
    return Buffer.concat([
      u2(0x0019),
      u2(utf(f.name)),
      u2(utf(f.desc ?? "I")),
      attrs,
    ]);
  });
  const methodBufs = [];
  if (clinit) {
    const code = clinit({ str, int, cls, mref, fref, name });
    const body = Buffer.concat([
      u2(8),
      u2(1),
      u4(code.length),
      code,
      u2(0),
      u2(0),
    ]);
    methodBufs.push(
      Buffer.concat([
        u2(0x0008),
        u2(utf("<clinit>")),
        u2(utf("()V")),
        u2(1),
        u2(codeAttr),
        u4(body.length),
        body,
      ]),
    );
  }
  return Buffer.concat([
    Buffer.from([0xca, 0xfe, 0xba, 0xbe]),
    u2(0),
    u2(52),
    u2(pool.length),
    ...pool.slice(1).map((e) => Buffer.concat([u1(e.tag), e.payload])),
    u2(0x0021),
    u2(thisIdx),
    u2(superIdx),
    u2(0),
    u2(fieldBufs.length),
    ...fieldBufs,
    u2(methodBufs.length),
    ...methodBufs,
    u2(0),
  ]);
}

function dyeClass(name, enumName, fieldName, color) {
  return buildClass({
    name,
    fields: [{ name: fieldName, desc: `L${name};` }],
    clinit: ({ str, int, cls, mref, fref }) =>
      Buffer.concat([
        u1(0xbb),
        u2(cls(name)),
        u1(0x59),
        u1(0x13),
        u2(str(enumName)),
        u1(0x13),
        u2(int(0)),
        u1(0x13),
        u2(str(enumName)),
        u1(0x13),
        u2(int(color)),
        u1(0xb7),
        u2(mref(name, "<init>", "(Ljava/lang/String;ILjava/lang/String;I)V")),
        u1(0xb3),
        u2(fref(name, fieldName, `L${name};`)),
        u1(0xb1),
      ]),
  });
}

function fluidInfoClass(name, color) {
  return buildClass({
    name,
    fields: [{ name: "COPPER_COLOR", desc: "I", constant: color }],
  });
}

const paletteBase = colorPng(10, 20, 30);
const paletteKey = colorPng(10, 20, 30);
const paletteOak = colorPng(200, 10, 10);
const paletteSpruce = colorPng(10, 200, 10);

function paletteFiles(prefix) {
  return {
    [`assets/demo/textures/${prefix}base.png`]: paletteBase,
    [`assets/demo/textures/${prefix}key.png`]: paletteKey,
    [`assets/demo/textures/${prefix}oak.png`]: paletteOak,
    [`assets/demo/textures/${prefix}spruce.png`]: paletteSpruce,
  };
}

function atlasBlock(perm, permName) {
  return Buffer.from(
    JSON.stringify({
      sources: [
        {
          type: "minecraft:paletted_permutations",
          textures: ["demo:item/boat"],
          palette_key: `demo:palette/${permName}key`,
          permutations: { [permName]: `demo:palette/${permName}${perm}` },
        },
      ],
    }),
  );
}

const bucketBase = colorPng(80, 80, 80);
const bucketMask = colorPng(255, 255, 255);
const waterStill = colorPng(255, 255, 255);

function bucketModel(fluid = "demo:fluid/copper") {
  return {
    id: "neoforge:item/fluid_bucket",
    chain: [{ id: "neoforge:item/fluid_bucket", from: "test" }],
    textures: { base: "demo:item/bucket", fluid: "demo:item/bucket_mask" },
    loader: "neoforge:fluid_container",
    loaderJson: { loader: "neoforge:fluid_container", fluid },
    missing: [],
    errors: [],
    display: {},
    generated: false,
    entity: false,
  };
}

function bucketLayers(label) {
  return [
    makeLayer(label, {
      "assets/demo/textures/item/bucket.png": bucketBase,
      "assets/demo/textures/item/bucket_mask.png": bucketMask,
      "assets/demo/textures/item/boat.png": paletteBase,
      "assets/demo/textures/block/placeholder.png": colorPng(1, 2, 3),
      "assets/minecraft/textures/block/water_still.png": waterStill,
      ...paletteFiles("palette/oak"),
      ...paletteFiles("palette/spruce"),
    }),
  ];
}

try {
  // 1. Два независимых runtime с разными injected providers.
  {
    const layersA = bucketLayers("A");
    const layersB = bucketLayers("B");
    const fluidLookA = (id) => ({
      still: "demo:block/a",
      tint: 0xff111111,
      from: id,
    });
    const fluidLookB = (id) => ({
      still: "demo:block/b",
      tint: 0xff222222,
      from: id,
    });
    const runtimeA = render.createRendererRuntime({
      resources: {
        createLayers: () => layersA,
        resourceLayers: () => layersA,
        addonDirs: () => [{ name: "a" }],
        minecraftResources: () => "mc-a.jar",
        modJarsLayer: () => makeLayer("jar-a", {}),
        platformLayers: () => [makeLayer("plat-a", {})],
        atlasSprites: () => new Set(["a:one"]),
      },
      jars: makeJarProvider({ "a.jar": {} }),
      platform: {
        platform: () => ({
          classes: "classes-a.jar",
          sources: null,
          version: "a",
        }),
        platformAssets: () => ({
          minecraft: "client-a.jar",
          mappings: "maps-a.txt",
        }),
      },
      manifest: {
        mods: () => new Map([["demo_a", { id: "demo_a", jar: "a.jar" }]]),
      },
      fluid: {
        fluidLook: fluidLookA,
        dyeColors: () => new Map([["RED", 0xaa0000]]),
      },
      atlas: {
        palettedTextures: () =>
          new Map([
            [
              "demo:item/boat_oak",
              {
                base: "demo:item/boat",
                key: "demo:palette/oakkey",
                perm: "demo:palette/oakoak",
              },
            ],
          ]),
        atlasSprites: () => new Set(["a:one"]),
      },
    });
    const runtimeB = render.createRendererRuntime({
      resources: {
        createLayers: () => layersB,
        resourceLayers: () => layersB,
        addonDirs: () => [{ name: "b" }],
        minecraftResources: () => "mc-b.jar",
        modJarsLayer: () => makeLayer("jar-b", {}),
        platformLayers: () => [makeLayer("plat-b", {})],
        atlasSprites: () => new Set(["b:two"]),
      },
      jars: makeJarProvider({ "b.jar": {} }),
      platform: {
        platform: () => ({
          classes: "classes-b.jar",
          sources: null,
          version: "b",
        }),
        platformAssets: () => ({
          minecraft: "client-b.jar",
          mappings: "maps-b.txt",
        }),
      },
      manifest: {
        mods: () => new Map([["demo_b", { id: "demo_b", jar: "b.jar" }]]),
      },
      fluid: {
        fluidLook: fluidLookB,
        dyeColors: () => new Map([["BLUE", 0x0000aa]]),
      },
      atlas: {
        palettedTextures: () =>
          new Map([
            [
              "demo:item/boat_spruce",
              {
                base: "demo:item/boat",
                key: "demo:palette/sprucekey",
                perm: "demo:palette/sprucespruce",
              },
            ],
          ]),
        atlasSprites: () => new Set(["b:two"]),
      },
    });
    assert.deepEqual(runtimeA.fluidLook("x:fluid"), {
      still: "demo:block/a",
      tint: 0xff111111,
      from: "x:fluid",
    });
    assert.deepEqual(runtimeB.fluidLook("x:fluid"), {
      still: "demo:block/b",
      tint: 0xff222222,
      from: "x:fluid",
    });
    assert.equal(runtimeA.dyeColors().get("RED"), 0xaa0000);
    assert.equal(runtimeB.dyeColors().get("BLUE"), 0x0000aa);
    assert.deepEqual([...runtimeA.mods().keys()], ["demo_a"]);
    assert.deepEqual([...runtimeB.mods().keys()], ["demo_b"]);
    assert.equal(runtimeA.platform().classes, "classes-a.jar");
    assert.equal(runtimeB.platformAssets().minecraft, "client-b.jar");
    assert.equal(runtimeA.modJarsLayer().label, "jar-a");
    assert.equal(runtimeB.modJarsLayer().label, "jar-b");
    assert.equal(runtimeA.platformLayers()[0].label, "plat-a");
    assert.equal(runtimeB.platformLayers()[0].label, "plat-b");
    assert.deepEqual([...runtimeA.atlasSprites(layersA)], ["a:one"]);
    assert.deepEqual([...runtimeB.atlasSprites(layersB)], ["b:two"]);
    assert.equal(runtimeA.resourceLayers()[0], layersA[0]);
    assert.equal(runtimeB.resourceLayers()[0], layersB[0]);
    assert.equal(runtimeA.createLayers()[0], layersA[0]);
    assert.equal(runtimeB.createLayers()[0], layersB[0]);
    // атлас каждого экземпляра используется в loadTexture и не влияет на соседа
    assert.ok(runtimeA.palettedTextures().has("demo:item/boat_oak"));
    assert.equal(
      runtimeA.palettedTextures().has("demo:item/boat_spruce"),
      false,
    );
    assert.ok(runtimeB.palettedTextures().has("demo:item/boat_spruce"));
    assert.equal(runtimeB.palettedTextures().has("demo:item/boat_oak"), false);
    const texA = runtimeA.loadTexture(layersA, "demo:item/boat_oak");
    const texB = runtimeB.loadTexture(layersB, "demo:item/boat_spruce");
    assert.equal(texA.rgb[0], 0xc80a0a);
    assert.equal(texB.rgb[0], 0x0ac80a);
    assert.equal(runtimeA.loadTexture(layersA, "demo:item/boat_spruce"), null);
    assert.equal(runtimeB.loadTexture(layersB, "demo:item/boat_oak"), null);
  }

  // 2. Fallback палитр/жидкостей/красителей через jar/platform providers и
  //    видимость позднего изменения platformAssets.
  {
    const mapA = path.join(tmp, "map-a.txt");
    const mapB = path.join(tmp, "map-b.txt");
    fs.writeFileSync(
      mapA,
      "net.minecraft.world.item.DyeColor -> a/b\n    java.lang.String RED -> a\n",
    );
    fs.writeFileSync(
      mapB,
      "net.minecraft.world.item.DyeColor -> c/d\n    java.lang.String RED -> c\n",
    );
    const jarsB = makeJarProvider({
      "b.jar": {
        "assets/minecraft/atlases/blocks.json": atlasBlock("spruce", "spruce"),
        "assets/demo/textures/block/placeholder.png": colorPng(1, 2, 3),
        "demo/FluidInfo.class": fluidInfoClass("demo/FluidInfo", 0x040506),
        ...paletteFiles("palette/spruce"),
      },
      "client-b.jar": {
        "c/d.class": dyeClass("c/d", "c", "c", 0xef323d),
      },
    });
    let assets = { minecraft: "client-a.jar", mappings: mapA };
    const providerA = makeJarProvider({
      "a.jar": {
        "assets/minecraft/atlases/blocks.json": atlasBlock("oak", "oak"),
        "assets/demo/textures/block/placeholder.png": colorPng(1, 2, 3),
        "demo/FluidInfo.class": fluidInfoClass("demo/FluidInfo", 0x010203),
        ...paletteFiles("palette/oak"),
      },
      "client-a.jar": {
        "a/b.class": dyeClass("a/b", "a", "a", 0x3c44aa),
      },
      "client-b.jar": {
        "c/d.class": dyeClass("c/d", "c", "c", 0xef323d),
      },
    });
    const layersA = bucketLayers("fallback-A");
    const runtimeA = render.createRendererRuntime({
      jars: providerA,
      platform: { platform: () => null, platformAssets: () => assets },
      resources: { createLayers: () => layersA },
    });
    const runtimeB = render.createRendererRuntime({
      jars: jarsB,
      platform: { platform: () => null, platformAssets: () => assets },
      resources: { createLayers: () => bucketLayers("fallback-B") },
    });
    assert.ok(runtimeA.palettedTextures().has("demo:item/boat_oak"));
    assert.equal(
      runtimeA.palettedTextures().has("demo:item/boat_spruce"),
      false,
    );
    assert.ok(runtimeB.palettedTextures().has("demo:item/boat_spruce"));
    assert.equal(runtimeB.palettedTextures().has("demo:item/boat_oak"), false);
    const fallbackTexA = runtimeA.loadTexture(layersA, "demo:item/boat_oak");
    assert.deepEqual([fallbackTexA.w, fallbackTexA.h], [1, 1]);
    assert.equal(fallbackTexA.rgb[0], 0xc80a0a);
    const layerA = bucketLayers("fallback-A");
    const fluidA = runtimeA.flatLoaderSpecs(
      layerA,
      bucketModel("demo:fluid/copper"),
      "neoforge:fluid_bucket",
    );
    assert.equal(fluidA.fluid, "demo:fluid/copper");
    assert.equal(fluidA.specs[0].id, "demo:item/bucket");
    assert.equal(fluidA.specs[1].tint, 0xff010203);
    assert.equal(fluidA.specs[1].id, "minecraft:block/water_still");
    const fluidB = runtimeB.flatLoaderSpecs(
      bucketLayers("fallback-B"),
      bucketModel("demo:fluid/copper"),
      "neoforge:fluid_bucket",
    );
    assert.equal(fluidB.specs[1].tint, 0xff040506);
    const pngA = runtimeA.renderFlat(
      bucketLayers("fallback-A"),
      fluidA.specs,
      16,
    ).png;
    const pngB = runtimeB.renderFlat(
      bucketLayers("fallback-B"),
      fluidB.specs,
      16,
    ).png;
    assert.notDeepEqual(pngA, pngB);
    // fallback красителей из обфусцированного client.jar + mappings
    assert.equal(runtimeA.dyeColors().get("RED"), 0x3c44aa);
    assert.equal(
      runtimeA.fluidLook("minecraft:red_dye").tint,
      (0xff000000 | 0x3c44aa) >>> 0,
    );
    // тот же экземпляр видит новый platformAssets (поздний setPlatformAssets)
    assets = { minecraft: "client-b.jar", mappings: mapB };
    assert.equal(runtimeA.dyeColors().get("RED"), 0xef323d);
    assert.equal(
      runtimeA.fluidLook("minecraft:red_dye").tint,
      (0xff000000 | 0xef323d) >>> 0,
    );
    // новые экземпляры не делят кеши предыдущих
    const fresh = render.createRendererRuntime({
      jars: makeJarProvider({
        "client-b.jar": {
          "c/d.class": dyeClass("c/d", "c", "c", 0xef323d),
        },
      }),
      platform: {
        platform: () => null,
        platformAssets: () => ({ minecraft: "client-b.jar", mappings: mapB }),
      },
    });
    assert.equal(fresh.dyeColors().get("RED"), 0xef323d);
    assert.equal(runtimeB.dyeColors().get("RED"), 0xef323d);
  }

  // 3. TFC-подобный scoped адаптер: слои с skip jar и worktree addon override,
  //    mutable platformAssets, manifest и рендер жидкости.
  {
    const toolAddon = makeLayer("аддон tools/demo", {
      "assets/minecraft/models/item/generated.json": JSON.stringify({
        parent: "builtin/generated",
      }),
      "assets/demo/models/item/tool.json": JSON.stringify({
        parent: "minecraft:item/generated",
        textures: { layer0: "demo:item/tool_tools" },
      }),
      "assets/demo/textures/item/tool_tools.png": colorPng(120, 120, 120),
    });
    const worktreeAddon = {
      name: "demo",
      dir: "worktree/demo",
      res: "worktree/demo/src/main/resources",
    };
    const worktreeLayer = makeLayer("аддон worktree/demo", {
      "assets/minecraft/models/item/generated.json": JSON.stringify({
        parent: "builtin/generated",
      }),
      "assets/demo/models/item/tool.json": JSON.stringify({
        parent: "minecraft:item/generated",
        textures: { layer0: "demo:item/tool_worktree" },
      }),
      "assets/demo/textures/item/tool_worktree.png": colorPng(30, 160, 30),
    });
    const jarLayer = makeLayer("jar demo.jar", {
      "assets/demo/models/item/fromjar.json": JSON.stringify({
        parent: "minecraft:item/generated",
        textures: { layer0: "demo:item/tool_tools" },
      }),
    });
    const state = {
      assets: {
        minecraft: "client-a.jar",
        mappings: path.join(tmp, "map-a.txt"),
      },
      platform: null,
    };
    const jarProvider = makeJarProvider({
      "demo.jar": {
        "assets/minecraft/atlases/blocks.json": atlasBlock("oak", "oak"),
        "assets/demo/textures/block/placeholder.png": colorPng(1, 2, 3),
        "demo/FluidInfo.class": fluidInfoClass("demo/FluidInfo", 0x010203),
        ...paletteFiles("palette/oak"),
      },
      "client-a.jar": {
        "a/b.class": dyeClass("a/b", "a", "a", 0x3c44aa),
      },
      "client-b.jar": {
        "c/d.class": dyeClass("c/d", "c", "c", 0xef323d),
      },
      "platform.jar": {
        "net/minecraft/world/item/DyeColor.class": dyeClass(
          "net/minecraft/world/item/DyeColor",
          "RED",
          "RED",
          0xef323d,
        ),
      },
    });
    const calls = { modJarsLayer: 0, platformLayers: 0 };
    const tfcResourceLayers = (
      only = null,
      withDeps = true,
      skipJars = null,
      addon = null,
    ) => {
      const out = [];
      if (!only) {
        if (addon) out.push(worktreeLayer);
        if (!addon || addon.name !== "demo") out.push(toolAddon);
      } else if (only.addon) {
        out.push(only.addon === worktreeAddon.dir ? worktreeLayer : toolAddon);
      } else if (only.jar) {
        out.push(jarLayer);
      }
      if (!only || withDeps) {
        out.push({
          label: "jar модов",
          kind: "jars",
          has: (p) => !skipJars?.has("demo.jar") && jarLayer.has(p),
          read: (p) => (skipJars?.has("demo.jar") ? null : jarLayer.read(p)),
          which: () => (skipJars?.has("demo.jar") ? null : "demo.jar"),
          list: () => [],
        });
      }
      if (!only || withDeps) {
        const p = state.platform?.classes;
        if (p)
          out.push(makeLayer("NeoForge", { "assets/neoforge/marker": "nf" }));
      }
      return out;
    };
    const runtime = render.createRendererRuntime({
      resources: {
        resourceLayers: tfcResourceLayers,
        createLayers: (opts = {}) =>
          tfcResourceLayers(
            opts.addon ? { addon: opts.addon } : null,
            true,
            opts.skip ?? null,
            opts.addon
              ? (opts.addonInfo ?? {
                  name: "demo",
                  dir: opts.addon,
                  res: opts.addon,
                })
              : null,
          ),
        addonDirs: () => [{ name: "demo", dir: "tools/demo", res: "demo" }],
        minecraftResources: () => state.assets.minecraft,
        modJarsLayer: () => {
          calls.modJarsLayer++;
          return jarLayer;
        },
        platformLayers: () => {
          calls.platformLayers++;
          return [makeLayer("NeoForge", {})];
        },
        atlasSprites: () => new Set(),
      },
      jars: jarProvider,
      platform: {
        platform: () => state.platform,
        platformAssets: () => state.assets,
      },
      manifest: () => new Map([["demo", { id: "demo", jar: "demo.jar" }]]),
    });
    assert.deepEqual([...runtime.mods().keys()], ["demo"]);
    const withOverride = runtime.resourceLayers(
      null,
      true,
      null,
      worktreeAddon,
    );
    assert.equal(withOverride[0], worktreeLayer);
    assert.equal(
      resources.findResource(withOverride, "assets/demo/models/item/tool.json")
        .from,
      "аддон worktree/demo",
    );
    const skipped = runtime.resourceLayers(null, true, new Set(["demo.jar"]));
    assert.equal(
      resources.findResource(skipped, "assets/demo/models/item/fromjar.json"),
      null,
    );
    const normal = runtime.resourceLayers(null, true, null);
    assert.ok(
      resources.findResource(normal, "assets/demo/models/item/fromjar.json"),
    );
    assert.ok(runtime.resourceLayers()[0]);
    assert.equal(runtime.modJarsLayer().label, "jar demo.jar");
    assert.equal(runtime.platformLayers()[0].label, "NeoForge");
    assert.ok(calls.modJarsLayer >= 1);
    assert.ok(calls.platformLayers >= 1);
    // рендер через TFC-подобный адаптер
    const layers = runtime.resourceLayers(
      { addon: worktreeAddon.dir },
      true,
      null,
      worktreeAddon,
    );
    const item = runtime.renderId(layers, "demo:tool", {
      kind: "item",
      size: 24,
      aa: 1,
    });
    assert.ok(item.png);
    assert.equal(item.png.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
    assert.ok(
      item.lines.some((l) => l.includes("tool_worktree")),
      JSON.stringify(item.lines),
    );
    const bucket = runtime.flatLoaderSpecs(
      layers,
      bucketModel("demo:fluid/copper"),
      "neoforge:fluid_bucket",
    );
    assert.equal(bucket.specs[1].tint, 0xff010203);
    // fallback красителей виден и после смены platformAssets
    assert.equal(runtime.dyeColors().get("RED"), 0x3c44aa);
    state.assets = {
      minecraft: "client-b.jar",
      mappings: path.join(tmp, "map-b.txt"),
    };
    assert.equal(runtime.dyeColors().get("RED"), 0xef323d);
  }

  // 4. PNG-паритет прежних именованных экспортов и экземпляра с теми же
  //    providers, attachmentParts через публичный экспорт.
  {
    const cubeTex = colorPng(180, 80, 30);
    const cubeLayers = [
      makeLayer("parity", {
        "assets/demo/models/item/cube.json": JSON.stringify({
          display: { gui: { rotation: [30, 225, 0] } },
          textures: { all: "demo:block/cube" },
          elements: [
            {
              from: [0, 0, 0],
              to: [16, 16, 16],
              faces: Object.fromEntries(
                ["north", "south", "east", "west", "up", "down"].map((f) => [
                  f,
                  { texture: "#all", uv: [0, 0, 16, 16] },
                ]),
              ),
            },
          ],
        }),
        "assets/demo/textures/block/cube.png": cubeTex,
        "assets/ee_extras/textures/block/duplex_cap_front.png": colorPng(
          20,
          40,
          220,
        ),
        "assets/ee_extras/textures/block/duplex_cap_side.png": colorPng(
          40,
          60,
          180,
        ),
        "assets/demo/blockstates/cube.json": JSON.stringify({
          variants: { "": { model: "demo:item/cube" } },
        }),
      }),
    ];
    const fresh = render.createRendererRuntime();
    const before = render.renderId(cubeLayers, "demo:cube", {
      kind: "item",
      size: 32,
      aa: 1,
    });
    const after = fresh.renderId(cubeLayers, "demo:cube", {
      kind: "item",
      size: 32,
      aa: 1,
    });
    assert.ok(before.png);
    assert.deepEqual(after.png, before.png);
    assert.deepEqual(after.lines, before.lines);
    const defaultModel = resources.loadModel(cubeLayers, "demo:item/cube");
    const pngDefault = render.renderModel(
      cubeLayers,
      [{ model: defaultModel, x: 0, y: 0 }],
      { size: 32, aa: 1 },
    ).png;
    const pngRuntime = fresh.renderModel(
      cubeLayers,
      [{ model: defaultModel, x: 0, y: 0 }],
      { size: 32, aa: 1 },
    ).png;
    assert.deepEqual(pngRuntime, pngDefault);
    // attachmentParts — публичная функция (используется MCP напрямую)
    assert.equal(typeof render.attachmentParts, "function");
    const extra = render.attachmentParts(cubeLayers, {
      caps: [
        {
          contacts: [0, 1],
          nodes: [
            [0, 0, 0],
            [4, 0, 0],
          ],
          outward: [0, 0, -1],
        },
      ],
      panelInsets: [],
      state: {},
    });
    assert.equal(extra.length, 1);
    assert.ok(extra[0].model.quads.length > 0);
    const block = render.renderId(cubeLayers, "demo:cube", {
      kind: "block",
      size: 32,
      aa: 1,
      decorateParts: (parts) => [...parts, ...extra],
    });
    assert.ok(block.png);
  }

  // 5. makeRenderer с scoped runtime использует его слои, атлас и жидкости,
  //    а не модульные default-провайдеры.
  {
    const outRoot = path.join(tmp, "icons");
    const cacheRoot = path.join(tmp, "cache");
    const makeScoped = (color, height = 16) => {
      const layer = makeLayer(`scoped-${color[0]}`, {
        "assets/demo/models/item/scoped.json": JSON.stringify({
          display: { gui: { rotation: [30, 225, 0] } },
          textures: { all: "demo:block/scoped" },
          elements: [
            {
              from: [0, 0, 0],
              to: [16, height, 16],
              faces: Object.fromEntries(
                ["north", "south", "east", "west", "up", "down"].map((f) => [
                  f,
                  { texture: "#all", uv: [0, 0, 16, 16] },
                ]),
              ),
            },
          ],
        }),
        "assets/demo/textures/block/scoped.png": colorPng(...color),
      });
      return render.createRendererRuntime({
        resources: {
          createLayers: () => [layer],
          modJarsLayer: () => layer,
          platformLayers: () => [],
        },
        jars: makeJarProvider({}),
      });
    };
    const rtA = makeScoped([200, 20, 20]);
    const rtB = makeScoped([20, 200, 20]);
    const rendererA = makeRenderer({
      findAsset: () => null,
      outIcons: outRoot,
      cacheDir: cacheRoot,
      size: 24,
      runtime: rtA,
    });
    const rendererB = makeRenderer({
      findAsset: () => null,
      outIcons: outRoot,
      cacheDir: cacheRoot,
      size: 24,
      runtime: rtB,
    });
    assert.equal(rendererA.layers[1].label, "scoped-200");
    assert.equal(rendererB.layers[1].label, "scoped-20");
    const relA = rendererA.render("demo", "scoped");
    const pngA = fs.readFileSync(path.join(outRoot, `${relA}.png`));
    const relB = rendererB.render("demo", "scoped");
    const pngB = fs.readFileSync(path.join(outRoot, `${relB}.png`));
    assert.equal(relA, "demo/render/scoped");
    assert.equal(relB, "demo/render/scoped");
    const imgA = mapPng.decodePng(pngA);
    const imgB = mapPng.decodePng(pngB);
    assert.notDeepEqual(
      pngA,
      pngB,
      JSON.stringify({
        imgA: [imgA.width, imgA.height, imgA.rgb.slice(0, 4)],
        imgB: [imgB.width, imgB.height, imgB.rgb.slice(0, 4)],
      }),
    );
    const rendererC = makeRenderer({
      findAsset: () => null,
      outIcons: outRoot,
      cacheDir: cacheRoot,
      size: 24,
      runtime: makeScoped([200, 20, 20], 4),
    });
    const relC = rendererC.render("demo", "scoped");
    assert.notDeepEqual(
      pngA,
      fs.readFileSync(path.join(outRoot, `${relC}.png`)),
      "геометрия fallback должна входить в ключ общего дискового кеша",
    );
    assert.ok(imgA.a.some((v) => v > 0));
    assert.equal(pngA.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
  }

  // Составная ветка flat loader обязана использовать палитру scoped runtime.
  {
    const layer = makeLayer("flat palette", {
      "assets/demo/models/item/flat.json": JSON.stringify({
        loader: "neoforge:fluid_container",
        textures: { base: "demo:item/virtual" },
      }),
      "assets/demo/textures/item/base.png": paletteBase,
      "assets/demo/textures/item/key.png": paletteKey,
      "assets/demo/textures/item/perm.png": paletteOak,
    });
    const runtime = render.createRendererRuntime({
      jars: {
        jarList: () => {
          throw new Error("default jar access запрещён");
        },
      },
      fluid: { fluidLook: () => null, dyeColors: () => new Map() },
      atlas: {
        palettedTextures: () =>
          new Map([
            [
              "demo:item/virtual",
              {
                base: "demo:item/base",
                key: "demo:item/key",
                perm: "demo:item/perm",
              },
            ],
          ]),
      },
    });
    const result = runtime.renderId([layer], "demo:flat", {
      kind: "item",
      size: 8,
    });
    assert.ok(result.png);
    assert.ok(mapPng.decodePng(result.png).rgb.some((v) => v === 0xc80a0a));
  }

  // Одинаковое число записей не означает неизменное содержимое снимка.
  {
    let revision = 1;
    let variant = "oak";
    const runtime = render.createRendererRuntime({
      jars: {
        jarList: () => ["snapshot.jar"],
        jarToc: () => [{ name: "assets/minecraft/atlases/blocks.json" }],
        readEntry: () => ({ data: atlasBlock(variant, variant) }),
      },
      fluid: { fluidLook: () => null, dyeColors: () => new Map() },
      stamp: () => revision,
    });
    assert.ok(runtime.palettedTextures().has("demo:item/boat_oak"));
    variant = "spruce";
    revision++;
    assert.ok(runtime.palettedTextures().has("demo:item/boat_spruce"));
    assert.equal(runtime.palettedTextures().has("demo:item/boat_oak"), false);
    variant = "oak";
    runtime.invalidate();
    assert.ok(runtime.palettedTextures().has("demo:item/boat_oak"));
  }

  console.log(
    "verify:runtime OK — independent runtimes, palette/fluid/dye fallback, platformAssets change, TFC-style adapter, default PNG parity, attachmentParts, scoped makeRenderer",
  );
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
