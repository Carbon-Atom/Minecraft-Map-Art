import type { PaletteColor } from "./colors";

export type SurvivalAvailability =
  | "easy"
  | "obtainable"
  | "creative-only"
  | "unknown";

export interface BlockDefinition {
  id: string;
  name: string;
  mapColorId: number;
  category: string;
  requiresSupport: boolean;
  supportBlockId?: string;
  gravity: boolean;
  transparent: boolean;
  survivalAvailability: SurvivalAvailability;
}

export interface BlockFilter {
  includeCategories?: ReadonlySet<string>;
  allowBlockIds?: ReadonlySet<string>;
  denyBlockIds?: ReadonlySet<string>;
  survivalOnly?: boolean;
}

export interface MaterialCount {
  id: string;
  name: string;
  count: number;
  isSupport: boolean;
}

export interface MaterialSummary {
  materials: MaterialCount[];
  unmappedPixels: number;
  missingSupportPixels: number;
}

export function filterBlocks(
  blocks: readonly BlockDefinition[],
  filter: BlockFilter = {},
): BlockDefinition[] {
  return blocks.filter((block) => {
    if (filter.denyBlockIds?.has(block.id)) return false;
    if (filter.allowBlockIds && !filter.allowBlockIds.has(block.id)) return false;
    if (
      filter.includeCategories &&
      !filter.includeCategories.has(block.category)
    ) {
      return false;
    }
    if (filter.survivalOnly && block.survivalAvailability !== "easy") {
      return false;
    }
    return true;
  });
}

export function countMaterials(
  paletteIndices: Uint16Array,
  palette: readonly PaletteColor[],
  blocks: readonly BlockDefinition[],
  filter: BlockFilter = {},
): MaterialSummary {
  const eligible = filterBlocks(blocks, filter);
  const byColor = new Map<number, BlockDefinition>();
  for (const block of eligible) {
    if (!byColor.has(block.mapColorId)) byColor.set(block.mapColorId, block);
  }

  const counts = new Map<string, MaterialCount>();
  let unmappedPixels = 0;
  let missingSupportPixels = 0;
  for (const paletteIndex of paletteIndices) {
    if (paletteIndex === 0xffff) continue;
    const color = palette[paletteIndex];
    const block = color ? byColor.get(color.baseColorId) : undefined;
    if (!block) {
      unmappedPixels += 1;
      continue;
    }
    addMaterial(counts, block.id, block.name, false);
    if (block.requiresSupport) {
      const support = block.supportBlockId
        ? blocks.find((candidate) => candidate.id === block.supportBlockId)
        : undefined;
      if (!support) {
        missingSupportPixels += 1;
      } else {
        addMaterial(counts, support.id, support.name, true);
      }
    }
  }

  return {
    materials: [...counts.values()].sort(
      (left, right) =>
        right.count - left.count || left.name.localeCompare(right.name, "zh-CN"),
    ),
    unmappedPixels,
    missingSupportPixels,
  };
}

export function materialsToCsv(materials: readonly MaterialCount[]): string {
  const rows = [["方块 ID", "方块名称", "数量", "用途"]];
  for (const material of materials) {
    rows.push([
      material.id,
      material.name,
      String(material.count),
      material.isSupport ? "支撑方块" : "画面方块",
    ]);
  }
  return `\uFEFF${rows.map((row) => row.map(csvCell).join(",")).join("\r\n")}\r\n`;
}

function addMaterial(
  counts: Map<string, MaterialCount>,
  id: string,
  name: string,
  isSupport: boolean,
): void {
  const existing = counts.get(id);
  if (existing) {
    existing.count += 1;
    existing.isSupport ||= isSupport;
  } else {
    counts.set(id, { id, name, count: 1, isSupport });
  }
}

function csvCell(value: string): string {
  const safeValue = /^[\t\r\n ]*[=+\-@]/.test(value) ? `'${value}` : value;
  return `"${safeValue.replaceAll('"', '""')}"`;
}
