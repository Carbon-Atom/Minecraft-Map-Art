import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getPaletteColors, getPaletteData } from "../data/palette";

const palette = getPaletteColors(getPaletteData("1.21.5"));

type WorkerMessage = {
  type: string;
  id: number;
  progress?: number;
  stage?: string;
  message?: string;
  mode?: "2d" | "3d";
  heights?: ArrayBuffer;
  paletteIndices?: ArrayBuffer;
};

interface MockWorkerScope {
  onmessage: ((event: MessageEvent) => void) | null;
  postMessage: (message: WorkerMessage, transfer?: Transferable[]) => void;
}

class MockOffscreenCanvas {
  constructor(
    readonly width: number,
    readonly height: number,
  ) {}

  getContext() {
    return {
      drawImage: vi.fn(),
      getImageData: () => ({
        data: new Uint8ClampedArray(this.width * this.height * 4).fill(128),
        width: this.width,
        height: this.height,
      }),
    };
  }
}

describe("palette worker pipeline", () => {
  beforeEach(() => {
    vi.resetModules();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it.each(["none", "floyd-steinberg", "atkinson", "bayer"] as const)(
    "processes %s and reports progress inside the worker",
    async (ditherMethod) => {
      const messages: WorkerMessage[] = [];
      const scope: MockWorkerScope = {
        onmessage: null,
        postMessage: (message) => messages.push(message),
      };
      vi.stubGlobal("self", scope);
      vi.stubGlobal("OffscreenCanvas", MockOffscreenCanvas);
      await import("./palette.worker");

      const bitmap = {
        width: 16,
        height: 16,
        mode: "2d",
        close: vi.fn(),
      };
      scope.onmessage?.({
        data: {
          type: "process",
          id: 1,
          bitmap,
          width: 16,
          height: 16,
          fitMode: "stretch",
          interpolation: "nearest",
          metric: "weighted-rgb",
          alphaThreshold: 8,
          palette,
          adjustment: {
            brightness: 0,
            contrast: 0,
            saturation: 0,
            gamma: 1,
            grayscale: false,
          },
          ditherMethod,
          ditherStrength: 0.75,
          heightOptions: { minY: 0, maxY: 319, baselineY: 64, maxDrift: 16 },
        },
      } as MessageEvent);

      await waitFor(() => messages.some((message) => message.type === "result"));
      expect(messages.some((message) => message.type === "progress")).toBe(true);
      const result = messages.at(-1);
      expect(result?.type).toBe("result");
      expect(
        [...new Uint16Array(result?.paletteIndices as ArrayBuffer)].every(
          (index) => index < 61,
        ),
      ).toBe(true);
      expect(bitmap.close).toHaveBeenCalledOnce();
    },
  );

  it("accepts cancellation while yielding during dithering", async () => {
    const messages: WorkerMessage[] = [];
    let scope: MockWorkerScope;
    scope = {
      onmessage: null,
      postMessage: (message) => {
        messages.push(message);
        if (message.type === "progress" && message.stage === "在目标调色板内抖动") {
          scope.onmessage?.({
            data: { type: "cancel", id: message.id },
          } as MessageEvent);
        }
      },
    };
    vi.stubGlobal("self", scope);
    vi.stubGlobal("OffscreenCanvas", MockOffscreenCanvas);
    await import("./palette.worker");

    scope.onmessage?.({
      data: {
        type: "process",
        id: 7,
        bitmap: { width: 16, height: 16, close: vi.fn() },
        width: 16,
        height: 16,
        mode: "2d",
        fitMode: "stretch",
        interpolation: "nearest",
        metric: "weighted-rgb",
        alphaThreshold: 8,
        palette,
        adjustment: {
          brightness: 0,
          contrast: 0,
          saturation: 0,
          gamma: 1,
          grayscale: false,
        },
        ditherMethod: "floyd-steinberg",
        ditherStrength: 0.75,
        heightOptions: { minY: 0, maxY: 319, baselineY: 64, maxDrift: 16 },
      },
    } as MessageEvent);

    await waitFor(
      () => messages.some((message) => message.type === "cancelled"),
      () => JSON.stringify(messages),
    );
    expect(messages.some((message) => message.type === "result")).toBe(false);
  });

  it("calculates height data in 3D mode using the 3D shade palette", async () => {
    const messages: WorkerMessage[] = [];
    const scope: MockWorkerScope = {
      onmessage: null,
      postMessage: (message) => messages.push(message),
    };
    vi.stubGlobal("self", scope);
    vi.stubGlobal("OffscreenCanvas", MockOffscreenCanvas);
    await import("./palette.worker");

    scope.onmessage?.({
      data: {
        type: "process",
        id: 8,
        bitmap: { width: 2, height: 2, close: vi.fn() },
        width: 2,
        height: 2,
        mode: "3d",
        fitMode: "stretch",
        interpolation: "nearest",
        metric: "weighted-rgb",
        alphaThreshold: 8,
        palette,
        adjustment: {
          brightness: 0,
          contrast: 0,
          saturation: 0,
          gamma: 1,
          grayscale: false,
        },
        ditherMethod: "none",
        ditherStrength: 0,
        heightOptions: { minY: 0, maxY: 319, baselineY: 64, maxDrift: 16 },
      },
    } as MessageEvent);

    await waitFor(() => messages.some((message) => message.type === "result"));
    const result = messages.at(-1);
    expect(result?.mode).toBe("3d");
    expect(result?.heights).toBeInstanceOf(ArrayBuffer);
    expect(new Int16Array(result?.heights as ArrayBuffer)).toHaveLength(4);
  });
});

async function waitFor(
  condition: () => boolean,
  failureDetails: () => string = () => "",
): Promise<void> {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    if (condition()) return;
    await new Promise((resolve) => setTimeout(resolve, 1));
  }
  throw new Error(`Worker 未在测试超时内返回 ${failureDetails()}`);
}
