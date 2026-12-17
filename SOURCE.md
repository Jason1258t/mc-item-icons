# Происхождение кода

Исходный репозиторий собственного кода пакета:
[tfc-scripts](https://github.com/Jason1258t/tfc-scripts). Модули перенесены с
адаптацией импортов под автономный пакет; конкретные исторические ревизии в
документе не фиксируются.

## Собственные модули пакета

- `scripts/mcp/render.mjs` → `src/render.mjs` — движок рендера моделей и предметов
  в PNG (`renderModel`, `renderId`, `renderFlat`, `renderGenerated`, `textureImage`,
  `objTriangles`, `guiModel`, `codeModel`, `codeBlock`, `modelContext`,
  `DRAWN_LOADERS`, `ieObjDrawable`, `palettedTextures`, `loadTexture`, `renderCli`).
- `scripts/mcp/icons3d.mjs` → `src/icons3d.mjs` — генератор объёмных иконок
  предметов (`makeRenderer`).
- `scripts/mcp/resources.mjs` → `src/resources.mjs` — адаптеры путей и сборки слоёв
  (`createLayers`, `resourceLayers`, `modJarsLayer`, `platformLayers`, `addonDirs`,
  `minecraftResources`), раскрытие общих jar-слоёв для атласов и нормализация
  `loadModel`. Общие ресурсные функции реэкспортируются из
  `@jason1258t/mc-resources` 0.1.0.
- `scripts/mcp/jars.mjs` → `src/jars.mjs` — адаптеры mods-папки, вложенных jar
  (`jarList`, `jarToc`, `nestedJars`, `allJars`), Minecraft/NeoForge (`platform`,
  `platformAssets`, `setPlatformAssets`), кандидатов и CLI (`resolveJar`,
  `isCandidate`, `CANDIDATES`, `pathMatcher`, `jarFile`, `javap`, `readEntry`).
  Примитивы `zipEntries`/`zipRead` реэкспортируются из `@jason1258t/mc-resources`
  0.1.0.
- `scripts/mcp/fluids.mjs` → `src/fluids.mjs` — определение текстуры и окраски
  жидкости (`fluidLook`, `dyeColors`).
- `scripts/mcp/map-png.mjs` → `src/map-png.mjs` — кодирование/декодирование PNG
  (`encodePng`, `decodePng`).
- `scripts/mcp/entityModels.mjs` → `src/entityModels.mjs` — матрицы позы, кубы
  ModelPart (`Pose`, `box`, `part`, `renderPart`, `apply`, `applyDir`, `DEG`).
- `scripts/mcp/geoModels.mjs` → `src/geoModels.mjs` — модели GeckoLib (`geoModel`,
  `geoPath`, `isGeoId`, `geoTextureId`).
- `scripts/mcp/models/` → `src/models/` — реестр обработчиков модов:
  `index.mjs`, `minecraft.mjs`, `tfc.mjs`, `neoforge.mjs`,
  `immersiveengineering.mjs`, `functionalstorage.mjs`, `computercraft.mjs`,
  `sophisticatedbackpacks.mjs`, `cuisinedelight.mjs`, `create_submarine.mjs`,
  `ieConveyor.mjs`, `ee-extras-attachments.mjs`.
- `scripts/mcp/data.mjs` → `src/data.mjs` — минимальный stub: `mods()` из
  `pack-manifest.json`.

## Зависимости

Пакет фиксирует `@jason1258t/mc-resources` строго версии `0.1.0` (опубликована в
`https://registry.npmjs.org`). Из неё используются и реэкспортируются:

- ZIP: `zipEntries`, `zipRead`;
- слои: `dirLayer`, `zipLayer`;
- имена и поиск ресурсов: `resLoc`, `modelPath`, `texturePath`, `blockstatePath`,
  `findResource`, `readJsonRes`;
- блокстейты: `parseState`, `stateText`, `whenMatches`, `statePropsOf`, `pickVariant`;
- модели и текстуры: `loadModel`, `resolveTexture`, `resolveFaceTexture`;
- атласы: `atlasSprites` (адаптер пакета раскрывает общий слой `kind: "jars"` в
  отдельные jar-слои, чтобы читать все атласы с одинаковым путём из разных jar).

Дублирование этих общих функций в `src/resources.mjs` и `src/jars.mjs` удалено.
Адаптеры `MC_*`/`TFC_*` остаются входами конфигурации путей сборки.

`jvm-class-inspector` 0.1.0 используется в `src/fluids.mjs` для разбора class-файлов.
`oxlint` и `prettier` — только devDependencies для проверок.

## Ресурсы и лицензии

Исходный код Minecraft и модов (jar, текстуры, модели, блокстейты) не
включается в пакет и не распространяется. Пакет только читает такие ресурсы
из jar и папок, переданных пользователем во время работы.

Код проекта распространяется по MIT (см. LICENSE). Сторонние реализации и данные
Minecraft в пакет не включены; уведомления о зависимостях — в NOTICE.

Этот репозиторий — источник дальнейшей разработки библиотеки. Переключение
старых потребителей и удаление прежней реализации выполняются отдельной
интеграционной задачей (#868); правки библиотеки делаются здесь.
