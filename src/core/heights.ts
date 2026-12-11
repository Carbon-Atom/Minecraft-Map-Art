import type { PaletteColor } from "./colors";

export interface HeightOptions {
  minY: number;
  maxY: number;
  baselineY: number;
  maxDrift: number;
}

export interface HeightAllocation {
  heights: Int16Array<ArrayBuffer>;
  degradedPixels: number;
  resetCount: number;
}

export interface HeightAllocationOptions {
  yieldEveryPixels?: number;
  isCancelled?: () => boolean;
  onProgress?: (fraction: number) => void;
}

export async function allocateHeights(
  paletteIndices: Uint16Array,
  width: number,
  height: number,
  palette: readonly PaletteColor[],
  options: HeightOptions,
  execution: HeightAllocationOptions = {},
): Promise<HeightAllocation> {
  validateOptions(width, height, paletteIndices.length, options);
  const heights = new Int16Array(width * height);
  let degradedPixels = 0;
  let resetCount = 0;
  let processedPixels = 0;
  const yieldEveryPixels = execution.yieldEveryPixels ?? 8192;
  if (!Number.isSafeInteger(yieldEveryPixels) || yieldEveryPixels < 1) {
    throw new RangeError("高度计算的让出间隔无效");
  }

  for (let x = 0; x < width; x += 1) {
    let northHeight = options.baselineY;
    for (let y = 0; y < height; y += 1) {
      if (execution.isCancelled?.()) {
        throw new DOMException("任务已取消", "AbortError");
      }
      const offset = y * width + x;
      const paletteIndex = paletteIndices[offset];
      if (paletteIndex === 0xffff) {
        heights[offset] = northHeight;
      } else {
        const target = palette[paletteIndex];
        if (!target || target.shade < 0 || target.shade > 2) {
          throw new RangeError(`像素 ${offset} 没有可用于阶梯模式的有效色档`);
        }

        const proposed = northHeight + target.shade - 1;
        let nextHeight = proposed;
        if (
          y > 0 &&
          Math.abs(proposed - options.baselineY) > options.maxDrift
        ) {
          nextHeight = options.baselineY + target.shade - 1;
          resetCount += 1;
        }
        nextHeight = clamp(nextHeight, options.minY, options.maxY);
        heights[offset] = nextHeight;

        const actualShade = Math.sign(nextHeight - northHeight) + 1;
        if (actualShade !== target.shade) degradedPixels += 1;
        northHeight = nextHeight;
      }

      processedPixels += 1;
      if (
        processedPixels % yieldEveryPixels === 0 ||
        processedPixels === paletteIndices.length
      ) {
        execution.onProgress?.(processedPixels / paletteIndices.length);
        await new Promise<void>((resolve) => setTimeout(resolve, 0));
        if (execution.isCancelled?.()) {
          throw new DOMException("任务已取消", "AbortError");
        }
      }
    }
  }

  return { heights, degradedPixels, resetCount };
}

function validateOptions(
  width: number,
  height: number,
  pixelCount: number,
  options: HeightOptions,
): void {
  if (
    !Number.isSafeInteger(width) ||
    !Number.isSafeInteger(height) ||
    width < 1 ||
    height < 1 ||
    !Number.isSafeInteger(width * height) ||
    pixelCount !== width * height
  ) {
    throw new RangeError("高度图尺寸与颜色索引数量不一致");
  }
  if (
    !Number.isSafeInteger(options.minY) ||
    !Number.isSafeInteger(options.maxY) ||
    !Number.isSafeInteger(options.baselineY) ||
    options.minY > options.maxY ||
    options.baselineY < options.minY ||
    options.baselineY > options.maxY ||
    !Number.isSafeInteger(options.maxDrift) ||
    options.maxDrift < 1
  ) {
    throw new RangeError("高度范围、基线或漂移阈值无效");
  }
  if (options.minY < -32768 || options.maxY > 32767) {
    throw new RangeError("高度超出 Int16 可表示范围");
  }
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
