export type NbtType =
  | "byte"
  | "short"
  | "int"
  | "long"
  | "float"
  | "double"
  | "byteArray"
  | "string"
  | "list"
  | "compound"
  | "intArray"
  | "longArray";

export type NbtTag =
  | { type: "byte"; value: number }
  | { type: "short"; value: number }
  | { type: "int"; value: number }
  | { type: "long"; value: bigint }
  | { type: "float"; value: number }
  | { type: "double"; value: number }
  | { type: "byteArray"; value: Uint8Array }
  | { type: "string"; value: string }
  | { type: "list"; elementType: NbtType | "end"; value: readonly NbtTag[] }
  | { type: "compound"; value: Readonly<Record<string, NbtTag>> }
  | { type: "intArray"; value: Int32Array }
  | { type: "longArray"; value: readonly bigint[] };

export type NbtCompound = Extract<NbtTag, { type: "compound" }>;

const TYPE_IDS: Record<NbtType, number> = {
  byte: 1,
  short: 2,
  int: 3,
  long: 4,
  float: 5,
  double: 6,
  byteArray: 7,
  string: 8,
  list: 9,
  compound: 10,
  intArray: 11,
  longArray: 12,
};

class NbtWriter {
  private buffer = new Uint8Array(1024);
  private position = 0;

  writeByte(value: number): void {
    this.ensure(1);
    this.buffer[this.position] = value & 0xff;
    this.position += 1;
  }

  writeShort(value: number): void {
    if (!Number.isInteger(value) || value < -32768 || value > 32767) {
      throw new RangeError("NBT Short 超出有符号 16 位范围");
    }
    this.ensure(2);
    new DataView(this.buffer.buffer).setInt16(this.position, value, false);
    this.position += 2;
  }

  writeUnsignedShort(value: number): void {
    if (!Number.isInteger(value) || value < 0 || value > 65535) {
      throw new RangeError("NBT unsigned Short 超出范围");
    }
    this.ensure(2);
    new DataView(this.buffer.buffer).setUint16(this.position, value, false);
    this.position += 2;
  }

  writeInt(value: number): void {
    if (!Number.isSafeInteger(value) || value < -2147483648 || value > 2147483647) {
      throw new RangeError("NBT Int 超出有符号 32 位范围");
    }
    this.ensure(4);
    new DataView(this.buffer.buffer).setInt32(this.position, value, false);
    this.position += 4;
  }

  writeLong(value: bigint): void {
    const min = -(1n << 63n);
    const max = (1n << 63n) - 1n;
    if (value < min || value > max) {
      throw new RangeError("NBT Long 超出有符号 64 位范围");
    }
    this.writeLongBits(value);
  }

  private writeLongBits(value: bigint): void {
    this.ensure(8);
    new DataView(this.buffer.buffer).setBigInt64(
      this.position,
      BigInt.asIntN(64, value),
      false,
    );
    this.position += 8;
  }

  writeFloat(value: number): void {
    if (!Number.isFinite(value)) throw new RangeError("NBT Float 必须是有限数");
    this.ensure(4);
    new DataView(this.buffer.buffer).setFloat32(this.position, value, false);
    this.position += 4;
  }

  writeDouble(value: number): void {
    if (!Number.isFinite(value)) throw new RangeError("NBT Double 必须是有限数");
    this.ensure(8);
    new DataView(this.buffer.buffer).setFloat64(this.position, value, false);
    this.position += 8;
  }

  writeString(value: string): void {
    const bytes = encodeModifiedUtf8(value);
    this.writeUnsignedShort(bytes.length);
    this.writeBytes(bytes);
  }

  writeBytes(value: Uint8Array): void {
    this.ensure(value.length);
    this.buffer.set(value, this.position);
    this.position += value.length;
  }

  writeNamedTag(name: string, tag: NbtTag): void {
    this.writeByte(TYPE_IDS[tag.type]);
    this.writeString(name);
    this.writePayload(tag);
  }

