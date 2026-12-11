import { describe, expect, it } from "vitest";
import { encodeNbt, gzipBytes, type NbtCompound, type NbtTag } from "./nbt";
import {
  buildLitematicNbt,
  buildSpongeSchematicNbt,
  decodeVarints,
  encodeVarints,
  exportLitematic,
  exportSpongeSchematic,
  packTightLongArray,
  requiredBitWidth,
  unpackTightLongArray,
  type StructureData,
} from "./structures";

const sample: StructureData = {
  width: 3,
  height: 2,
  length: 1,
  dataVersion: 5023,
  blockStates: ["minecraft:air", "minecraft:oak_planks[axis=y]"],
  paletteIndices: new Uint8Array([0, 1, 0, 1, 1, 0]),
};

describe("NBT encoding", () => {
  it("compresses large payloads while consuming the stream to avoid backpressure deadlocks", async () => {
    const bytes = new Uint8Array(1024 * 1024);
    let value = 0x12345678;
    for (let index = 0; index < bytes.length; index += 1) {
      value ^= value << 13;
      value ^= value >>> 17;
      value ^= value << 5;
      bytes[index] = value & 0xff;
    }

    const compressed = await gzipBytes(bytes);
    const compressedCopy = new ArrayBuffer(compressed.byteLength);
    new Uint8Array(compressedCopy).set(compressed);
    const decompressed = await new Response(
      new Blob([compressedCopy]).stream().pipeThrough(new DecompressionStream("gzip")),
    ).arrayBuffer();

    expect(new Uint8Array(decompressed)).toEqual(bytes);
  }, 15_000);

  it("writes big-endian named tags and compound terminators", () => {
    const root: NbtCompound = {
      type: "compound",
      value: { enabled: { type: "byte", value: 1 } },
    };
    expect([...encodeNbt("", root)]).toEqual([
      10, 0, 0, 1, 0, 7, 101, 110, 97, 98, 108, 101, 100, 1, 0,
    ]);
  });

  it("writes unsigned Modified UTF-8 string byte lengths beyond signed-short range", () => {
    const root: NbtCompound = {
      type: "compound",
      value: { text: { type: "string", value: "x".repeat(40000) } },
    };
    const encoded = encodeNbt("", root);
    expect(encoded[0]).toBe(10);
    expect(encoded[10]).toBe(0x9c);
    expect(encoded[11]).toBe(0x40);
  });

  it("encodes NUL and supplementary characters as Modified UTF-8", () => {
    const value = "\0地😀";
    const root: NbtCompound = {
      type: "compound",
      value: { text: { type: "string", value } },
    };
    const encoded = encodeNbt("", root);
    const textTagOffset = 1 + 2 + 0 + 1 + 2 + 4;
    expect([...encoded.slice(textTagOffset)]).toEqual([
      0, 11,
      0xc0, 0x80,
      0xe5, 0x9c, 0xb0,
      0xed, 0xa0, 0xbd,
      0xed, 0xb8, 0x80,
      0,
    ]);

    const reader = new TestNbtReader(encoded);
    expect((reader.readRoot().root.value.text as Extract<NbtTag, { type: "string" }>).value)
      .toBe(value);
  });
});

describe("tight Litematic long packing", () => {
  it.each([
    [2, 2],
    [3, 2],
    [5, 3],
    [17, 5],
    [65, 7],
  ])("round-trips palette size %i at %i bits across long boundaries", (paletteSize, bits) => {
    expect(requiredBitWidth(paletteSize)).toBe(bits);
    const indices = Array.from({ length: 193 }, (_, index) => index % paletteSize);
    const packed = packTightLongArray(indices, paletteSize);
    expect(unpackTightLongArray(packed, indices.length, paletteSize)).toEqual(indices);
    expect(packed.length).toBe(Math.ceil((indices.length * bits) / 64));
  });

  it("keeps every packed word within 64 bits for a 128x128 six-bit map palette", () => {
    const paletteSize = 60;
    const indices = Array.from({ length: 128 * 128 }, (_, index) => index % paletteSize);
    const packed = packTightLongArray(indices, paletteSize);
    const maxUnsignedLong = (1n << 64n) - 1n;

    expect(packed.every((word) => word >= 0n && word <= maxUnsignedLong)).toBe(true);
    expect(unpackTightLongArray(packed, indices.length, paletteSize)).toEqual(indices);
    expect(() =>
      encodeNbt("", {
        type: "compound",
        value: { packed: { type: "longArray", value: packed } },
      }),
    ).not.toThrow();
  });

  it("rejects indices outside the palette", () => {
    expect(() => packTightLongArray([2], 2)).toThrow("palette 索引");
  });
});

