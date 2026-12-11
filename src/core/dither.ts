import { adjustRgb, type ColorAdjustment, type PaletteColor, type Rgb } from "./colors";

export type DitherMethod =
  | "none"
  | "floyd-steinberg"
  | "atkinson"
  | "bayer";

export interface DitherOptions {
  method: DitherMethod;
  strength: number;
  alphaThreshold: number;
  adjustment: ColorAdjustment;
  yieldEveryRows?: number;
  isCancelled?: () => boolean;
  onProgress?: (fraction: number) => void;
}

export interface PaletteMapping {
  indices: Uint16Array<ArrayBuffer>;
  pixels: Uint8ClampedArray<ArrayBuffer>;
}

export type ColorMatcher = (rgb: Rgb) => number;

const TRANSPARENT_INDEX = 0xffff;
const BAYER_8 = [
  [0, 48, 12, 60, 3, 51, 15, 63],
  [32, 16, 44, 28, 35, 19, 47, 31],
  [8, 56, 4, 52, 11, 59, 7, 55],
  [40, 24, 36, 20, 43, 27, 39, 23],
  [2, 50, 14, 62, 1, 49, 13, 61],
  [34, 18, 46, 30, 33, 17, 45, 29],
  [10, 58, 6, 54, 9, 57, 5, 53],
  [42, 26, 38, 22, 41, 25, 37, 21],
] as const;
const FLOYD_STEINBERG = [
  [1, 0, 7 / 16],
  [-1, 1, 3 / 16],
  [0, 1, 5 / 16],
  [1, 1, 1 / 16],
] as const;
const ATKINSON = [
  [1, 0, 1 / 8],
  [2, 0, 1 / 8],
  [-1, 1, 1 / 8],
  [0, 1, 1 / 8],
  [1, 1, 1 / 8],
  [0, 2, 1 / 8],
] as const;

