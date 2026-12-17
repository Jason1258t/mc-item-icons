# mc-item-icons

Рендер иконок предметов Minecraft с подключаемыми обработчиками моделей.

Имя npm-пакета: `@jason1258t/mc-item-icons`.

## Подготовка первого выпуска

Репозиторий содержит автономную реализацию пакета (перенесённую из `tfc-scripts`
`scripts/mcp/render.mjs`, `scripts/mcp/icons3d.mjs` и связанных модулей) с
собственной сборкой, экспортами и документацией. Пакет пока не опубликован в npm.
Флаг `private: true` предотвращает случайную публикацию незавершённого пакета.

- [Подготовка реализации #866](https://tfc-plans-fd2c.web.app/dev?task=866) — выполнена (эта карточка).
- [Первая публикация #867](https://tfc-plans-fd2c.web.app/dev?task=867) — ожидает проверенного кандидата.
- [Интеграция потребителей #868](https://tfc-plans-fd2c.web.app/dev?task=868) — после публикации проверенной версии.

## Границы API

Основной вход — `src/render.mjs`:

- `renderId(layers, id, opts)` — PNG по id блока/предмета/модели (`kind: block|item|model|icon`,
  `state`, `view`, `size`, `aa`).
- `renderModel(layers, parts, opts)` — 3D/ортографический рендер частей модели.
- `renderFlat(layers, specs, size)` — плоские слои (вёбра, броня).
- `renderGenerated(layers, model, size)` — предметы `item/generated`.
- `textureImage(t, size)` — текстура как есть.
- `makeRenderer({ findAsset, outIcons, cacheDir, size })` — генератор иконок
  `icons3d` с кешем по содержимому (`src/icons3d.mjs`).
- `loadTexture(layers, id)`, `loadModel(layers, id)`, `findResource(layers, p)` —
  ресурсы и модели (`src/resources.mjs`).
- `fluidLook(id)` — текстура и окраска жидкости (`src/fluids.mjs`).
- `geoModel(layers, id, opts)` — модели GeckoLib (`src/geoModels.mjs`).

Ресурсы передаются ячевиками через `createLayers(options)` — нет жёсткой привязки
к структуре TFC (`instance/`, `tools/`, KubeJS).

## Поддерживаемые обработчики моделей

В `src/models/` — по модулю на мод: Minecraft, TFC, NeoForge, Immersive Engineering,
Functional Storage, CC: Tweaked, Sophisticated Backpacks, Cuisine Delight,
Create Submarine. Обработчик, который не справился, не роняет сборку — предмет
остаётся текстурой.

## Проверка

```
npm ci
npm run check      # oxlint + prettier + импорт модуля
npm run build      # проверка импорта render.mjs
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