describe("Sponge v3 varints", () => {
  it("round-trips 0, 127, 128 and the largest signed 32-bit palette index", () => {
    const values = [0, 127, 128, 0x7fffffff];
    expect(decodeVarints(encodeVarints(values), values.length, 0x80000000)).toEqual(
      values,
    );
    expect([...encodeVarints([127, 128])]).toEqual([127, 128, 1]);
  });

  it.each([
    [new Uint8Array([0x80]), 1, 2, "截断"],
    [new Uint8Array([0x80, 0x80, 0x80, 0x80, 0x80]), 1, 2, "32 位"],
    [new Uint8Array([2]), 1, 2, "越界"],
    [new Uint8Array([0, 0]), 1, 2, "多余"],
  ])("rejects malformed or out-of-range varint streams", (bytes, count, paletteSize, message) => {
    expect(() => decodeVarints(bytes, count, paletteSize)).toThrow(message);
  });
});

describe("schematic NBT structures", () => {
  it("builds Litematic palette properties and versioned region fields", () => {
    const root = buildLitematicNbt(sample);
    expect(root.value.Version).toEqual({ type: "int", value: 4 });
    expect(root.value.MinecraftDataVersion).toEqual({ type: "int", value: 5023 });
    const metadata = root.value.Metadata as NbtCompound;
    expect(metadata.value.McDataVersion).toEqual({ type: "int", value: 5023 });
    const regions = root.value.Regions as NbtCompound;
    const region = regions.value.MapArt as NbtCompound;
    expect(region.value.DataVersion).toEqual({ type: "int", value: 5023 });
    expect(region.value.BlockStatePalette).toMatchObject({
      type: "list",
      elementType: "compound",
    });
    expect(region.value.BlockStates?.type).toBe("longArray");
    const palette = (region.value.BlockStatePalette as Extract<NbtTag, { type: "list" }>).value;
    expect(palette[1]).toMatchObject({
      type: "compound",
      value: {
        Name: { type: "string", value: "minecraft:oak_planks" },
        Properties: {
          type: "compound",
          value: { axis: { type: "string", value: "y" } },
        },
      },
    });
  });

  it("builds Sponge v3 dimensions, palette and varint block data", () => {
    const root = buildSpongeSchematicNbt(sample);
    const schematic = root.value.Schematic as NbtCompound;
    const blocks = schematic.value.Blocks as NbtCompound;
    expect(schematic.value.Version).toEqual({ type: "int", value: 3 });
    expect(schematic.value.Width).toEqual({ type: "short", value: 3 });
    expect(schematic.value.Height).toEqual({ type: "short", value: 2 });
    expect(blocks.value.Palette).toMatchObject({
      type: "compound",
      value: {
        "minecraft:air": { type: "int", value: 0 },
        "minecraft:oak_planks[axis=y]": { type: "int", value: 1 },
      },
    });
    expect(blocks.value.Data).toEqual({
      type: "byteArray",
      value: new Uint8Array([0, 1, 0, 1, 1, 0]),
    });
  });

  it("writes Sponge unsigned-short dimensions as their 16-bit NBT representation", () => {
    const root = buildSpongeSchematicNbt({
      width: 40000,
      height: 1,
      length: 1,
      dataVersion: 5023,
      blockStates: ["minecraft:air"],
      paletteIndices: new Uint8Array(40000),
    });
    const schematic = root.value.Schematic as NbtCompound;
    expect(schematic.value.Width).toEqual({ type: "short", value: -25536 });
  });

  it("rejects invalid blockstates and palette references", () => {
    expect(() =>
      buildSpongeSchematicNbt({
        ...sample,
        blockStates: ["not a blockstate"],
      }),
    ).toThrow("格式无效");
    expect(() =>
      buildSpongeSchematicNbt({
        ...sample,
        paletteIndices: new Uint8Array([0, 1, 0, 1, 1, 2]),
      }),
    ).toThrow("palette 索引");
  });

  it("counts all vanilla air blockstates as empty in Litematic metadata", () => {
    const root = buildLitematicNbt({
      width: 4,
      height: 1,
      length: 1,
      dataVersion: 5023,
      blockStates: [
        "minecraft:air",
        "minecraft:cave_air",
        "minecraft:void_air",
        "minecraft:stone",
      ],
      paletteIndices: new Uint8Array([0, 1, 2, 3]),
    });
    const metadata = root.value.Metadata as NbtCompound;
    expect(metadata.value.TotalBlocks).toEqual({ type: "long", value: 1n });
  });

  it("rejects a DataVersion that cannot be represented by NBT Int", () => {
    expect(() =>
      buildSpongeSchematicNbt({
        ...sample,
        dataVersion: 0x80000000,
      }),
    ).toThrow("DataVersion");
  });

  it("rejects oversized structures before allocating encoded arrays", () => {
    expect(() =>
      buildSpongeSchematicNbt({
        width: 2049,
        height: 2048,
        length: 1,
        dataVersion: 5023,
        blockStates: ["minecraft:air"],
        paletteIndices: { length: 2049 * 2048 },
      }),
    ).toThrow("结构尺寸");
  });

  it("produces gzip-wrapped NBT for Litematic downloads", async () => {
    const file = await exportLitematic(sample);
    const { rootName, root } = await decompressNbt(file);
    expect(rootName).toBe("");
    const regions = (root.value as Record<string, NbtTag>).Regions as NbtCompound;
    const region = regions.value.MapArt as NbtCompound;
    const blockStates = region.value.BlockStates as Extract<NbtTag, { type: "longArray" }>;
    expect(
      unpackTightLongArray(blockStates.value, sample.paletteIndices.length, 2),
    ).toEqual(Array.from(sample.paletteIndices));
  });

  it("exports a 128x128 Litematic with the application's 60-state palette", async () => {
    const data: StructureData = {
      width: 128,
      height: 1,
      length: 128,
      dataVersion: 4325,
      blockStates: [
        "minecraft:air",
        ...Array.from({ length: 59 }, (_, index) => `minecraft:test_block_${index}`),
      ],
      paletteIndices: Uint8Array.from(
        { length: 128 * 128 },
        (_, index) => index % 60,
      ),
    };

    const file = await exportLitematic(data);
    expect(file[0]).toBe(0x1f);
    expect(file[1]).toBe(0x8b);
  });

  it("writes Sponge downloads with their expected root/layout fields", async () => {
    const sponge = await exportSpongeSchematic(sample);
    const spongeDecoded = await decompressNbt(sponge);
    const schematic = (spongeDecoded.root.value as Record<string, NbtTag>)
      .Schematic as NbtCompound;
    const blocks = schematic.value.Blocks as NbtCompound;
    const data = blocks.value.Data as Extract<NbtTag, { type: "byteArray" }>;
    expect(spongeDecoded.rootName).toBe("");
    expect(decodeVarints(data.value, sample.paletteIndices.length, 2)).toEqual(
      Array.from(sample.paletteIndices),
    );

  });
});

