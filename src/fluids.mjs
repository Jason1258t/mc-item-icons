/**
 * Как выглядит жидкость (текстура still и окраска) — это задаёт код клиента
 * (IClientFluidTypeExtensions), а не ресурсы. Нужно иконкам вёдер neoforge:fluid_container:
 * в ведре — маска, залитая текстурой жидкости с окраской.
 *
 * Моды TFC и аддоны регистрируют жидкости циклом по перечислению: FluidRendererExtension(цвет, MOLTEN_STILL | WATER_STILL…)
 * (проверено по коду TFC 4.2.9, Firmalife, TFC Aged Alcohol, TFC-IE Crossover, TFC Alloy Ext). Поэтому:
 *   цвет — первое «цветовое» int (отрицательное или больше 0xFFFF) у константы перечисления / new Record(…) с тем же
 *   именем, что у жидкости (beer → BEER, aged_beer → BEER, red_wine → RED, metal/inferior_copper → «copper»);
 *   или static final int <ИМЯ>_COLOR; <цвет>_dye — DyeColor.textureDiffuseColor Minecraft;
 *   текстура — tfc:block/molten_still у металлов (класс *Metal*, путь metal/…), иначе minecraft:block/water_still;
 *   особняк — анонимный IClientFluidTypeExtensions в jar мода (getStillTexture + getTintColor(FluidStack)), если он
 *   в jar один (More Propulsion: керосин);
 *   регистрация вызовом make("имя", rl("…_still"), …) в статическом поле — эта текстура без окраски (IEFluids.FluidEntry:
 *   high_power_biodiesel → biodiesel_still, phenolic_resin → resin_still);
 *   иначе — своя текстура жидкости block/fluid/<имя>_still без окраски.
 * Не вышло — null: ведро рисуется как есть, без жидкости.
 *
 * Публичные fluidLook/dyeColors — совместимый default на путях сборки из jars.mjs.
 * Экземплярные резолверы с явными providers собирает createRendererRuntime.
 */
import { createFluidResolvers } from "./fluid-resolvers.mjs";
import {
  jarList,
  jarToc,
  platform,
  platformAssets,
  readEntry,
} from "./jars.mjs";

const defaultResolvers = createFluidResolvers({
  jarList,
  jarToc,
  readEntry,
  platform,
  platformAssets,
});

/** DyeColor Minecraft: имя → textureDiffuseColor (первое «цветовое» int) */
export const dyeColors = () => defaultResolvers.dyeColors();

/** Жидкость «ns:path» → { still, tint (0xAARRGGBB), from } или null */
export const fluidLook = (id) => defaultResolvers.fluidLook(id);
