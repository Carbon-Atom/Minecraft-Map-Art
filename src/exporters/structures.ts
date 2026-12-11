import {
  encodeNbt,
  gzipBytes,
  type NbtCompound,
  type NbtTag,
} from "./nbt";

export interface StructureData {
  width: number;
  height: number;
  length: number;
  dataVersion: number;
  blockStates: readonly string[];
  paletteIndices: ArrayLike<number>;
  name?: string;
  author?: string;
  supportBlockId?: string;
  supportMask?: Uint8Array<ArrayBuffer>;
}

export const MAX_STRUCTURE_VOLUME = 4_194_304;

export function requiredBitWidth(paletteSize: number): number {
  if (
    !Number.isSafeInteger(paletteSize) ||
    paletteSize < 1 ||
    paletteSize > 0x80000000
  ) {
    throw new RangeError("palette 大小无效");
  }
  return Math.max(2, Math.ceil(Math.log2(paletteSize)));
}

export function packTightLongArray(
  indices: ArrayLike<number>,
  paletteSize: number,
): bigint[] {
  const bits = requiredBitWidth(paletteSize);
  const mask = (1n << BigInt(bits)) - 1n;
  const wordMask = (1n << 64n) - 1n;
  const wordCount = Math.ceil((indices.length * bits) / 64);
  if (!Number.isSafeInteger(wordCount) || wordCount > 2147483647) {
    throw new RangeError("BlockStates 数据过大");
  }
  const words = Array<bigint>(wordCount).fill(0n);
  for (let index = 0; index < indices.length; index += 1) {
    const value = indices[index];
    if (
      !Number.isSafeInteger(value) ||
      value < 0 ||
      value >= paletteSize ||
      BigInt(value) > mask
    ) {
      throw new RangeError(`palette 索引 ${index} 无效`);
    }
    const bitOffset = index * bits;
    const wordIndex = Math.floor(bitOffset / 64);
    const shift = bitOffset % 64;
    const shifted = BigInt(value) << BigInt(shift);
    words[wordIndex] |= shifted & wordMask;
    const spillBits = shift + bits - 64;
    if (spillBits > 0) {
      words[wordIndex + 1] |= BigInt(value) >> BigInt(bits - spillBits);
    }
  }
  return words;
}

export function unpackTightLongArray(
  words: readonly bigint[],
  itemCount: number,
  paletteSize: number,
): number[] {
  const bits = requiredBitWidth(paletteSize);
  const expectedLength = Math.ceil((itemCount * bits) / 64);
  if (
    !Number.isSafeInteger(itemCount) ||
    itemCount < 0 ||
    words.length !== expectedLength
  ) {
    throw new RangeError("BlockStates long 数组长度不匹配");
  }
  const mask = (1n << BigInt(bits)) - 1n;
  const result = new Array<number>(itemCount);
  for (let index = 0; index < itemCount; index += 1) {
    const bitOffset = index * bits;
    const wordIndex = Math.floor(bitOffset / 64);
    const shift = bitOffset % 64;
    let value = BigInt.asUintN(64, words[wordIndex]) >> BigInt(shift);
    const spillBits = shift + bits - 64;
    if (spillBits > 0) {
      value |= BigInt.asUintN(64, words[wordIndex + 1]) << BigInt(bits - spillBits);
    }
    const decoded = Number(value & mask);
    if (decoded >= paletteSize) {
      throw new RangeError(`BlockStates 中 palette 索引 ${index} 越界`);
    }
    result[index] = decoded;
  }
  return result;
}

export function encodeVarints(indices: ArrayLike<number>): Uint8Array {
  const bytes: number[] = [];
  for (let index = 0; index < indices.length; index += 1) {
    let value = indices[index];
    if (!Number.isSafeInteger(value) || value < 0 || value > 0x7fffffff) {
      throw new RangeError(`varint 索引 ${index} 无效`);
    }
    while (value >= 0x80) {
      bytes.push((value & 0x7f) | 0x80);
      value = Math.floor(value / 128);
    }
    bytes.push(value);
  }
  return Uint8Array.from(bytes);
}