async function decompressNbt(file: Uint8Array): Promise<{
  rootName: string;
  root: NbtCompound;
}> {
  expect([...file.slice(0, 2)]).toEqual([0x1f, 0x8b]);
  const fileBuffer = new ArrayBuffer(file.byteLength);
  new Uint8Array(fileBuffer).set(file);
  const stream = new Blob([fileBuffer]).stream().pipeThrough(
    new DecompressionStream("gzip"),
  );
  const bytes = new Uint8Array(await new Response(stream).arrayBuffer());
  const reader = new TestNbtReader(bytes);
  return reader.readRoot();
}

class TestNbtReader {
  private offset = 0;
  private readonly view: DataView;

  constructor(private readonly bytes: Uint8Array) {
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  }

  readRoot(): { rootName: string; root: NbtCompound } {
    if (this.readByte() !== 10) throw new Error("NBT root must be a compound");
    const rootName = this.readString();
    return {
      rootName,
      root: { type: "compound", value: this.readCompound() },
    };
  }

  private readCompound(): Record<string, NbtTag> {
    const result: Record<string, NbtTag> = {};
    for (;;) {
      const typeId = this.readByte();
      if (typeId === 0) return result;
      const name = this.readString();
      result[name] = this.readPayload(typeId);
    }
  }