  writePayload(tag: NbtTag): void {
    switch (tag.type) {
      case "byte":
        if (!Number.isInteger(tag.value) || tag.value < -128 || tag.value > 127) {
          throw new RangeError("NBT Byte 超出有符号 8 位范围");
        }
        this.writeByte(tag.value);
        break;
      case "short":
        this.writeShort(tag.value);
        break;
      case "int":
        this.writeInt(tag.value);
        break;
      case "long":
        this.writeLong(tag.value);
        break;
      case "float":
        this.writeFloat(tag.value);
        break;
      case "double":
        this.writeDouble(tag.value);
        break;
      case "byteArray":
        this.writeArrayLength(tag.value.length);
        this.writeBytes(tag.value);
        break;
      case "string":
        this.writeString(tag.value);
        break;
      case "list":
        this.writeList(tag);
        break;
      case "compound":
        for (const [name, child] of Object.entries(tag.value)) {
          this.writeNamedTag(name, child);
        }
        this.writeByte(0);
        break;
      case "intArray":
        this.writeArrayLength(tag.value.length);
        for (const value of tag.value) this.writeInt(value);
        break;
      case "longArray":
        this.writeArrayLength(tag.value.length);
        for (const value of tag.value) {
          if (value < -(1n << 63n) || value > (1n << 64n) - 1n) {
            throw new RangeError("NBT LongArray 元素超出 64 位范围");
          }
          this.writeLongBits(value);
        }
        break;
    }
  }

  finish(): Uint8Array {
    return this.buffer.slice(0, this.position);
  }

  private writeList(tag: Extract<NbtTag, { type: "list" }>): void {
    const elementTypeId =
      tag.elementType === "end" ? 0 : TYPE_IDS[tag.elementType];
    if (
      (tag.value.length === 0 && elementTypeId !== 0 && elementTypeId > 12) ||
      (tag.value.length > 0 && elementTypeId === 0)
    ) {
      throw new RangeError("NBT List 元素类型无效");
    }
    this.writeByte(elementTypeId);
    this.writeArrayLength(tag.value.length);
    for (const child of tag.value) {
      if (child.type !== tag.elementType) {
        throw new RangeError("NBT List 中的元素类型必须一致");
      }
      this.writePayload(child);
    }
  }

  private writeArrayLength(length: number): void {
    if (!Number.isSafeInteger(length) || length < 0 || length > 2147483647) {
      throw new RangeError("NBT 数组长度无效");
    }
    this.writeInt(length);
  }

  private ensure(additional: number): void {
    const needed = this.position + additional;
    if (needed <= this.buffer.length) return;
    let capacity = this.buffer.length;
    while (capacity < needed) {
      if (capacity >= 2147483647) {
        throw new RangeError("NBT 输出超过可支持大小");
      }
      capacity = Math.min(2147483647, capacity * 2);
    }
    if (capacity < needed) throw new RangeError("NBT 输出超过可支持大小");
    const buffer = new Uint8Array(capacity);
    buffer.set(this.buffer);
    this.buffer = buffer;
  }
}

function encodeModifiedUtf8(value: string): Uint8Array {
  const bytes: number[] = [];
  for (let index = 0; index < value.length; index += 1) {
    const codeUnit = value.charCodeAt(index);
    if (codeUnit >= 0x0001 && codeUnit <= 0x007f) {
      bytes.push(codeUnit);
    } else if (codeUnit <= 0x07ff) {
      bytes.push(0xc0 | (codeUnit >> 6), 0x80 | (codeUnit & 0x3f));
    } else {
      bytes.push(
        0xe0 | (codeUnit >> 12),
        0x80 | ((codeUnit >> 6) & 0x3f),
        0x80 | (codeUnit & 0x3f),
      );
    }
    if (bytes.length > 65535) {
      throw new RangeError("NBT String 超过 65535 字节");
    }
  }
  return Uint8Array.from(bytes);
}

export function encodeNbt(rootName: string, root: NbtCompound): Uint8Array {
  const writer = new NbtWriter();
  writer.writeByte(TYPE_IDS.compound);
  writer.writeString(rootName);
  writer.writePayload(root);
  return writer.finish();
}

export async function gzipBytes(bytes: Uint8Array): Promise<Uint8Array> {
  if (typeof CompressionStream === "undefined") {
    throw new Error("当前浏览器不支持 gzip 压缩，无法生成结构文件");
  }
  const stream = new CompressionStream("gzip");
  const writer = stream.writable.getWriter();
  const compressed = new Response(stream.readable).arrayBuffer();
  const copy = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(copy).set(bytes);
  try {
    await writer.write(copy);
    await writer.close();
    return new Uint8Array(await compressed);
  } catch (error) {
    await compressed.catch(() => undefined);
    throw error;
  }
}

export function downloadBytes(
  filename: string,
  bytes: Uint8Array,
  mimeType = "application/octet-stream",
): void {
  if (typeof document === "undefined" || typeof URL.createObjectURL !== "function") {
    throw new Error("当前环境不支持浏览器文件下载");
  }
  const safeFilename = filename.replace(/[\\/:*?"<>|]/g, "_");
  const url = URL.createObjectURL(
    new Blob([bytes.slice().buffer], { type: mimeType }),
  );
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = safeFilename;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
