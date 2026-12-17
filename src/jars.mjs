/**
 * Чтение jar-архивов без зависимостей: оглавление из центрального каталога zip,
 * чтение записи, вложенные jar (jar-in-jar).
 *
 * Конфигурация через переменные окружения:
 *   MC_RESOURCES_MODS_DIR — папка с jar модами (по умолчанию ./mods)
 *   MC_RESOURCES_WORK_DIR — рабочая папка (по умолчанию корень пакета)
 *
 * jarList() возвращает только .jar из mods-папки. jarToc/readEntry/resolveJar
 * понимают обычные jar, вложенные (id «<jar>!META-INF/jarjar/<lib>.jar»)
 * и Minecraft/NeoForge (через TFC_PLATFORM_JAR / TFC_PLATFORM_SOURCES).
 */
import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

const MODS = process.env.MC_RESOURCES_MODS_DIR ?? path.resolve("mods");
const WORK = process.env.MC_RESOURCES_WORK_DIR ?? path.resolve(".");

const PLATFORM = "minecraft";
const PLATFORM_SOURCES = "minecraft-sources";

/** Источник байтов zip: файл на диске или буфер (вложенный jar) */
function source(src) {
  if (Buffer.isBuffer(src))
    return {
      size: src.length,
      read: (buf, pos) => src.copy(buf, 0, pos, pos + buf.length),
      close() {},
    };
  const fd = fs.openSync(src, "r");
  return {
    size: fs.fstatSync(fd).size,
    read: (buf, pos) => fs.readSync(fd, buf, 0, buf.length, pos),
    close: () => fs.closeSync(fd),
  };
}

/** Записи zip: { name, method, csize, size, off }; file — путь или Buffer */
export function zipEntries(file) {
  const src = source(file);
  const fd = { read: (buf, pos) => src.read(buf, pos) };
  try {
    const size = src.size;
    const tailLen = Math.min(size, 65557);
    const tail = Buffer.alloc(tailLen);
    fd.read(tail, size - tailLen);
    let eocd = -1;
    for (let i = tailLen - 22; i >= 0; i--)
      if (tail.readUInt32LE(i) === 0x06054b50) {
        eocd = i;
        break;
      }
    if (eocd < 0)
      throw new Error(
        `${Buffer.isBuffer(file) ? "вложенный jar" : path.basename(file)}: не zip`,
      );
    let count = tail.readUInt16LE(eocd + 10);
    let cdSize = tail.readUInt32LE(eocd + 12);
    let cdOff = tail.readUInt32LE(eocd + 16);
    if (
      (cdOff === 0xffffffff || count === 0xffff) &&
      eocd >= 20 &&
      tail.readUInt32LE(eocd - 20) === 0x07064b50
    ) {
      const z = Buffer.alloc(56);
      fd.read(z, Number(tail.readBigUInt64LE(eocd - 20 + 8)));
      count = Number(z.readBigUInt64LE(32));
      cdSize = Number(z.readBigUInt64LE(40));
      cdOff = Number(z.readBigUInt64LE(48));
    }
    const cd = Buffer.alloc(cdSize);
    fd.read(cd, cdOff);
    const out = [];
    for (let p = 0; p + 46 <= cd.length && cd.readUInt32LE(p) === 0x02014b50;) {
      const nameLen = cd.readUInt16LE(p + 28);
      const extraLen = cd.readUInt16LE(p + 30);
      const commentLen = cd.readUInt16LE(p + 32);
      const e = {
        name: cd.toString("utf8", p + 46, p + 46 + nameLen),
        method: cd.readUInt16LE(p + 10),
        csize: cd.readUInt32LE(p + 20),
        size: cd.readUInt32LE(p + 24),
        off: cd.readUInt32LE(p + 42),
      };
      for (let x = p + 46 + nameLen; x + 4 <= p + 46 + nameLen + extraLen;) {
        const id = cd.readUInt16LE(x);
        const len = cd.readUInt16LE(x + 2);
        if (id === 1) {
          let q = x + 4;
          for (const k of ["size", "csize", "off"])
            if (e[k] === 0xffffffff) {
              e[k] = Number(cd.readBigUInt64LE(q));
              q += 8;
            }
        }
        x += 4 + len;
      }
      if (!e.name.endsWith("/")) out.push(e);
      p += 46 + nameLen + extraLen + commentLen;
    }
    return out;
  } finally {
    src.close();
  }
}