export async function mapPixelsToPalette(
  source: Uint8ClampedArray,
  width: number,
  height: number,
  palette: readonly PaletteColor[],
  matchColor: ColorMatcher,
  options: DitherOptions,
): Promise<PaletteMapping> {
  if (
    !Number.isSafeInteger(width) ||
    !Number.isSafeInteger(height) ||
    width < 1 ||
    height < 1 ||
    !Number.isSafeInteger(width * height * 4) ||
    source.length !== width * height * 4 ||
    palette.length < 1 ||
    palette.length >= TRANSPARENT_INDEX
  ) {
    throw new RangeError("图片尺寸或调色板数据无效");
  }
  if (
    options.method !== "none" &&
    options.method !== "floyd-steinberg" &&
    options.method !== "atkinson" &&
    options.method !== "bayer"
  ) {
    throw new RangeError("抖动算法无效");
  }
  if (!Number.isFinite(options.strength) || options.strength < 0 || options.strength > 1) {
    throw new RangeError("抖动强度必须在 0 到 1 之间");
  }
  if (
    !Number.isInteger(options.alphaThreshold) ||
    options.alphaThreshold < 0 ||
    options.alphaThreshold > 255
  ) {
    throw new RangeError("透明阈值必须是 0 到 255 之间的整数");
  }
  if (
    !Number.isFinite(options.adjustment.brightness) ||
    !Number.isFinite(options.adjustment.contrast) ||
    !Number.isFinite(options.adjustment.saturation) ||
    !Number.isFinite(options.adjustment.gamma) ||
    options.adjustment.gamma <= 0 ||
    typeof options.adjustment.grayscale !== "boolean"
  ) {
    throw new RangeError("图像调整参数无效");
  }

  const indices = new Uint16Array(width * height);
  indices.fill(TRANSPARENT_INDEX);
  const output = new Uint8ClampedArray(source.length);
  const opaque = new Uint8Array(width * height);
  const strength = options.strength;
  const diffuseErrors =
    options.method === "floyd-steinberg" || options.method === "atkinson";
  const work = diffuseErrors ? new Float32Array(width * height * 3) : null;
  const adjustmentEnabled =
    options.adjustment.brightness !== 0 ||
    options.adjustment.contrast !== 0 ||
    options.adjustment.saturation !== 0 ||
    options.adjustment.gamma !== 1 ||
    options.adjustment.grayscale;

  for (let pixel = 0; pixel < opaque.length; pixel += 1) {
    const sourceOffset = pixel * 4;
    if (source[sourceOffset + 3] > options.alphaThreshold) opaque[pixel] = 1;
    if (opaque[pixel] && work) {
      const adjusted = getAdjustedColor(source, sourceOffset, options, adjustmentEnabled);
      const workOffset = pixel * 3;
      work[workOffset] = adjusted[0];
      work[workOffset + 1] = adjusted[1];
      work[workOffset + 2] = adjusted[2];
    }
  }

  const yieldEveryRows = Math.max(1, options.yieldEveryRows ?? 8);
  for (let y = 0; y < height; y += 1) {
    if (options.isCancelled?.()) {
      const error = new Error("任务已取消");
      error.name = "AbortError";
      throw error;
    }

    for (let x = 0; x < width; x += 1) {
      const pixel = y * width + x;
      if (opaque[pixel] === 0) continue;
      const workOffset = pixel * 3;
      const sourceOffset = pixel * 4;
      const color = work
        ? ([work[workOffset], work[workOffset + 1], work[workOffset + 2]] as const)
        : getAdjustedColor(source, sourceOffset, options, adjustmentEnabled);
      let red = color[0];
      let green = color[1];
      let blue = color[2];

      if (options.method === "bayer" && strength > 0) {
        const offset = ((BAYER_8[y % 8][x % 8] + 0.5) / 64 - 0.5) * 64 * strength;
        red += offset;
        green += offset;
        blue += offset;
      }

      red = clamp(red, 0, 255);
      green = clamp(green, 0, 255);
      blue = clamp(blue, 0, 255);
      const matchedIndex = matchColor([
        red,
        green,
        blue,
      ]);
      const matchedColor = palette[matchedIndex];
      if (!matchedColor) {
        throw new RangeError(`颜色匹配器返回了无效的调色板索引：${matchedIndex}`);
      }
      indices[pixel] = matchedIndex;
      const outputOffset = pixel * 4;
      output[outputOffset] = matchedColor.rgb[0];
      output[outputOffset + 1] = matchedColor.rgb[1];
      output[outputOffset + 2] = matchedColor.rgb[2];
      output[outputOffset + 3] = 255;

      const errorRed = red - matchedColor.rgb[0];
      const errorGreen = green - matchedColor.rgb[1];
      const errorBlue = blue - matchedColor.rgb[2];
      if (strength === 0) continue;
      if (options.method === "floyd-steinberg" && work) {
        diffuseError(
          work,
          opaque,
          width,
          height,
          x,
          y,
          errorRed,
          errorGreen,
          errorBlue,
          FLOYD_STEINBERG,
          strength,
        );
      } else if (options.method === "atkinson" && work) {
        diffuseError(
          work,
          opaque,
          width,
          height,
          x,
          y,
          errorRed,
          errorGreen,
          errorBlue,
          ATKINSON,
          strength,
        );
      }
    }

    if (y % yieldEveryRows === 0 || y === height - 1) {
      options.onProgress?.((y + 1) / height);
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
      if (options.isCancelled?.()) {
        const error = new Error("任务已取消");
        error.name = "AbortError";
        throw error;
      }
    }
  }

  return { indices, pixels: output };
}

function diffuseError(
  work: Float32Array,
  opaque: Uint8Array,
  width: number,
  height: number,
  x: number,
  y: number,
  red: number,
  green: number,
  blue: number,
  kernel: readonly (readonly [number, number, number])[],
  strength: number,
): void {
  for (const [offsetX, offsetY, weight] of kernel) {
    const nextX = x + offsetX;
    const nextY = y + offsetY;
    if (
      nextX < 0 ||
      nextX >= width ||
      nextY < 0 ||
      nextY >= height
    ) {
      continue;
    }
    const pixel = nextY * width + nextX;
    if (opaque[pixel] === 0) continue;
    const offset = pixel * 3;
    const scaledWeight = weight * strength;
    work[offset] += red * scaledWeight;
    work[offset + 1] += green * scaledWeight;
    work[offset + 2] += blue * scaledWeight;
  }
}

function getAdjustedColor(
  source: Uint8ClampedArray,
  offset: number,
  options: DitherOptions,
  adjustmentEnabled: boolean,
): Rgb {
  const color: Rgb = [
    source[offset],
    source[offset + 1],
    source[offset + 2],
  ];
  return adjustmentEnabled ? adjustRgb(color, options.adjustment) : color;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