export function decodeVarints(
  bytes: Uint8Array,
  expectedCount: number,
  paletteSize: number,
): number[] {
  if (
    !Number.isSafeInteger(expectedCount) ||
    expectedCount < 0 ||
    expectedCount > 2147483647 ||
    !Number.isSafeInteger(paletteSize) ||
    paletteSize < 1 ||
    paletteSize > 0x80000000
  ) {
    throw new RangeError("varint 解码参数无效");
  }
  const values = new Array<number>(expectedCount);
  let offset = 0;
  for (let index = 0; index < expectedCount; index += 1) {
    let value = 0;
    let shift = 0;
    let complete = false;
    for (let byteIndex = 0; byteIndex < 5; byteIndex += 1) {
      if (offset >= bytes.length) throw new RangeError("varint 数据被截断");
      const byte = bytes[offset++];
      if (byteIndex === 4 && (byte & 0xf8) !== 0) {
        throw new RangeError("varint 超出 32 位范围");
      }
      value += (byte & 0x7f) * 2 ** shift;
      if ((byte & 0x80) === 0) {
        if (byteIndex > 0 && byte === 0) {
          throw new RangeError("varint 编码非规范");
        }
        complete = true;
        break;
      }
      shift += 7;
    }
    if (!complete) throw new RangeError("varint continuation 超过 5 字节");
    if (value >= paletteSize) {
      throw new RangeError(`varint palette 索引 ${index} 越界`);
    }
    values[index] = value;
  }
  if (offset !== bytes.length) throw new RangeError("varint 数据包含多余字节");
  return values;
}

export function buildLitematicNbt(data: StructureData): NbtCompound {
  const checked = validateStructure(data);
  const palette = checked.blockStates.map(blockStateToLitematicTag);
  const packed = packTightLongArray(checked.paletteIndices, palette.length);
  const totalBlocks = countNonAirBlocks(checked);
  const metadata: Record<string, NbtTag> = {
    Name: stringTag(data.name ?? "Minecraft Map Art"),
    Author: stringTag(data.author ?? ""),
    SchematicVersion: intTag(4),
    McDataVersion: intTag(data.dataVersion),
    TimeCreated: longTag(BigInt(Date.now())),
    EnclosingSize: vectorTag(data.width, data.height, data.length),
    RegionCount: intTag(1),
    TotalVolume: longTag(BigInt(checked.volume)),
    TotalBlocks: longTag(BigInt(totalBlocks)),
  };
  const region: Record<string, NbtTag> = {
    DataVersion: intTag(data.dataVersion),
    BlockStatePalette: listTag("compound", palette),
    BlockStates: { type: "longArray", value: packed },
    Position: vectorTag(0, 0, 0),
    Size: vectorTag(data.width, data.height, data.length),
  };
  return compoundTag({
    Version: intTag(4),
    MinecraftDataVersion: intTag(data.dataVersion),
    Metadata: compoundTag(metadata),
    Regions: compoundTag({ MapArt: compoundTag(region) }),
  });
}

export function buildSpongeSchematicNbt(data: StructureData): NbtCompound {
  const checked = validateStructure(data);
  if (checked.width > 65535 || checked.height > 65535 || checked.length > 65535) {
    throw new RangeError("Sponge schematic 尺寸不能超过 65535");
  }
  const palette: Record<string, NbtTag> = {};
  checked.blockStates.forEach((state, index) => {
    palette[state] = intTag(index);
  });
  const blocks = compoundTag({
    Palette: compoundTag(palette),
    Data: { type: "byteArray", value: encodeVarints(checked.paletteIndices) },
  });
  const schematic: Record<string, NbtTag> = {
    Version: intTag(3),
    DataVersion: intTag(data.dataVersion),
    Width: unsignedShortTag(checked.width),
    Height: unsignedShortTag(checked.height),
    Length: unsignedShortTag(checked.length),
    Offset: { type: "intArray", value: new Int32Array([0, 0, 0]) },
    Blocks: blocks,
  };
  if (data.name || data.author) {
    const metadata: Record<string, NbtTag> = {};
    if (data.name) metadata.Name = stringTag(data.name);
    if (data.author) metadata.Author = stringTag(data.author);
    schematic.Metadata = compoundTag(metadata);
  }
  return compoundTag({ Schematic: compoundTag(schematic) });
}

export async function exportLitematic(data: StructureData): Promise<Uint8Array> {
  return gzipBytes(encodeNbt("", buildLitematicNbt(data)));
}

export async function exportSpongeSchematic(
  data: StructureData,
): Promise<Uint8Array> {
  return gzipBytes(encodeNbt("", buildSpongeSchematicNbt(data)));
}