/** Содержимое записи zip; file — путь или Buffer */
export function zipRead(file, e) {
  const src = source(file);
  try {
    const h = Buffer.alloc(30);
    src.read(h, e.off);
    const start = e.off + 30 + h.readUInt16LE(26) + h.readUInt16LE(28);
    const data = Buffer.alloc(e.csize);
    src.read(data, start);
    if (e.method === 0) return data;
    if (e.method === 8) return zlib.inflateRawSync(data);
    throw new Error(`сжатие ${e.method} не поддерживается`);
  } finally {
    src.close();
  }
}

// ---------------------------------------------------------------- оглавление jar

const tocCache = new Map();

/** Список .jar в mods-папке */
export function jarList() {
  if (!fs.existsSync(MODS)) throw new Error(`нет папки модов ${MODS}`);
  const files = fs
    .readdirSync(MODS)
    .filter((f) => f.endsWith(".jar"))
    .sort();
  if (!files.length) throw new Error(`в ${MODS} нет jar`);
  return files;
}

let platformCache;
/** NeoForge platform: { classes, sources?, version } или null */
export function platform() {
  if (platformCache === undefined) {
    platformCache = null;
    if (process.env.TFC_PLATFORM_JAR) {
      const classes = process.env.TFC_PLATFORM_JAR;
      const sources =
        process.env.TFC_PLATFORM_SOURCES ??
        classes.replace(/\.jar$/, "-sources.jar");
      const version = path.basename(classes).match(/\d+\.\d+\.\d+/)?.[0] ?? "?";
      platformCache = {
        classes,
        sources: fs.existsSync(sources) ? sources : null,
        version,
      };
    }
  }
  return platformCache;
}

let assetJars = { minecraft: null, neoforge: null, mappings: null };
export function setPlatformAssets(jars) {
  assetJars = { ...assetJars, ...jars };
}
export const platformAssets = () => assetJars;

const NESTED = /^META-INF\/jarjar\/[^/]+\.jar$/;
const nestedBufs = new Map();

function archiveSig(id) {
  if (id === PLATFORM || id === PLATFORM_SOURCES) {
    const p = platform();
    const file = id === PLATFORM ? p?.classes : p?.sources;
    if (!file)
      throw new Error(`нет ${id}: NeoForge с именами Mojang не найден`);
    return { file, sig: fs.statSync(file).mtimeMs };
  }
  const bang = id.indexOf("!");
  const file =
    bang < 0 ? path.join(MODS, id) : path.join(MODS, id.slice(0, bang));
  return { file: bang < 0 ? file : null, sig: fs.statSync(file).mtimeMs };
}

function outerFile(id) {
  return path.join(MODS, id);
}

function archive(id) {
  const { sig } = archiveSig(id);
  if (id === PLATFORM || id === PLATFORM_SOURCES) {
    const p = platform();
    const file = id === PLATFORM ? p.classes : p.sources;
    return { src: file, sig };
  }
  const c = nestedBufs.get(id);
  if (c && c.sig === sig) {
    nestedBufs.delete(id);
    nestedBufs.set(id, c);
    return { src: c.buf, sig };
  }
  const bang = id.lastIndexOf("!");
  const r = readEntry(id.slice(0, bang), id.slice(bang + 1));
  if (!r) throw new Error(`в ${id.slice(0, bang)} нет ${id.slice(bang + 1)}`);
  nestedBufs.set(id, { sig, buf: r.data });
  while (nestedBufs.size > 12)
    nestedBufs.delete(nestedBufs.keys().next().value);
  return { src: r.data, sig };
}

export function jarToc(jar) {
  const { sig } = archiveSig(jar);
  const c = tocCache.get(jar);
  if (c && c.sig === sig) return c.entries;
  const entries = zipEntries(archive(jar).src);
  tocCache.set(jar, {
    sig,
    entries,
    byName: new Map(entries.map((e) => [e.name, e])),
  });
  return entries;
}

const nestedCache = new Map();
function nestedOf(id) {
  const toc = jarToc(id);
  const c = nestedCache.get(id);
  if (c && c.toc === toc) return c.list;
  let list = [];
  const r = readEntry(id, "META-INF/jarjar/metadata.json");
  if (r)
    try {
      list = (JSON.parse(r.data.toString("utf8")).jars ?? [])
        .map((j) => j.path)
        .filter((p) => typeof p === "string");
    } catch {
      list = toc.filter((e) => NESTED.test(e.name)).map((e) => e.name);
    }
  const names = tocCache.get(id).byName;
  list = list.filter((p) => names.has(p)).map((p) => `${id}!${p}`);
  nestedCache.set(id, { toc, list });
  return list;
}

export function nestedJars() {
  const out = [];
  const walk = (id, depth) => {
    for (const n of nestedOf(id)) {
      out.push(n);
      if (depth < 3) walk(n, depth + 1);
    }
  };
  for (const jar of jarList()) walk(jar, 1);
  return out;
}

