import { describe, expect, it } from "vitest";
import {
  createColorMatcher,
  createPalette,
  deltaE2000,
  findClosestColor,
  getMapShade,
  rgbToLab,
  selectPaletteForMode,
  type BaseColor,
} from "./colors";

describe("map colors and color distance", () => {
  it("uses the documented floor-based map shade multiplier", () => {
    expect(getMapShade([127, 178, 56], 1)).toEqual([109, 153, 48]);
    expect(getMapShade([127, 178, 56], 0)).toEqual([89, 125, 39]);
  });

  it("maps a base color to its map color ID", () => {
    const bases: BaseColor[] = [
      { id: 1, name: "草绿", nameEn: "Grass", rgb: [127, 178, 56] },
    ];
    expect(createPalette(bases)[0]).toMatchObject({
      mapColorId: 5,
      shade: 1,
      rgb: [109, 153, 48],
    });
  });

  it("uses only the flat shade in 2D and normal terrain shades in 3D", () => {
    const bases: BaseColor[] = [
      { id: 1, name: "草绿", nameEn: "Grass", rgb: [127, 178, 56] },
      { id: 2, name: "沙色", nameEn: "Sand", rgb: [247, 233, 163] },
    ];
    const palette = createPalette(bases, [0, 1, 2, 3]);
    expect(selectPaletteForMode(palette, "2d")).toHaveLength(2);
    expect(selectPaletteForMode(palette, "2d").every((color) => color.shade === 1)).toBe(true);
    expect(selectPaletteForMode(palette, "3d")).toHaveLength(6);
    expect(selectPaletteForMode(palette, "3d").every((color) => color.shade < 3)).toBe(true);
  });

  it("uses CIEDE2000 to rank a compact set of nearby Lab candidates", () => {
    const bases: BaseColor[] = [
      { id: 1, name: "草绿", nameEn: "Grass", rgb: [127, 178, 56] },
      { id: 2, name: "沙色", nameEn: "Sand", rgb: [247, 233, 163] },
      { id: 3, name: "灰色", nameEn: "Gray", rgb: [199, 199, 199] },
    ];
    const palette = createPalette(bases, [1]);
    const labs = palette.map((color) => rgbToLab(color.rgb));
    const matcher = createColorMatcher(palette, "ciede2000", labs);
    expect(matcher([125, 176, 55])).toBe(
      findClosestColor([125, 176, 55], palette, "ciede2000", labs),
    );
  });

  it("matches the CIEDE2000 reference pair", () => {
    expect(rgbToLab([0, 0, 0])).toEqual([0, 0, 0]);
    expect(deltaE2000([50, 2.6772, -79.7751], [50, 0, -82.7485])).toBeCloseTo(
      2.0425,
      4,
    );
    expect(deltaE2000([50, 3.1571, -77.2803], [50, 0, -82.7485])).toBeCloseTo(
      2.8615,
      4,
    );
    expect(deltaE2000([50, 2.8361, -74.02], [50, 0, -82.7485])).toBeCloseTo(
      3.4412,
      4,
    );
  });

});
