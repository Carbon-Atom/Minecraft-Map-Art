export type FitMode = "stretch" | "contain" | "cover";
export type Interpolation = "nearest" | "bilinear" | "lanczos";

export interface PixelSource {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

export interface ResampleOptions {
  fitMode: FitMode;
  interpolation: Interpolation;
  isCancelled?: () => boolean;
  onProgress?: (fraction: number) => void;
}

interface AxisKernel {
  indices: number[];
  weights: number[];
}

interface Geometry {
  scale: number;
  offsetX: number;
  offsetY: number;
  sourcePerTargetX: number;
  sourcePerTargetY: number;
  stretchX: number;
  stretchY: number;
}

export async function resamplePixels(
  source: PixelSource,
  targetWidth: number,
  targetHeight: number,
  options: ResampleOptions,
): Promise<Uint8ClampedArray> {
  if (
    source.width < 1 ||
    source.height < 1 ||
    targetWidth < 1 ||
    targetHeight < 1 ||
    source.data.length !== source.width * source.height * 4
  ) {
    throw new RangeError("图片尺寸或像素数据无效");
  }

  const geometry = makeGeometry(
    source.width,
    source.height,
    targetWidth,
    targetHeight,
    options.fitMode,
  );
  const output = new Uint8ClampedArray(targetWidth * targetHeight * 4);

  if (options.interpolation === "lanczos") {
    await lanczosResample(
      source,
      output,
      targetWidth,
      targetHeight,
      geometry,
      options,
    );
    return output;
  }

  const rowsPerYield = Math.max(1, Math.floor(8192 / targetWidth));
  for (let y = 0; y < targetHeight; y += 1) {
    if (options.isCancelled?.()) throw new DOMException("任务已取消", "AbortError");
    const rowY = mapAxis(y, source.height, targetHeight, geometry, "y");
    for (let x = 0; x < targetWidth; x += 1) {
      const rowX = mapAxis(x, source.width, targetWidth, geometry, "x");
      if (rowX === null || rowY === null) continue;

      const destinationOffset = (y * targetWidth + x) * 4;
      if (options.interpolation === "nearest") {
        const sourceX = clamp(Math.round(rowX), 0, source.width - 1);
        const sourceY = clamp(Math.round(rowY), 0, source.height - 1);
        copyPixel(source.data, (sourceY * source.width + sourceX) * 4, output, destinationOffset);
      } else {
        sampleBilinear(source, rowX, rowY, output, destinationOffset);
      }
    }
    if (y % rowsPerYield === 0) {
      options.onProgress?.((y + 1) / targetHeight);
      await yieldToWorker();
    }
  }
  return output;
}

function makeGeometry(
  sourceWidth: number,
  sourceHeight: number,
  targetWidth: number,
  targetHeight: number,
  fitMode: FitMode,
): Geometry {
  if (fitMode === "stretch") {
    return {
      scale: 1,
      offsetX: 0,
      offsetY: 0,
      sourcePerTargetX: sourceWidth / targetWidth,
      sourcePerTargetY: sourceHeight / targetHeight,
      stretchX: sourceWidth / targetWidth,
      stretchY: sourceHeight / targetHeight,
    };
  }

  const widthScale = targetWidth / sourceWidth;
  const heightScale = targetHeight / sourceHeight;
  const scale =
    fitMode === "contain"
      ? Math.min(widthScale, heightScale)
      : Math.max(widthScale, heightScale);
  return {
    scale,
    offsetX: (targetWidth - sourceWidth * scale) / 2,
    offsetY: (targetHeight - sourceHeight * scale) / 2,
    sourcePerTargetX: 1 / scale,
    sourcePerTargetY: 1 / scale,
    stretchX: 0,
    stretchY: 0,
  };
}

function mapAxis(
  destination: number,
  sourceSize: number,
  destinationSize: number,
  geometry: Geometry,
  axis: "x" | "y",
): number | null {
  if (geometry.scale === 1 && geometry.stretchX > 0) {
    const sourcePerTarget =
      axis === "x" ? geometry.stretchX : geometry.stretchY;
    return (destination + 0.5) * sourcePerTarget - 0.5;
  }
  const offset = axis === "x" ? geometry.offsetX : geometry.offsetY;
  const targetCenter = destination + 0.5;
  const renderedSize = sourceSize * geometry.scale;
  if (
    targetCenter < offset ||
    targetCenter >= offset + renderedSize ||
    destination >= destinationSize
  ) {
    return null;
  }
  return (targetCenter - offset) / geometry.scale - 0.5;
}

async function lanczosResample(
  source: PixelSource,
  output: Uint8ClampedArray,
  targetWidth: number,
  targetHeight: number,
  geometry: Geometry,
  options: ResampleOptions,
): Promise<void> {
  const xKernels = buildKernels(
    source.width,
    targetWidth,
    geometry,
    "x",
    options.fitMode,
  );
  const yKernels = buildKernels(
    source.height,
    targetHeight,
    geometry,
    "y",
    options.fitMode,
  );
  const intermediate = new Float32Array(targetWidth * source.height * 4);
  const rowsPerYield = Math.max(1, Math.floor(262144 / targetWidth));

  for (let y = 0; y < source.height; y += 1) {
    if (options.isCancelled?.()) throw new DOMException("任务已取消", "AbortError");
    for (let x = 0; x < targetWidth; x += 1) {
      const kernel = xKernels[x];
      if (!kernel) continue;
      const destinationOffset = (y * targetWidth + x) * 4;
      for (let sample = 0; sample < kernel.indices.length; sample += 1) {
        const sourceOffset = (y * source.width + kernel.indices[sample]) * 4;
        const weight = kernel.weights[sample];
        const alpha = source.data[sourceOffset + 3] / 255;
        for (let channel = 0; channel < 3; channel += 1) {
          intermediate[destinationOffset + channel] +=
            source.data[sourceOffset + channel] * alpha * weight;
        }
        intermediate[destinationOffset + 3] +=
          source.data[sourceOffset + 3] * weight;
      }
    }
    if (y % rowsPerYield === 0) {
      options.onProgress?.(0.5 * ((y + 1) / source.height));
      await yieldToWorker();
    }
  }

  const rowsToYield = Math.max(1, Math.floor(8192 / targetWidth));
  for (let y = 0; y < targetHeight; y += 1) {
    if (options.isCancelled?.()) throw new DOMException("任务已取消", "AbortError");
    const kernel = yKernels[y];
    if (kernel) {
      for (let x = 0; x < targetWidth; x += 1) {
        if (!xKernels[x]) continue;
        const destinationOffset = (y * targetWidth + x) * 4;
        let red = 0;
        let green = 0;
        let blue = 0;
        let alpha = 0;
        for (let sample = 0; sample < kernel.indices.length; sample += 1) {
          const sourceOffset =
            (kernel.indices[sample] * targetWidth + x) * 4;
          const weight = kernel.weights[sample];
          red += intermediate[sourceOffset] * weight;
          green += intermediate[sourceOffset + 1] * weight;
          blue += intermediate[sourceOffset + 2] * weight;
          alpha += intermediate[sourceOffset + 3] * weight;
        }
        if (alpha > 0) {
          output[destinationOffset] = clamp((red * 255) / alpha, 0, 255);
          output[destinationOffset + 1] = clamp(
            (green * 255) / alpha,
            0,
            255,
          );
          output[destinationOffset + 2] = clamp(
            (blue * 255) / alpha,
            0,
            255,
          );
          output[destinationOffset + 3] = alpha;
        } else {
          output[destinationOffset] = 0;
          output[destinationOffset + 1] = 0;
          output[destinationOffset + 2] = 0;
          output[destinationOffset + 3] = 0;
        }
      }
    }
    if (y % rowsToYield === 0) {
      options.onProgress?.(0.5 + 0.5 * ((y + 1) / targetHeight));
      await yieldToWorker();
    }
  }
}

function buildKernels(
  sourceSize: number,
  targetSize: number,
  geometry: Geometry,
  axis: "x" | "y",
  fitMode: FitMode,
): Array<AxisKernel | null> {
  const sourcePerTarget =
    fitMode === "stretch"
      ? axis === "x"
        ? geometry.stretchX
        : geometry.stretchY
      : geometry.sourcePerTargetX;
  const kernels: Array<AxisKernel | null> = [];

  for (let target = 0; target < targetSize; target += 1) {
    const center = mapAxis(
      target,
      sourceSize,
      targetSize,
      geometry,
      axis,
    );
    if (center === null) {
      kernels.push(null);
      continue;
    }
    const filterScale = Math.max(1, sourcePerTarget);
    const radius = 3 * filterScale;
    const first = Math.max(0, Math.ceil(center - radius));
    const last = Math.min(sourceSize - 1, Math.floor(center + radius));
    const indices: number[] = [];
    const weights: number[] = [];
    let weightSum = 0;
    for (let sample = first; sample <= last; sample += 1) {
      const distance = (center - sample) / filterScale;
      const weight = lanczos(distance);
      if (weight !== 0) {
        indices.push(sample);
        weights.push(weight);
        weightSum += weight;
      }
    }
    kernels.push({
      indices,
      weights: weights.map((weight) => weight / weightSum),
    });
  }
  return kernels;
}

function sampleBilinear(
  source: PixelSource,
  x: number,
  y: number,
  output: Uint8ClampedArray,
  outputOffset: number,
): void {
  const x0 = clamp(Math.floor(x), 0, source.width - 1);
  const y0 = clamp(Math.floor(y), 0, source.height - 1);
  const x1 = Math.min(x0 + 1, source.width - 1);
  const y1 = Math.min(y0 + 1, source.height - 1);
  const dx = clamp(x - Math.floor(x), 0, 1);
  const dy = clamp(y - Math.floor(y), 0, 1);
  const topLeft = (y0 * source.width + x0) * 4;
  const topRight = (y0 * source.width + x1) * 4;
  const bottomLeft = (y1 * source.width + x0) * 4;
  const bottomRight = (y1 * source.width + x1) * 4;
  const alphaTopLeft = source.data[topLeft + 3];
  const alphaTopRight = source.data[topRight + 3];
  const alphaBottomLeft = source.data[bottomLeft + 3];
  const alphaBottomRight = source.data[bottomRight + 3];
  const alphaTop = alphaTopLeft + (alphaTopRight - alphaTopLeft) * dx;
  const alphaBottom =
    alphaBottomLeft + (alphaBottomRight - alphaBottomLeft) * dx;
  const alpha = alphaTop + (alphaBottom - alphaTop) * dy;

  for (let channel = 0; channel < 3; channel += 1) {
    const topLeftValue = source.data[topLeft + channel] * alphaTopLeft;
    const topRightValue = source.data[topRight + channel] * alphaTopRight;
    const bottomLeftValue =
      source.data[bottomLeft + channel] * alphaBottomLeft;
    const bottomRightValue =
      source.data[bottomRight + channel] * alphaBottomRight;
    const top = topLeftValue + (topRightValue - topLeftValue) * dx;
    const bottom = bottomLeftValue + (bottomRightValue - bottomLeftValue) * dx;
    output[outputOffset + channel] =
      alpha > 0 ? (top + (bottom - top) * dy) / alpha : 0;
  }
  output[outputOffset + 3] = alpha;
}

function copyPixel(
  source: Uint8ClampedArray,
  sourceOffset: number,
  output: Uint8ClampedArray,
  outputOffset: number,
): void {
  output[outputOffset] = source[sourceOffset];
  output[outputOffset + 1] = source[sourceOffset + 1];
  output[outputOffset + 2] = source[sourceOffset + 2];
  output[outputOffset + 3] = source[sourceOffset + 3];
}

function lanczos(value: number): number {
  const absolute = Math.abs(value);
  if (absolute === 0) return 1;
  if (absolute >= 3) return 0;
  return sinc(absolute) * sinc(absolute / 3);
}

function sinc(value: number): number {
  if (value === 0) return 1;
  const radians = Math.PI * value;
  return Math.sin(radians) / radians;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function yieldToWorker(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}