  private readPayload(typeId: number): NbtTag {
    switch (typeId) {
      case 1:
        return { type: "byte", value: this.readByte() << 24 >> 24 };
      case 2:
        return { type: "short", value: this.readShort() };
      case 3:
        return { type: "int", value: this.readInt() };
      case 4:
        return { type: "long", value: this.readLong() };
      case 5:
        return { type: "float", value: this.readFloat() };
      case 6:
        return { type: "double", value: this.readDouble() };
      case 7:
        return { type: "byteArray", value: this.readBytes(this.readInt()) };
      case 8:
        return { type: "string", value: this.readString() };
      case 9: {
        const elementId = this.readByte();
        const count = this.readInt();
        const elementType = typeName(elementId);
        const value = Array.from({ length: count }, () =>
          this.readPayload(elementId),
        );
        return { type: "list", elementType, value };
      }
      case 10:
        return { type: "compound", value: this.readCompound() };
      case 11: {
        const count = this.readInt();
        const value = new Int32Array(count);
        for (let index = 0; index < count; index += 1) {
          value[index] = this.readInt();
        }
        return { type: "intArray", value };
      }
      case 12: {
        const count = this.readInt();
        const value = new Array<bigint>(count);
        for (let index = 0; index < count; index += 1) {
          value[index] = this.readLong();
        }
        return { type: "longArray", value };
      }
      default:
        throw new Error(`Unknown NBT tag id ${typeId}`);
    }
  }

  private readByte(): number {
    return this.view.getUint8(this.offset++);
  }

  private readShort(): number {
    const value = this.view.getInt16(this.offset, false);
    this.offset += 2;
    return value;
  }

  private readInt(): number {
    const value = this.view.getInt32(this.offset, false);
    this.offset += 4;
    return value;
  }

  private readLong(): bigint {
    const value = this.view.getBigInt64(this.offset, false);
    this.offset += 8;
    return value;
  }

  private readFloat(): number {
    const value = this.view.getFloat32(this.offset, false);
    this.offset += 4;
    return value;
  }

  private readDouble(): number {
    const value = this.view.getFloat64(this.offset, false);
    this.offset += 8;
    return value;
  }

  private readString(): string {
    const length = this.view.getUint16(this.offset, false);
    this.offset += 2;
    const bytes = this.readBytes(length);
    const codeUnits: number[] = [];
    for (let index = 0; index < bytes.length;) {
      const first = bytes[index++];
      if (first >= 0x01 && first <= 0x7f) {
        codeUnits.push(first);
      } else if ((first & 0xe0) === 0xc0) {
        const second = bytes[index++];
        if (second === undefined || (second & 0xc0) !== 0x80) {
          throw new RangeError("Malformed Modified UTF-8");
        }
        codeUnits.push(((first & 0x1f) << 6) | (second & 0x3f));
      } else if ((first & 0xf0) === 0xe0) {
        const second = bytes[index++];
        const third = bytes[index++];
        if (
          second === undefined ||
          third === undefined ||
          (second & 0xc0) !== 0x80 ||
          (third & 0xc0) !== 0x80
        ) {
          throw new RangeError("Malformed Modified UTF-8");
        }
        codeUnits.push(
          ((first & 0x0f) << 12) |
            ((second & 0x3f) << 6) |
            (third & 0x3f),
        );
      } else {
        throw new RangeError("Malformed Modified UTF-8");
      }
    }
    return String.fromCharCode(...codeUnits);
  }

  private readBytes(length: number): Uint8Array {
    if (length < 0 || this.offset + length > this.bytes.length) {
      throw new RangeError("NBT test input truncated");
    }
    const value = this.bytes.slice(this.offset, this.offset + length);
    this.offset += length;
    return value;
  }
}

function typeName(typeId: number): NbtTag["type"] | "end" {
  return (
    [
      "end",
      "byte",
      "short",
      "int",
      "long",
      "float",
      "double",
      "byteArray",
      "string",
      "list",
      "compound",
      "intArray",
      "longArray",
    ][typeId] as NbtTag["type"] | "end" | undefined
  ) ?? "end";
}
