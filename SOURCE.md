# Происхождение кода

Исходный репозиторий: [tfc-scripts](https://github.com/Jason1258t/tfc-scripts).

Перенесены (с адаптацией импортов под автономный пакет):

- `scripts/mcp/render.mjs` → `src/render.mjs` — рендер моделей и предметов в PNG
  (engine `renderModel`, `renderId`, `renderFlat`, `renderGenerated`, `textureImage`,
  `objTriangles`, `guiModel`, `codeModel`, `codeBlock`, `modelContext`, `DRAWN_LOADERS`,
  `ieObjDrawable`, `palettedTextures`, `loadTexture`, `renderCli`).
- `scripts/mcp/icons3d.mjs` → `src/icons3d.mjs` — генератор объёмных иконок предметов
  (`makeRenderer`).
- `scripts/mcp/resources.mjs` → `src/resources.mjs` — чтение ресурсов по слоям,
  загрузка моделей и блокстейтов (`loadModel`, `findResource`, `resolveTexture`,
  `readJsonRes`, `blockstatePath`, `modelPath`, `texturePath`, `pickVariant`,
  `parseState`, `resourceLayers`, `modJarsLayer`, `platformLayers`, `atlasSprites`).
- `scripts/mcp/fluids.mjs` → `src/fluids.mjs` — определение текстуры и окраски жидкости
  (`fluidLook`, `dyeColors`).
- `scripts/mcp/jars.mjs` → `src/jars.mjs` — чтение jar-архивов без зависимостей
  (`zipEntries`, `zipRead`, `jarList`, `jarToc`, `readEntry`, `resolveJar`, `platform`).
- `scripts/mcp/map-png.mjs` → `src/map-png.mjs` — кодирование/декодирование PNG
  (`encodePng`, `decodePng`).
- `scripts/mcp/entityModels.mjs` → `src/entityModels.mjs` — матрицы позы, кубы ModelPart
  (`Pose`, `box`, `part`, `renderPart`, `apply`, `applyDir`, `DEG`).
- `scripts/mcp/geoModels.mjs` → `src/geoModels.mjs` — модели GeckoLib (`geoModel`, `geoPath`,
  `isGeoId`, `geoTextureId`).
- `scripts/mcp/models/` → `src/models/` — реестр обработчиков модов:
  `index.mjs`, `minecraft.mjs`, `tfc.mjs`, `neoforge.mjs`,
  `immersiveengineering.mjs`, `functionalstorage.mjs`, `computercraft.mjs`,
  `sophisticatedbackpacks.mjs`, `cuisinedelight.mjs`, `create_submarine.mjs`,
  `ieConveyor.mjs`, `ee-extras-attachments.mjs`.
- `scripts/mcp/data.mjs` → `src/data.mjs` — минимальный stub: `mods()` из pack-manifest.json.

Исходный код Minecraft и модов (jar, текстуры, модели, блокстейты) не
включается в пакет и не распространяется. Пакет только читает такие ресурсы
из jar и папок, переданных пользователем во время работы.

Код проекта опубликован по MIT с разрешения владельца. Сторонние реализации
и данные Minecraft в пакет не включены.

Этот репозиторий — источник дальнейшей разработки библиотеки. Переключение
старых потребителей и удаление прежней реализации выполняются отдельной
интеграционной задачей (#868); правки библиотеки делаются здесь.
