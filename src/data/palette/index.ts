import palette1215 from "./1.21.5.json";
import type { PaletteColor } from "../../core/colors";
import type { BlockDefinition } from "../../core/materials";

export interface PaletteDataset {
  version: string;
  mapColorRange: string;
  mapColorChange: string;
  edition: string;
  dataVersion: number;
  compatibilityStatus: string;
  shadeMultipliers: number[];
  baseColors: {
    id: number;
    name: string;
    nameEn: string;
    baseRGB: number[];
    shades: { shade: number; mapColorId: number; rgb: number[] }[];
  }[];
  blocks: BlockDefinition[];
}

interface VersionNode {
  version: string;
  dataVersion: number;
  range: keyof typeof mapColorRanges;
}

const mapColorRanges = {
  terracotta: {
    label: "Java 1.12.2 - Java 1.15.2",
    maximumBaseColorId: 51,
    change: "包含 1.12 新增的 16 组陶瓦色；共 51 组非透明基础色。",
  },
  nether: {
    label: "Java 1.16 - Java 1.16.5",
    maximumBaseColorId: 58,
    change: "1.16 新增 7 组下界色；共 58 组非透明基础色。",
  },
  caves: {
    label: "Java 1.17 - Java 1.21.3",
    maximumBaseColorId: 61,
    change: "1.17 新增深板岩、粗铁和发光地衣色；共 61 组非透明基础色。",
  },
  current: {
    label: "Java 1.21.4 - Java 26.3",
    maximumBaseColorId: 61,
    change: "基础色组数量与 1.17 起相同；1.21.4 起红石灯的颜色归类有变化。",
  },
} as const;

const versionNodes = [
  { version: "1.12.2", dataVersion: 1343, range: "terracotta" },
  { version: "1.13", dataVersion: 1519, range: "terracotta" },
  { version: "1.13.1", dataVersion: 1628, range: "terracotta" },
  { version: "1.13.2", dataVersion: 1631, range: "terracotta" },
  { version: "1.14", dataVersion: 1952, range: "terracotta" },
  { version: "1.14.1", dataVersion: 1957, range: "terracotta" },
  { version: "1.14.2", dataVersion: 1963, range: "terracotta" },
  { version: "1.14.3", dataVersion: 1968, range: "terracotta" },
  { version: "1.14.4", dataVersion: 1976, range: "terracotta" },
  { version: "1.15", dataVersion: 2225, range: "terracotta" },
  { version: "1.15.1", dataVersion: 2227, range: "terracotta" },
  { version: "1.15.2", dataVersion: 2230, range: "terracotta" },
  { version: "1.16", dataVersion: 2566, range: "nether" },
  { version: "1.16.1", dataVersion: 2567, range: "nether" },
  { version: "1.16.2", dataVersion: 2578, range: "nether" },
  { version: "1.16.3", dataVersion: 2580, range: "nether" },
  { version: "1.16.4", dataVersion: 2584, range: "nether" },
  { version: "1.16.5", dataVersion: 2586, range: "nether" },
  { version: "1.17", dataVersion: 2724, range: "caves" },
  { version: "1.17.1", dataVersion: 2730, range: "caves" },
  { version: "1.18", dataVersion: 2860, range: "caves" },
  { version: "1.18.1", dataVersion: 2865, range: "caves" },
  { version: "1.18.2", dataVersion: 2975, range: "caves" },
  { version: "1.19", dataVersion: 3105, range: "caves" },
  { version: "1.19.1", dataVersion: 3117, range: "caves" },
  { version: "1.19.2", dataVersion: 3120, range: "caves" },
  { version: "1.19.3", dataVersion: 3218, range: "caves" },
  { version: "1.19.4", dataVersion: 3337, range: "caves" },
  { version: "1.20", dataVersion: 3463, range: "caves" },
  { version: "1.20.1", dataVersion: 3465, range: "caves" },
  { version: "1.20.2", dataVersion: 3578, range: "caves" },
  { version: "1.20.3", dataVersion: 3698, range: "caves" },
  { version: "1.20.4", dataVersion: 3700, range: "caves" },
  { version: "1.20.5", dataVersion: 3837, range: "caves" },
  { version: "1.20.6", dataVersion: 3839, range: "caves" },
  { version: "1.21", dataVersion: 3953, range: "caves" },
  { version: "1.21.1", dataVersion: 3955, range: "caves" },
  { version: "1.21.2", dataVersion: 4080, range: "caves" },
  { version: "1.21.3", dataVersion: 4082, range: "caves" },
  { version: "1.21.4", dataVersion: 4189, range: "current" },
  { version: "1.21.5", dataVersion: 4325, range: "current" },
  { version: "1.21.6", dataVersion: 4435, range: "current" },
  { version: "1.21.7", dataVersion: 4438, range: "current" },
  { version: "1.21.8", dataVersion: 4440, range: "current" },
  { version: "1.21.9", dataVersion: 4554, range: "current" },
  { version: "1.21.10", dataVersion: 4556, range: "current" },
  { version: "1.21.11", dataVersion: 4671, range: "current" },
  { version: "26.1", dataVersion: 4786, range: "current" },
  { version: "26.1.1", dataVersion: 4788, range: "current" },
  { version: "26.1.2", dataVersion: 4790, range: "current" },
  { version: "26.2", dataVersion: 4903, range: "current" },
  { version: "26.3", dataVersion: 5023, range: "current" },
] as const satisfies readonly VersionNode[];

