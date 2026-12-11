import { describe, expect, it } from "vitest";
import { getPaletteColors, getPaletteData, paletteDatasets } from "./index";

const paletteData = getPaletteData("1.21.5");
const paletteColors = getPaletteColors(paletteData);

describe("selectable target versions", () => {
  it("exposes every indexed release with its DataVersion and researched MapColor range", () => {
    expect(paletteDatasets.map((dataset) => dataset.version)).toContain("1.12.2");
    expect(paletteDatasets.map((dataset) => dataset.version)).toContain("26.3");
    expect(paletteDatasets).toHaveLength(52);
    expect(paletteData.dataVersion).toBe(4325);
    expect(paletteData.mapColorRange).toBe("Java 1.21.4 - Java 26.3");
    expect(paletteData.compatibilityStatus).toBe(
      "historical-map-color-range-researched-block-compatibility-unverified",
    );
    expect(getPaletteData("1.20.4").dataVersion).toBe(3700);
    expect(getPaletteData("26.3").dataVersion).toBe(5023);
    expect(getPaletteData("1.15.2").baseColors).toHaveLength(51);
    expect(getPaletteData("1.16").baseColors).toHaveLength(58);
    expect(getPaletteData("1.17").baseColors).toHaveLength(61);
  });

  it("contains four shade rows for every mapped base color and lets users select same-color block candidates", () => {
    expect(paletteData.blocks.length).toBeGreaterThan(70);
    expect(
      paletteData.blocks.some((block) => block.id === "minecraft:white_wool"),
    ).toBe(true);
    expect(
      paletteData.blocks.filter((block) => block.id.endsWith("_wool")),
    ).toHaveLength(16);
    expect(paletteColors.length).toBeGreaterThan(200);
    expect(paletteColors.every((color) => color.rgb.length === 3)).toBe(true);
    expect(new Set(paletteColors.map((color) => color.mapColorId)).size).toBe(
      new Set(paletteData.blocks.map((block) => block.mapColorId)).size * 4,
    );
  });

  it("stores shade RGB values derived with the documented multipliers", () => {
    for (const base of paletteData.baseColors) {
      for (const shade of base.shades) {
        expect(shade.mapColorId).toBe(base.id * 4 + shade.shade);
        expect(shade.rgb).toEqual(
          base.baseRGB.map((channel) =>
            Math.floor(
              (channel * paletteData.shadeMultipliers[shade.shade]) / 255,
            ),
          ),
        );
      }
    }
  });

  it("excludes biome-tinted and non-solid map-color groups without a safe block mapping", () => {
    const baseIds = new Set(paletteColors.map((color) => color.baseColorId));
    expect(baseIds.has(7)).toBe(false);
    expect(baseIds.has(12)).toBe(false);
    expect(baseIds.has(61)).toBe(false);
  });

  it("marks gravity block candidates so the structure builder can add supports", () => {
    const gravityIds = new Set(
      paletteData.blocks.filter((block) => block.gravity).map((block) => block.id),
    );
    expect(gravityIds.has("minecraft:sand")).toBe(true);
    expect(gravityIds.has("minecraft:gravel")).toBe(true);
    expect(gravityIds.has("minecraft:red_concrete_powder")).toBe(true);
  });

  it("uses descriptive Chinese names for every base color", () => {
    expect(paletteData.baseColors.every((color) => color.name.trim() !== "" && color.name !== "???")).toBe(true);
    expect(paletteData.baseColors.find((color) => color.id === 11)?.name).toBe("石头灰");
  });
});
