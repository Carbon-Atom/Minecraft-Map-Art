import { describe, expect, it } from "vitest";
import type { PaletteColor } from "../core/colors";
import type { BlockDefinition } from "../core/materials";
import {
  buildMapArtStructure,
  countStructureMaterials,
  getMapArtStructureDimensions,
} from "./map-art";

const palette: PaletteColor[] = [
  { id: 5, mapColorId: 5, baseColorId: 1, shade: 1, name: "草绿", rgb: [0, 0, 0] },
  { id: 9, mapColorId: 9, baseColorId: 2, shade: 1, name: "沙色", rgb: [0, 0, 0] },
];

const blocks: BlockDefinition[] = [
  {
    id: "minecraft:slime_block",
    name: "黏液块",
    mapColorId: 1,
    category: "natural",
    requiresSupport: false,
    gravity: false,
    transparent: false,
    survivalAvailability: "unknown",
  },
  {
    id: "minecraft:sandstone",
    name: "砂岩",
    mapColorId: 2,
    category: "stone",
    requiresSupport: false,
    gravity: false,
    transparent: false,
    survivalAvailability: "unknown",
  },
  {
    id: "minecraft:stone",
    name: "石头",
    mapColorId: 11,
    category: "stone",
    requiresSupport: false,
    gravity: false,
    transparent: false,
    survivalAvailability: "unknown",
  },
];

