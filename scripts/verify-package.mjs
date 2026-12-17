/**
 * Приёмка публичной границы пакета: экспорты, состав tarball и чистая установка
 * из tarball с импортом всех публичных точек входа. Без игровых ресурсов и сети,
 * кроме публичного реестра npm для зависимостей устанавливаемого tarball.
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const pkg = JSON.parse(
  fs.readFileSync(path.join(root, "package.json"), "utf8"),
);
const npm = process.platform === "win32" ? "npm.cmd" : "npm";
const node = process.platform === "win32" ? "node.exe" : "node";

const REQUIRED_EXPORTS = {
  ".": [
    "DRAWN_LOADERS",
    "codeBlock",
    "codeModel",
    "flatLoaderSpecs",
    "guiModel",
    "ieObjDrawable",
    "loadTexture",
    "modelContext",
    "objTriangles",
    "palettedTextures",
    "renderCli",
    "renderFlat",
    "renderGenerated",
    "renderId",
    "renderModel",
    "textureImage",
  ],
  "./render": [
    "DRAWN_LOADERS",
    "codeBlock",
    "codeModel",
    "flatLoaderSpecs",
    "guiModel",
    "ieObjDrawable",
    "loadTexture",
    "modelContext",
    "objTriangles",
    "palettedTextures",
    "renderCli",
    "renderFlat",
    "renderGenerated",
    "renderId",
    "renderModel",
    "textureImage",
  ],
  "./icons3d": ["makeRenderer"],
  "./models": [
    "codeBlockModel",
    "codeItemModel",
    "expandLoader",
    "flatLoader",
    "objCallback",
    "registryLoaders",
  ],
  "./resources": [
    "addonDirs",
    "atlasSprites",
    "blockstatePath",
    "createLayers",
    "findResource",
    "loadModel",
    "minecraftResources",
    "modJarsLayer",
    "modelPath",
    "parseState",
    "pickVariant",
    "platformLayers",
    "readJsonRes",
    "resLoc",
    "resolveFaceTexture",
    "resolveTexture",
    "resourceLayers",
    "statePropsOf",
    "stateText",
    "texturePath",
    "whenMatches",
  ],
  "./jars": [
    "CANDIDATES",
    "allJars",
    "isCandidate",
    "jarFile",
    "jarList",
    "jarToc",
    "javap",
    "nestedJars",
    "pathMatcher",
    "platform",
    "platformAssets",
    "readEntry",
    "resolveJar",
    "setPlatformAssets",
    "zipEntries",
    "zipRead",
  ],
  "./fluids": ["dyeColors", "fluidLook"],
  "./map-png": ["decodePng", "encodePng"],
  "./entityModels": [
    "DEG",
    "Pose",
    "R",
    "S",
    "T",
    "apply",
    "applyDir",
    "box",
    "ident",
    "mul",
    "part",
    "renderPart",
  ],
  "./geoModels": ["geoModel", "geoPath", "geoTextureId", "isGeoId"],
};

function run(cmd, args, options = {}) {
  const result = spawnSync(cmd, args, {
    encoding: "utf8",
    maxBuffer: 32 << 20,
    ...options,
  });
  if (result.status !== 0) {
    throw new Error(
      `${cmd} ${args.join(" ")} завершился с кодом ${result.status}\n${result.stdout ?? ""}${result.stderr ?? ""}`,
    );
  }
  return result.stdout;
}

function listFiles(dir, prefix = "") {
  const out = [];
  for (const entry of fs.readdirSync(path.join(dir, prefix), {
    withFileTypes: true,
  })) {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) out.push(...listFiles(dir, rel));
    else out.push(rel);
  }
  return out;
}

function emptyNpmEnv(tmp) {
  const userconfig = path.join(tmp, "empty.npmrc");
  const globalconfig = path.join(tmp, "empty-global.npmrc");
  fs.writeFileSync(userconfig, "");
  fs.writeFileSync(globalconfig, "");
  return {
    ...process.env,
    NPM_CONFIG_USERCONFIG: userconfig,
    NPM_CONFIG_GLOBALCONFIG: globalconfig,
    NPM_CONFIG_CACHE: path.join(tmp, "npm-cache"),
    npm_config_registry: "https://registry.npmjs.org",
  };
}

// 1. Публичные экспорты из исходного дерева.
assert.equal(typeof pkg.exports, "object");
assert.deepEqual(
  Object.keys(pkg.exports).sort(),
  Object.keys(REQUIRED_EXPORTS).sort(),
  "exports в package.json и проверка должны совпадать",
);
for (const [entry, target] of Object.entries(pkg.exports)) {
  const file = path.join(root, target);
  assert.ok(fs.existsSync(file), `нет файла экспорта ${entry}: ${target}`);
  const mod = await import(pathToFileURL(file).href);
  for (const name of REQUIRED_EXPORTS[entry]) {
    assert.notEqual(
      mod[name],
      undefined,
      `экспорт ${entry} → ${name} отсутствует`,
    );
  }
}

const tmpRoot = path.join(root, ".tmp");
fs.mkdirSync(tmpRoot, { recursive: true });
const tmp = fs.mkdtempSync(path.join(tmpRoot, "verify-"));
try {
  const env = emptyNpmEnv(tmp);

  // 2. Состав tarball: только заявленные файлы пакета.
  const packOut = run(
    npm,
    ["pack", "--json", "--ignore-scripts", "--pack-destination", tmp],
    { cwd: root, env },
  );
  const packed = JSON.parse(packOut);
  assert.equal(packed.length, 1);
  const tarball = path.join(tmp, packed[0].filename);
  assert.ok(fs.existsSync(tarball), `нет tarball ${tarball}`);
  const expectedFiles = [
    "LICENSE",
    "NOTICE",
    "README.md",
    "SOURCE.md",
    "package.json",
    ...listFiles(path.join(root, "src")).map((p) => `src/${p}`),
  ].sort();
  const actualFiles = packed[0].files.map((f) => f.path).sort();
  assert.deepEqual(actualFiles, expectedFiles, "состав tarball не совпал");

  // 3. Чистая установка tarball и импорт всех публичных точек входа.
  const installDir = path.join(tmp, "consumer");
  fs.mkdirSync(installDir);
  fs.writeFileSync(
    path.join(installDir, "package.json"),
    JSON.stringify({
      name: "mc-item-icons-verify",
      private: true,
      type: "module",
    }),
  );
  run(
    npm,
    ["install", "--ignore-scripts", "--no-audit", "--no-fund", tarball],
    { cwd: installDir, env },
  );
  const installedPkg = JSON.parse(
    fs.readFileSync(
      path.join(
        installDir,
        "node_modules",
        "@jason1258t",
        "mc-item-icons",
        "package.json",
      ),
      "utf8",
    ),
  );
  assert.equal(installedPkg.name, pkg.name);
  assert.equal(installedPkg.version, pkg.version);
  const resourceDep = JSON.parse(
    fs.readFileSync(
      path.join(
        installDir,
        "node_modules",
        "@jason1258t",
        "mc-resources",
        "package.json",
      ),
      "utf8",
    ),
  );
  assert.equal(resourceDep.version, "0.1.0");

  const importLines = ['import assert from "node:assert/strict";'];
  for (const entry of Object.keys(pkg.exports)) {
    const spec =
      entry === "." ? pkg.name : `${pkg.name}/${entry.replace(/^\.\//, "")}`;
    const varName = `m${entry.replace(/[^a-z0-9]+/gi, "_")}`;
    importLines.push(`import * as ${varName} from ${JSON.stringify(spec)};`);
  }
  importLines.push("const mods = {");
  for (const entry of Object.keys(pkg.exports)) {
    const varName = `m${entry.replace(/[^a-z0-9]+/gi, "_")}`;
    importLines.push(`  ${JSON.stringify(entry)}: ${varName},`);
  }
  importLines.push("};");
  importLines.push(
    `const required = ${JSON.stringify(REQUIRED_EXPORTS)};`,
    "for (const [entry, names] of Object.entries(required)) {",
    '  for (const name of names) assert.notEqual(mods[entry][name], undefined, entry + " -> " + name);',
    "}",
    'assert.deepEqual(mods["./resources"].parseState("facing=north"), { facing: "north" });',
    "const png = mods['./map-png'].encodePng(1, 1, new Uint8Array([255, 0, 0, 255]));",
    'assert.equal(png.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");',
    "assert.deepEqual(Array.from(mods['./map-png'].decodePng(png).rgb), [0xff0000]);",
    "const cubeTexture = mods['./map-png'].encodePng(1,1,new Uint8Array([180,80,30,255]));",
    "const cubeLayers = [{label:'fixture',kind:'dir',read:p=>p==='assets/test/textures/block/cube.png'?cubeTexture:null,list:()=>[]}];",
    "const cube = {id:'test:block/cube',chain:[],textures:{all:'test:block/cube'},display:{},elements:[{from:[0,0,0],to:[16,16,16],faces:Object.fromEntries(['north','south','east','west','up','down'].map(f=>[f,{texture:'#all'}]))}],missing:[],errors:[],loader:null,children:null};",
    "const rendered = mods['./render'].renderModel(cubeLayers,[{model:cube}],{size:32,aa:1}).png;",
    "assert.deepEqual(rendered,mods['./render'].renderModel(cubeLayers,[{model:cube}],{size:32,aa:1}).png);",
    "const cubeImage=mods['./map-png'].decodePng(rendered);assert.equal(cubeImage.width,32);assert.equal(cubeImage.height,32);assert.ok(cubeImage.a.some(v=>v===0));assert.ok(cubeImage.a.some(v=>v>0));",
    "console.log('installed import OK');",
  );
  fs.writeFileSync(path.join(installDir, "verify.mjs"), importLines.join("\n"));
  run(node, ["verify.mjs"], { cwd: installDir });

  console.log(
    `verify:package OK — exports ${Object.keys(pkg.exports).length}, files ${actualFiles.length}, install ${installedPkg.name}@${installedPkg.version}`,
  );
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
