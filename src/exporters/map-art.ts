import type { PaletteColor } from "../core/colors";
import type {
  BlockDefinition,
  MaterialCount,
  MaterialSummary,
} from "../core/materials";
import type { StructureData } from "./structures";
import { MAX_STRUCTURE_VOLUME } from "./structures";

export interface MapArtStructureInput {
  width: number;
  height: number;
  mode: "2d" | "3d";
  paletteIndices: ArrayLike<number>;
  palette: readonly PaletteColor[];
  blocks: readonly BlockDefinition[];
  blockSelections?: Readonly<Record<number, string>>;
  supportBlockId?: string;
  mapScaleLevel?: number;
  dataVersion: number;
  heights?: ArrayLike<number>;
  name?: string;
}

export interface StructureDimensions {
  width: number;
  height: number;
  length: number;
  volume: number;
  minimumSurfaceY: number;
}

const AIR = "minecraft:air";
export function getMapArtStructureDimensions(
  input: MapArtStructureInput,
): StructureDimensions {
  if (
    !Number.isSafeInteger(input.width) ||
    !Number.isSafeInteger(input.height) ||
    input.width < 1 ||
    input.height < 1 ||
    input.paletteIndices.length !== input.width * input.height
  ) {
    throw new RangeError("预览尺寸与颜色索引数量不一致");
  }
  const mapScaleLevel = input.mapScaleLevel ?? 0;
  if (!Number.isSafeInteger(mapScaleLevel) || mapScaleLevel < 0 || mapScaleLevel > 4) {
    throw new RangeError("地图缩放等级必须为 0 到 4");
  }
  const blocksPerMapPixel = 2 ** mapScaleLevel;
  if (input.mode === "3d" && input.heights?.length !== input.paletteIndices.length) {
    throw new RangeError("3D 预览缺少匹配的高度图");
  }

  const blockByColor = getSelectedBlocks(input);
  let minimumSurfaceY = Number.POSITIVE_INFINITY;
  let maximumSurfaceY = Number.NEGATIVE_INFINITY;
  let needsSupport = false;
  for (let index = 0; index < input.paletteIndices.length; index += 1) {
    if (input.paletteIndices[index] === 0xffff) continue;
    const color = input.palette[input.paletteIndices[index]];
    if (!color) throw new RangeError(`预览 palette 索引 ${input.paletteIndices[index]} 无效`);
    const block = blockByColor.get(color.baseColorId);
    if (!block) throw new RangeError(`缺少地图色 ${color.baseColorId} 的方块映射`);
    needsSupport ||= block.gravity;
    const surfaceY = input.mode === "3d" ? input.heights![index] : 0;
    if (!Number.isSafeInteger(surfaceY)) {
      throw new RangeError(`像素 ${index} 的高度无效`);
    }
    minimumSurfaceY = Math.min(minimumSurfaceY, surfaceY);
    maximumSurfaceY = Math.max(maximumSurfaceY, surfaceY);
  }
  if (!Number.isFinite(minimumSurfaceY)) {
    throw new RangeError("预览中没有可建造的非透明像素");
  }
  if (needsSupport) validateSupportBlock(input.blocks, input.supportBlockId);
  const structureHeight =
    maximumSurfaceY - minimumSurfaceY + 1 + Number(needsSupport);
  const width = input.width * blocksPerMapPixel;
  const length = input.height * blocksPerMapPixel;
  const volume = width * structureHeight * length;
  if (!Number.isSafeInteger(volume) || volume > MAX_STRUCTURE_VOLUME) {
    throw new RangeError(
      `结构体积 ${volume.toLocaleString("zh-CN")} 超过当前安全上限 ${MAX_STRUCTURE_VOLUME.toLocaleString("zh-CN")}`,
    );
  }
  return {
    width,
    height: structureHeight,
    length,
    volume,
    minimumSurfaceY,
  };
}