export const paletteDatasets: readonly PaletteDataset[] = versionNodes.map(
  ({ version, dataVersion, range }) => {
    const history = mapColorRanges[range];
    return normalizePaletteDataset({
      ...palette1215,
      version,
      mapColorRange: history.label,
      mapColorChange: history.change,
      dataVersion,
      compatibilityStatus: "historical-map-color-range-researched-block-compatibility-unverified",
      baseColors: palette1215.baseColors.filter(
        (color) => color.id <= history.maximumBaseColorId,
      ),
      blocks: palette1215.blocks.filter(
        (block) => block.mapColorId <= history.maximumBaseColorId,
      ),
    });
  },
);
export const defaultPaletteVersion = "1.21.5";

export function getPaletteData(version: string): PaletteDataset {
  const dataset = paletteDatasets.find((candidate) => candidate.version === version);
  if (!dataset) throw new RangeError(`未加载 Minecraft ${version} 的数据`);
  return dataset;
}

export function getPaletteColors(
  dataset: PaletteDataset,
): readonly PaletteColor[] {
  const availableBaseColors = new Set(
    dataset.blocks.map((block) => block.mapColorId),
  );
  return dataset.baseColors
    .filter((color) => availableBaseColors.has(color.id))
    .flatMap((color) =>
      color.shades.map(
        (shade): PaletteColor => ({
          id: shade.mapColorId,
          mapColorId: shade.mapColorId,
          baseColorId: color.id,
          shade: shade.shade,
          name: `${color.name} · ${["暗", "中暗", "原色", "最暗"][shade.shade]}`,
          rgb: [shade.rgb[0], shade.rgb[1], shade.rgb[2]],
        }),
      ),
    );
}

function normalizePaletteDataset(
  dataset: Omit<PaletteDataset, "blocks"> & {
    blocks: typeof palette1215.blocks;
  },
): PaletteDataset {
  const blocks: BlockDefinition[] = dataset.blocks.map((block) => {
    if (!isSurvivalAvailability(block.survivalAvailability)) {
      throw new RangeError(`方块 ${block.id} 的生存可得性字段无效`);
    }
    return { ...block, survivalAvailability: block.survivalAvailability };
  });
  return { ...dataset, blocks };
}

function isSurvivalAvailability(
  value: string,
): value is BlockDefinition["survivalAvailability"] {
  return ["easy", "obtainable", "creative-only", "unknown"].includes(value);
}