export function allJars() {
  return [...jarList(), ...nestedJars(), ...(platform() ? [PLATFORM] : [])];
}

export function jarFile(jar) {
  if (jar === PLATFORM) return platform().classes;
  if (!jar.includes("!")) return outerFile(jar);
  const { src, sig } = archive(jar);
  const dir = path.join(WORK, ".cache", "mcp", "nested");
  const file = path.join(dir, `${jar.replace(/[^\w.-]+/g, "_")}`);
  const stamp = `${file}.sig`;
  if (
    !fs.existsSync(file) ||
    (fs.existsSync(stamp) ? fs.readFileSync(stamp, "utf8") : "") !== String(sig)
  ) {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(file, src);
    fs.writeFileSync(stamp, String(sig));
  }
  return file;
}

const CANDIDATE = "candidate:";
export const CANDIDATES = path.join(WORK, ".cache", "mcp", "candidates");
export const isCandidate = (id) =>
  typeof id === "string" && id.startsWith(CANDIDATE);

function resolveCandidate(s) {
  const rest = s.slice(CANDIDATE.length);
  const bang = rest.indexOf("!");
  const q = (bang < 0 ? rest : rest.slice(0, bang)).trim();
  const files = fs.existsSync(CANDIDATES)
    ? fs
        .readdirSync(CANDIDATES)
        .filter((f) => f.endsWith(".jar"))
        .sort()
    : [];
  let file = files.includes(q)
    ? q
    : files.includes(`${q}.jar`)
      ? `${q}.jar`
      : null;
  if (!file) {
    const hits = files.filter((f) => f.toLowerCase().includes(q.toLowerCase()));
    if (hits.length === 1) file = hits[0];
    else if (hits.length)
      throw new Error(
        `«${s}» подходит к нескольким кандидатам: ${hits.join(", ")}`,
      );
    else
      throw new Error(
        `кандидат «${q}» не найден${files.length ? ` (есть: ${files.join(", ")})` : " (кандидатов нет)"}`,
      );
  }
  return `${CANDIDATE}${file}${bang < 0 ? "" : rest.slice(bang)}`;
}

export function resolveJar(q) {
  const s = String(q ?? "").trim();
  if (!s) throw new Error("не указан jar");
  if (s.toLowerCase().startsWith(CANDIDATE))
    return resolveCandidate(CANDIDATE + s.slice(CANDIDATE.length));
  const files = jarList();
  if (files.includes(s)) return s;
  if (files.includes(`${s}.jar`)) return `${s}.jar`;
  const low = s.toLowerCase();
  const hits = files.filter((f) => f.toLowerCase().includes(low));
  if (hits.length === 1) return hits[0];
  if (!hits.length)
    throw new Error(`jar «${s}» не найден (имя файла или его часть)`);
  throw new Error(
    `«${s}» подходит к нескольким jar: ${hits.slice(0, 15).join(", ")}${hits.length > 15 ? " …" : ""}`,
  );
}

export function pathMatcher(pattern) {
  const p = String(pattern ?? "").trim();
  if (!p) throw new Error("пустой шаблон");
  if (/[*?]/.test(p)) {
    const re = new RegExp(
      `^${p
        .replace(/[.+^${}()|[\]\\]/g, "\\$&")
        .replace(/\*\*/g, "§§")
        .replace(/\*/g, "[^/]*")
        .replace(/\?/g, "[^/]")
        .replace(/§§/g, ".*")}$`,
      "i",
    );
    return p.includes("/")
      ? (name) => re.test(name)
      : (name) => re.test(name.slice(name.lastIndexOf("/") + 1));
  }
  const low = p.toLowerCase();
  return (name) => {
    const n = name.toLowerCase();
    return n.includes(low) || n.replaceAll("/", ".").includes(low);
  };
}

export function readEntry(jar, name) {
  jarToc(jar);
  const e = tocCache.get(jar).byName.get(name.replace(/^\/+/, ""));
  if (!e) return null;
  return { entry: e, data: zipRead(archive(jar).src, e) };
}

export function javap(jar, cls) {
  const name = cls.replace(/\.class$/, "").replaceAll("/", ".");
  return new Promise((resolve, reject) =>
    execFile(
      "javap",
      ["-c", "-p", "-constants", "-cp", jarFile(jar), name],
      { maxBuffer: 64 << 20, timeout: 60000 },
      (err, stdout, stderr) =>
        err
          ? reject(new Error(String(stderr || err.message).trim()))
          : resolve(stdout),
    ),
  );
}
