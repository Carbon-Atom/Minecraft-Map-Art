import { describe, expect, it } from "vitest";
import { createPalette, type BaseColor } from "./colors";
import {
  countMaterials,
  filterBlocks,
  materialsToCsv,
  type BlockDefinition,
} from "./materials";

const palette = createPalette(
  [
    { id: 1, name: "绿", nameEn: "Green", rgb: [30, 100, 20] },
    { id: 2, name: "红", nameEn: "Red", rgb: [200, 20, 20] },
  ] satisfies BaseColor[],
  [1],
);
const blocks: BlockDefinition[] = [
  {
    id: "minecraft:green_wool",
    name: "绿色羊毛",
    mapColorId: 1,
    category: "羊毛",
    requiresSupport: false,
    gravity: false,
    transparent: false,
    survivalAvailability: "easy",
  },
  {
    id: "minecraft:red_carpet",
    name: "红色地毯",
    mapColorId: 2,
    category: "地毯",
    requiresSupport: true,
    supportBlockId: "minecraft:stone",
    gravity: false,
    transparent: true,
    survivalAvailability: "easy",
  },
  {
    id: "minecraft:stone",
    name: "石头",
    mapColorId: 45,
    category: "石材",
    requiresSupport: false,
    gravity: false,
    transparent: false,
    survivalAvailability: "easy",
  },
];

describe("block filtering and material accounting", () => {
  it("applies category, allow/deny and survival filters", () => {
    expect(
      filterBlocks(blocks, {
        includeCategories: new Set(["羊毛", "地毯"]),
        denyBlockIds: new Set(["minecraft:green_wool"]),
        survivalOnly: true,
      }).map((block) => block.id),
    ).toEqual(["minecraft:red_carpet"]);
  });

  it("counts mapped blocks and their support blocks while reporting missing mappings", () => {
    const summary = countMaterials(
      new Uint16Array([0, 1, 0xffff]),
      palette,
      blocks,
    );
    expect(summary.materials).toEqual([
      {
        id: "minecraft:red_carpet",
        name: "红色地毯",
        count: 1,
        isSupport: false,
      },
      {
        id: "minecraft:green_wool",
        name: "绿色羊毛",
        count: 1,
        isSupport: false,
      },
      {
        id: "minecraft:stone",
        name: "石头",
        count: 1,
        isSupport: true,
      },
    ]);
    expect(summary.unmappedPixels).toBe(0);
    expect(summary.missingSupportPixels).toBe(0);
  });

  it("exports quoted UTF-8 CSV and doubles embedded quotes", () => {
    const csv = materialsToCsv([
      {
        id: "minecraft:test",
        name: '羊毛 "测试"',
        count: 3,
        isSupport: false,
      },
    ]);
    expect(csv).toContain('"方块名称"');
    expect(csv).toContain('"羊毛 ""测试"""');
    expect(csv.endsWith("\r\n")).toBe(true);
  });

  it.each(["=1+1", "+SUM(A1:A2)", "-1+2", "@SUM(A1:A2)", " \t=1+1"])(
    "neutralizes spreadsheet formulas in CSV cells starting with %s",
    (id) => {
      const csv = materialsToCsv([
        { id, name: "测试", count: 1, isSupport: false },
      ]);
      expect(csv).toContain(`"'${id.replaceAll('"', '""')}"`);
    },
  );
});