describe("map art structure adapter", () => {
  it("creates a one-block-thick flat structure without a stone base and preserves transparency", () => {
    const structure = buildMapArtStructure({
      width: 2,
      height: 2,
      mode: "2d",
      paletteIndices: [0, 0xffff, 1, 0],
      palette,
      blocks,
      dataVersion: 4325,
    });

    expect(structure.blockStates).toEqual([
      "minecraft:air",
      "minecraft:slime_block",
      "minecraft:sandstone",
    ]);
    expect(structure.width).toBe(2);
    expect(structure.height).toBe(1);
    expect(structure.length).toBe(2);
    expect(Array.from(structure.paletteIndices)).toEqual([1, 0, 2, 1]);
    expect(
      countStructureMaterials(structure, blocks).materials.some(
        (material) => material.isSupport,
      ),
    ).toBe(false);
  });

  it("creates 3D surfaces without adding supports under ordinary blocks", () => {
    const input = {
      width: 2,
      height: 2,
      mode: "3d" as const,
      paletteIndices: [0, 0xffff, 1, 0],
      palette,
      blocks,
      dataVersion: 4325,
      heights: [10, 10, 12, 11],
    };
    expect(getMapArtStructureDimensions(input)).toMatchObject({
      width: 2,
      height: 3,
      length: 2,
      volume: 12,
      minimumSurfaceY: 10,
    });
    const structure = buildMapArtStructure(input);
    expect(Array.from(structure.paletteIndices)).toEqual([
      1, 0, 0, 0,
      0, 0, 0, 1,
      0, 0, 2, 0,
    ]);
    expect(countStructureMaterials(structure, blocks).materials).toEqual([
      { id: "minecraft:slime_block", name: "黏液块", count: 2, isSupport: false },
      { id: "minecraft:sandstone", name: "砂岩", count: 1, isSupport: false },
    ]);
  });

  it("expands each map pixel to the selected square block area", () => {
    const input = {
      width: 2,
      height: 2,
      mode: "2d" as const,
      paletteIndices: [0, 0xffff, 1, 0],
      palette,
      blocks,
      dataVersion: 4325,
      mapScaleLevel: 1,
    };
    expect(getMapArtStructureDimensions(input)).toMatchObject({
      width: 4,
      height: 1,
      length: 4,
      volume: 16,
    });
    const structure = buildMapArtStructure(input);
    expect(Array.from(structure.paletteIndices)).toEqual([
      1, 1, 0, 0,
      1, 1, 0, 0,
      2, 2, 1, 1,
      2, 2, 1, 1,
    ]);
  });

  it.each([0, 1, 2, 3, 4])(
    "maps original map scale level %i to its square block footprint",
    (mapScaleLevel) => {
      const blocksPerPixel = 2 ** mapScaleLevel;
      expect(
        getMapArtStructureDimensions({
          width: 1,
          height: 1,
          mode: "2d",
          paletteIndices: [0],
          palette,
          blocks,
          mapScaleLevel,
          dataVersion: 4325,
        }),
      ).toMatchObject({
        width: blocksPerPixel,
        height: 1,
        length: blocksPerPixel,
        volume: blocksPerPixel ** 2,
      });
    },
  );

  it.each(["2d", "3d"] as const)(
    "replicates supports with each scaled gravity block in %s mode",
    (mode) => {
      const gravityBlocks = [
        ...blocks,
        {
          id: "minecraft:sand",
          name: "沙子（重力）",
          mapColorId: 2,
          category: "natural" as const,
          requiresSupport: false,
          gravity: true,
          transparent: false,
          survivalAvailability: "unknown" as const,
        },
      ];
      const structure = buildMapArtStructure({
        width: 1,
        height: 1,
        mode,
        paletteIndices: [1],
        palette,
        blocks: gravityBlocks,
        blockSelections: { 2: "minecraft:sand" },
        supportBlockId: "minecraft:stone",
        mapScaleLevel: 1,
        dataVersion: 4325,
        ...(mode === "3d" ? { heights: [10] } : {}),
      });

      expect(structure.width).toBe(2);
      expect(structure.length).toBe(2);
      expect(structure.height).toBe(2);
      expect(Array.from(structure.supportMask ?? [])).toEqual([
        1, 1, 1, 1,
        0, 0, 0, 0,
      ]);
      expect(countStructureMaterials(structure, gravityBlocks).materials).toEqual([
        { id: "minecraft:sand", name: "沙子（重力）", count: 4, isSupport: false },
        { id: "minecraft:stone", name: "石头", count: 4, isSupport: true },
      ]);
    },
  );

  it("rejects unsupported map scale levels", () => {
    expect(() =>
      getMapArtStructureDimensions({
        width: 1,
        height: 1,
        mode: "2d",
        paletteIndices: [0],
        palette,
        blocks,
        mapScaleLevel: 5,
        dataVersion: 4325,
      }),
    ).toThrow("地图缩放等级必须为 0 到 4");
  });

  it("counts expanded footprint toward the safe structure volume", () => {
    expect(() =>
      getMapArtStructureDimensions({
        width: 512,
        height: 512,
        mode: "2d",
        paletteIndices: new Uint16Array(512 * 512),
        palette,
        blocks,
        mapScaleLevel: 4,
        dataVersion: 4325,
      }),
    ).toThrow("超过当前安全上限");
  });

  it.each(["2d", "3d"] as const)(
    "adds a selected support block directly under gravity blocks in %s mode only",
    (mode) => {
      const gravityBlocks: BlockDefinition[] = [
        ...blocks,
        {
          id: "minecraft:sand",
          name: "沙子（重力）",
          mapColorId: 2,
          category: "natural",
          requiresSupport: false,
          gravity: true,
          transparent: false,
          survivalAvailability: "unknown",
        },
      ];
      const structure = buildMapArtStructure({
        width: 2,
        height: 1,
        mode,
        paletteIndices: [1, 0],
        palette,
        blocks: gravityBlocks,
        blockSelections: { 2: "minecraft:sand" },
        supportBlockId: "minecraft:stone",
        dataVersion: 4325,
        ...(mode === "3d" ? { heights: [10, 10] } : {}),
      });

      expect(structure.height).toBe(2);
      expect(structure.supportBlockId).toBe("minecraft:stone");
      expect(Array.from(structure.paletteIndices)).toEqual([
        1, 0,
        2, 3,
      ]);
      expect(countStructureMaterials(structure, gravityBlocks).materials).toEqual([
        { id: "minecraft:slime_block", name: "黏液块", count: 1, isSupport: false },
        { id: "minecraft:sand", name: "沙子（重力）", count: 1, isSupport: false },
        { id: "minecraft:stone", name: "石头", count: 1, isSupport: true },
      ]);
    },
  );

  it("rejects images with no visible pixels and unknown colors", () => {
    expect(() =>
      buildMapArtStructure({
        width: 1,
        height: 1,
        mode: "2d",
        paletteIndices: [0xffff],
        palette,
        blocks,
        dataVersion: 4325,
      }),
    ).toThrow("没有可建造");
    expect(() =>
      buildMapArtStructure({
        width: 1,
        height: 1,
        mode: "2d",
        paletteIndices: [0],
        palette: [{ ...palette[0], baseColorId: 99 }],
        blocks,
        dataVersion: 4325,
      }),
    ).toThrow("缺少地图色");
  });
});
