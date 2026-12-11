import {
  createColorMatcher,
  rgbToLab,
  selectPaletteForMode,
  type ColorAdjustment,
  type ColorMetric,
  type PaletteColor,
} from "../core/colors";
import {
  mapPixelsToPalette,
  type DitherMethod,
} from "../core/dither";
import {
  resamplePixels,
  type FitMode,
  type Interpolation,
} from "../core/resample";
import { allocateHeights, type HeightOptions } from "../core/heights";
import type { MapArtMode } from "../core/colors";
type WorkerRequest =
  | {
      type: "process";
      id: number;
      bitmap: ImageBitmap;
      width: number;
      height: number;
      mode: MapArtMode;
      fitMode: FitMode;
      interpolation: Interpolation;
      metric: ColorMetric;
      alphaThreshold: number;
      palette: readonly PaletteColor[];
      adjustment: ColorAdjustment;
      ditherMethod: DitherMethod;
      ditherStrength: number;
      heightOptions: HeightOptions;
    }
  | { type: "cancel"; id: number };

type WorkerResponse =
  | { type: "progress"; id: number; progress: number; stage: string }
  | {
      type: "result";
      id: number;
      width: number;
      height: number;
      mode: MapArtMode;
      pixels: ArrayBuffer;
      paletteIndices: ArrayBuffer;
      heights?: ArrayBuffer;
      degradedPixels?: number;
      resetCount?: number;
    }
  | { type: "cancelled"; id: number }
  | { type: "error"; id: number; message: string };

const workerScope = self as DedicatedWorkerGlobalScope;
const cancelledTasks = new Set<number>();

workerScope.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const request = event.data;
  if (request.type === "cancel") {
    cancelledTasks.add(request.id);
    return;
  }
  void processImage(request);
};

async function processImage(request: Extract<WorkerRequest, { type: "process" }>) {
  const { id, bitmap, width, height } = request;
  try {
    const targetPalette = selectPaletteForMode(request.palette, request.mode);
    const targetLabs = targetPalette.map((color) => rgbToLab(color.rgb));
    const matchColor = createColorMatcher(
      targetPalette,
      request.metric,
      targetLabs,
    );
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) throw new Error("浏览器无法读取图片像素");
    context.drawImage(bitmap, 0, 0);
    const source = context.getImageData(0, 0, bitmap.width, bitmap.height);
    const resized = await resamplePixels(
      { data: source.data, width: source.width, height: source.height },
      width,
      height,
      {
        fitMode: request.fitMode,
        interpolation: request.interpolation,
        isCancelled: () => cancelledTasks.has(id),
        onProgress: (progress) =>
          post({ type: "progress", id, progress: progress * 0.35, stage: "缩放图片" }),
      },
    );
    ensureNotCancelled(id);

    const mapped = await mapPixelsToPalette(
      resized,
      width,
      height,
      targetPalette,
      matchColor,
      {
        method: request.ditherMethod,
        strength: request.ditherStrength,
        alphaThreshold: request.alphaThreshold,
        adjustment: request.adjustment,
        yieldEveryRows: Math.max(1, Math.floor(8192 / width)),
        isCancelled: () => cancelledTasks.has(id),
        onProgress: (progress) =>
          post({
            type: "progress",
            id,
            progress: 0.35 + progress * 0.55,
            stage: request.ditherMethod === "none"
              ? "匹配地图颜色"
              : "在目标调色板内抖动",
          }),
      },
    );
    ensureNotCancelled(id);
    const heightResult = request.mode === "3d"
      ? await allocateHeights(
          mapped.indices,
          width,
          height,
          targetPalette,
          request.heightOptions,
          {
            yieldEveryPixels: Math.max(1, Math.floor(8192 / width)),
            isCancelled: () => cancelledTasks.has(id),
            onProgress: (progress) =>
              post({
                type: "progress",
                id,
                progress: 0.9 + progress * 0.09,
                stage: "计算 3D 阶梯高度",
              }),
          },
        )
      : null;
    ensureNotCancelled(id);
    post({ type: "progress", id, progress: 1, stage: "完成" });
    const response = {
      type: "result" as const,
      id,
      width,
      height,
      mode: request.mode,
      pixels: mapped.pixels.buffer,
      paletteIndices: mapped.indices.buffer,
      ...(heightResult
        ? {
            heights: heightResult.heights.buffer,
            degradedPixels: heightResult.degradedPixels,
            resetCount: heightResult.resetCount,
          }
        : {}),
    };
    const transfer: Transferable[] = [
      mapped.pixels.buffer,
      mapped.indices.buffer,
      ...(heightResult ? [heightResult.heights.buffer] : []),
    ];
    post(response, transfer);
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      post({ type: "cancelled", id });
    } else {
      const message =
        error instanceof Error ? error.message : "图片处理发生未知错误";
      post({ type: "error", id, message });
    }
  } finally {
    bitmap.close();
    cancelledTasks.delete(id);
  }
}

function ensureNotCancelled(id: number): void {
  if (cancelledTasks.has(id)) {
    throw new DOMException("任务已取消", "AbortError");
  }
}

function post(message: WorkerResponse, transfer: Transferable[] = []): void {
  workerScope.postMessage(message, transfer);
}