export function buildMapArtStructure(input: MapArtStructureInput): StructureData {
  const dimensions = getMapArtStructureDimensions(input);
  const blockByColor = getSelectedBlocks(input);
  let hasGravity = false;
  for (let offset = 0; offset < input.paletteIndices.length; offset += 1) {
    const paletteIndex = input.paletteIndices[offset];
    if (paletteIndex === 0xffff) continue;
    const color = input.palette[paletteIndex];
    if (color && blockByColor.get(color.baseColorId)?.gravity) {
      hasGravity = true;
      break;
    }
  }
  const supportBlockId = hasGravity ? validateSupportBlock(input.blocks, input.supportBlockId).id : undefined;
  const blockStates = [AIR];
  const paletteIndexByState = new Map<string, number>([
    [AIR, 0],
  ]);
  if (supportBlockId) {
    paletteIndexByState.set(supportBlockId, blockStates.length);
    blockStates.push(supportBlockId);
  }
  for (let pixel = 0; pixel < input.paletteIndices.length; pixel += 1) {
    const index = input.paletteIndices[pixel];
    if (index === 0xffff) continue;
    const color = input.palette[index];
    if (!color) throw new RangeError(`预览 palette 索引 ${index} 无效`);
    const block = blockByColor.get(color.baseColorId);
    if (!block) throw new RangeError(`缺少地图色 ${color.baseColorId} 的方块映射`);
    if (!paletteIndexByState.has(block.id)) {
      paletteIndexByState.set(block.id, blockStates.length);
      blockStates.push(block.id);
    }
  }

  const paletteIndices = new Uint16Array(dimensions.volume);
  const supportMask = hasGravity ? new Uint8Array(dimensions.volume) : undefined;
  const planeSize = dimensions.width * dimensions.length;
  const blocksPerMapPixel = 2 ** (input.mapScaleLevel ?? 0);
  for (let z = 0; z < input.height; z += 1) {
    for (let x = 0; x < input.width; x += 1) {
      const pixelOffset = z * input.width + x;
      const colorIndex = input.paletteIndices[pixelOffset];
      if (colorIndex === 0xffff) continue;
      const color = input.palette[colorIndex];
      const block = color ? blockByColor.get(color.baseColorId) : undefined;
      if (!block) throw new RangeError(`像素 ${pixelOffset} 没有可用方块映射`);
      const topY = (input.mode === "3d"
        ? input.heights![pixelOffset] - dimensions.minimumSurfaceY
        : 0) + Number(hasGravity);
      const blockPaletteIndex = paletteIndexByState.get(block.id);
      if (blockPaletteIndex === undefined) {
        throw new Error(`内部错误：未登记方块状态 ${block.id}`);
      }
      for (let dz = 0; dz < blocksPerMapPixel; dz += 1) {
        for (let dx = 0; dx < blocksPerMapPixel; dx += 1) {
          const outputX = x * blocksPerMapPixel + dx;
          const outputZ = z * blocksPerMapPixel + dz;
          const outputOffset = outputZ * dimensions.width + outputX;
          if (block.gravity) {
            const supportIndex = paletteIndexByState.get(supportBlockId!);
            if (supportIndex === undefined) {
              throw new Error("内部错误：未登记支撑方块");
            }
            const supportOffset =
              (topY - 1) * planeSize + outputOffset;
            paletteIndices[supportOffset] = supportIndex;
            supportMask![supportOffset] = 1;
          }
          paletteIndices[topY * planeSize + outputOffset] =
            blockPaletteIndex;
        }
      }
    }
  }

  return {
    width: dimensions.width,
    height: dimensions.height,
    length: dimensions.length,
    dataVersion: input.dataVersion,
    blockStates,
    paletteIndices,
    name: input.name,
    supportBlockId,
    supportMask,
  };
}

export function countStructureMaterials(
  structure: StructureData,
  blocks: readonly BlockDefinition[],
): MaterialSummary {
  const names = new Map(blocks.map((block) => [block.id, block.name]));
  if (structure.supportBlockId) {
    const supportName = names.get(structure.supportBlockId);
    if (!supportName) {
      throw new RangeError(`结构中存在未登记的支撑材料：${structure.supportBlockId}`);
    }
  }
  const counts = new Map<string, MaterialCount>();
  for (
    let offset = 0;
    offset < structure.paletteIndices.length;
    offset += 1
  ) {
    const paletteIndex = structure.paletteIndices[offset];
    const state = structure.blockStates[paletteIndex];
    if (state === AIR) continue;
    if (!state || !names.has(state)) {
      throw new RangeError(`结构中存在未登记的材料状态：${state ?? paletteIndex}`);
    }
    const isSupport = structure.supportMask?.[offset] === 1;
    const key = `${state}:${Number(isSupport)}`;
    const material = counts.get(key);
    if (material) {
      material.count += 1;
    } else {
      counts.set(key, {
        id: state,
        name: names.get(state)!,
        count: 1,
        isSupport,
      });
    }
  }
  return {
    materials: [...counts.values()].sort((left, right) =>
      right.count - left.count || left.name.localeCompare(right.name, "zh-CN"),
    ),
    unmappedPixels: 0,
    missingSupportPixels: 0,
  };
}

function getSelectedBlocks(
  input: MapArtStructureInput,
): Map<number, BlockDefinition> {
  const byColor = new Map<number, BlockDefinition[]>();
  for (const block of input.blocks) {
    const candidates = byColor.get(block.mapColorId) ?? [];
    candidates.push(block);
    byColor.set(block.mapColorId, candidates);
  }
  const selected = new Map<number, BlockDefinition>();
  for (const [mapColorId, candidates] of byColor) {
    const selectedId = input.blockSelections?.[mapColorId];
    const block = selectedId
      ? candidates.find((candidate) => candidate.id === selectedId)
      : candidates[0];
    if (block) selected.set(mapColorId, block);
  }
  return selected;
}

function validateSupportBlock(
  blocks: readonly BlockDefinition[],
  supportBlockId?: string,
): BlockDefinition {
  const support = blocks.find((block) => block.id === supportBlockId);
  if (!support || support.gravity || support.transparent || support.requiresSupport) {
    throw new RangeError("请选择可用的非重力实心支撑方块");
  }
  return support;
}
