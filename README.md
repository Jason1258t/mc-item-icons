# mc-item-icons

Рендер иконок предметов Minecraft с подключаемыми обработчиками моделей.

Имя npm-пакета: `@jason1258t/mc-item-icons`.

## Подготовка первого выпуска

Репозиторий содержит автономную реализацию пакета (перенесённую из `tfc-scripts`
`scripts/mcp/render.mjs`, `scripts/mcp/icons3d.mjs` и связанных модулей) с
собственной сборкой, экспортами и документацией. Публикация выполняется независимо от
подключения потребителей; в поставку не входят игровые ресурсы и конфиги доступа.

- [Подготовка реализации #866](https://tfc-plans-fd2c.web.app/dev?task=866) — выполнена.
- [Первая публикация #867](https://tfc-plans-fd2c.web.app/dev?task=867).
- [Интеграция потребителей #868](https://tfc-plans-fd2c.web.app/dev?task=868) — после публикации проверенной версии.

## Зависимости и происхождение

Общие примитивы работы с ZIP, слоями ресурсов, моделями и блокстейтами поставляются
зависимостью `@jason1258t/mc-resources` строго версии `0.1.0`. Модули `src/jars.mjs`
и `src/resources.mjs` сохраняют публичный API пакета и добавляют только адаптеры
путей сборки (`MC_RESOURCES_WORK_DIR`, `MC_RESOURCES_MODS_DIR`,
`MC_RESOURCES_KUBEJS_DIR`, `MC_RESOURCES_PACK_MANIFEST`, `TFC_MINECRAFT_RESOURCES`,
`TFC_PLATFORM_JAR`, `TFC_PLATFORM_SOURCES`) и раскрытие jar-слоёв для атласов.
Сторонние исходники и лицензии перечислены в [NOTICE](NOTICE) и [SOURCE.md](SOURCE.md).

## Границы API

Публичные точки входа заданы в `exports` файла `package.json`:

- `.` и `./render` (`src/render.mjs`) — движок рендера: `renderId`, `renderModel`,
  `renderFlat`, `renderGenerated`, `renderCli`, `textureImage`, `loadTexture`,
  `guiModel`, `modelContext`, `codeModel`, `codeBlock`, `objTriangles`,
  `flatLoaderSpecs`, `palettedTextures`, `DRAWN_LOADERS`, `ieObjDrawable`.
- `./icons3d` (`src/icons3d.mjs`) — генератор иконок `makeRenderer`.
- `./resources` (`src/resources.mjs`) — адаптеры слоёв (`createLayers`,
  `resourceLayers`, `modJarsLayer`, `platformLayers`, `addonDirs`,
  `minecraftResources`) и реэкспорт общих функций (`findResource`, `readJsonRes`,
  `loadModel`, `resolveTexture`, `resolveFaceTexture`, `resLoc`, `modelPath`,
  `texturePath`, `blockstatePath`, `parseState`, `stateText`, `whenMatches`,
  `statePropsOf`, `pickVariant`, `atlasSprites`).
- `./jars` (`src/jars.mjs`) — адаптеры jar (`jarList`, `jarToc`, `readEntry`,
  `resolveJar`, `platform`, `setPlatformAssets`, `platformAssets`, `nestedJars`,
  `allJars`, `jarFile`, `isCandidate`, `CANDIDATES`, `pathMatcher`, `javap`) и
  реэкспорт `zipEntries`, `zipRead` из `@jason1258t/mc-resources`.
- `./fluids` (`src/fluids.mjs`) — `fluidLook`, `dyeColors`.
- `./map-png` (`src/map-png.mjs`) — `encodePng`, `decodePng`.
- `./entityModels` (`src/entityModels.mjs`) — `Pose`, `box`, `part`, `renderPart`,
  `apply`, `applyDir`, матрицы `ident`, `mul`, `T`, `S`, `R`, `DEG`.
- `./geoModels` (`src/geoModels.mjs`) — `geoModel`, `geoPath`, `isGeoId`,
  `geoTextureId`.
- `./models` (`src/models/index.mjs`) — реестр обработчиков модов
  (`registryLoaders`, `expandLoader`, `flatLoader`, `objCallback`, `codeItemModel`,
  `codeBlockModel`).

Ресурсы передаются слоями через `createLayers(options)` — нет жёсткой привязки
к структуре TFC (`instance/`, `tools/`, KubeJS). Пакет не требует checkout TFC,
соседних каталогов или игровых ресурсов для установки и сборки.

## Поддерживаемые обработчики моделей

В `src/models/` — по модулю на мод: Minecraft, TFC, NeoForge, Immersive Engineering,
Functional Storage, CC: Tweaked, Sophisticated Backpacks, Cuisine Delight,
Create Submarine. Обработчик, который не справился, не роняет сборку — предмет
остаётся текстурой.

## Проверка

Требуется Node.js >=22 (см. `engines` в `package.json`); CI проверяет Node.js 22 и 24.

```
npm ci
npm run check      # oxlint + prettier + импорт модуля
npm run build      # проверка импорта render.mjs
npm run verify:package  # public exports, tarball и чистая установка из него
```

CLI (прямой запуск, без установки):

```
node src/render.mjs <папка ресурсов> <id…> --out <папка> [--size 256] [--kind icon|block|item|model] [--state …] [--view gui] [--aa 4]
```

## Лицензия

Наш код распространяется по [MIT](LICENSE). При переносе стороннего кода сохраняются
его исходные лицензии и уведомления; их совместимость проверяется до публикации.
Ресурсы Minecraft и модов в пакет не включаются. См. [NOTICE](NOTICE),
[SOURCE.md](SOURCE.md).

## Контекст сборки

`createRendererRuntime({ resources, jars, platform, manifest, fluid, atlas, stamp })`
создаёт отдельный экземпляр рендера. `resources` передаёт сборку слоёв,
`jars` — `jarList`, `jarToc`, `readEntry`, `platform` — функции `platform` и
`platformAssets`, `manifest` — функцию `() => Map`. Необязательные `fluid`
и `atlas` заменяют резолверы жидкостей/красителей и палитровых текстур.

Методы экземпляра соответствуют прежним именованным экспортам. Для генератора
иконок передайте экземпляр в `makeRenderer({ findAsset, outIcons, cacheDir, runtime })`.
MCP может импортировать `attachmentParts` из основной точки входа.

Кеши принадлежат экземпляру. При замене содержимого jar с теми же именами
и числом записей передавайте `stamp: () => revision`, меняющийся вместе
со снимком, либо вызывайте `runtime.invalidate()`. Изменение путей платформы
видно через функции провайдера; значения не фиксируются при импорте.
`process.env` для экземпляров менять не требуется.