function validateStructure(data: StructureData) {
  const volume = validateDimensions(data.width, data.height, data.length);
  if (
    volume > MAX_STRUCTURE_VOLUME ||
    data.paletteIndices.length !== volume ||
    !Number.isSafeInteger(data.dataVersion) ||
    data.dataVersion < 0 ||
    data.dataVersion > 2147483647
  ) {
    throw new RangeError("结构尺寸、DataVersion 或方块数量无效");
  }
  if (data.blockStates.length < 1) throw new RangeError("结构 palette 不能为空");
  const blockStates = data.blockStates.map(canonicalBlockState);
  if (new Set(blockStates).size !== blockStates.length) {
    throw new RangeError("结构 palette 不能包含重复方块状态");
  }
  for (let index = 0; index < data.paletteIndices.length; index += 1) {
    const paletteIndex = data.paletteIndices[index];
    if (
      !Number.isSafeInteger(paletteIndex) ||
      paletteIndex < 0 ||
      paletteIndex >= blockStates.length
    ) {
      throw new RangeError(`palette 索引 ${index} 无效`);
    }
  }
  return { ...data, blockStates, volume };
}

function validateDimensions(width: number, height: number, length: number): number {
  if (
    !Number.isSafeInteger(width) ||
    !Number.isSafeInteger(height) ||
    !Number.isSafeInteger(length) ||
    width < 1 ||
    height < 1 ||
    length < 1
  ) {
    throw new RangeError("结构尺寸必须是正整数");
  }
  const volume = width * height * length;
  if (!Number.isSafeInteger(volume)) throw new RangeError("结构体积超出安全范围");
  return volume;
}

function canonicalBlockState(state: string): string {
  const match = /^([a-z0-9_.-]+:[a-z0-9_./-]+)(?:\[(.*)\])?$/.exec(state);
  if (!match) throw new RangeError(`方块状态格式无效：${state}`);
  const properties = match[2];
  if (properties === undefined) return match[1];
  if (properties.length === 0) throw new RangeError(`方块状态属性为空：${state}`);
  const entries = properties.split(",").map((property) => {
    const pair = /^([a-z0-9_.-]+)=([a-z0-9_.-]+)$/.exec(property);
    if (!pair) throw new RangeError(`方块状态属性无效：${property}`);
    return [pair[1], pair[2]] as const;
  });
  if (new Set(entries.map(([key]) => key)).size !== entries.length) {
    throw new RangeError(`方块状态属性重复：${state}`);
  }
  entries.sort(([left], [right]) => left.localeCompare(right));
  return `${match[1]}[${entries.map(([key, value]) => `${key}=${value}`).join(",")}]`;
}

function blockStateToLitematicTag(state: string): NbtCompound {
  const canonical = canonicalBlockState(state);
  const bracket = canonical.indexOf("[");
  const name = bracket < 0 ? canonical : canonical.slice(0, bracket);
  const properties: Record<string, NbtTag> = {};
  if (bracket >= 0) {
    for (const property of canonical.slice(bracket + 1, -1).split(",")) {
      const [key, value] = property.split("=");
      properties[key] = stringTag(value);
    }
  }
  return compoundTag({
    Name: stringTag(name),
    ...(Object.keys(properties).length > 0
      ? { Properties: compoundTag(properties) }
      : {}),
  });
}

function countNonAirBlocks(data: StructureData): number {
  const airStates = new Set([
    "minecraft:air",
    "minecraft:cave_air",
    "minecraft:void_air",
  ]);
  const airIndices = new Set(
    data.blockStates
      .map((state, index) => (airStates.has(state) ? index : -1))
      .filter((index) => index >= 0),
  );
  if (airIndices.size === 0) return data.paletteIndices.length;
  let count = 0;
  for (let offset = 0; offset < data.paletteIndices.length; offset += 1) {
    const index = data.paletteIndices[offset];
    if (!airIndices.has(index)) count += 1;
  }
  return count;
}

function vectorTag(x: number, y: number, z: number): NbtCompound {
  return compoundTag({ x: intTag(x), y: intTag(y), z: intTag(z) });
}

function compoundTag(value: Readonly<Record<string, NbtTag>>): NbtCompound {
  return { type: "compound", value };
}

function listTag(
  elementType: "compound",
  value: readonly NbtTag[],
): NbtTag {
  return { type: "list", elementType, value };
}

function stringTag(value: string): NbtTag {
  return { type: "string", value };
}

function intTag(value: number): NbtTag {
  return { type: "int", value };
}

function longTag(value: bigint): NbtTag {
  return { type: "long", value };
}

function unsignedShortTag(value: number): NbtTag {
  return { type: "short", value: (value << 16) >> 16 };
}
