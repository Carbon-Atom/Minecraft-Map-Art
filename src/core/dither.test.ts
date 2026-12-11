import { describe, expect, it } from "vitest";
import {
  createColorMatcher,
  createPalette,
  type BaseColor,
  type ColorAdjustment,
} from "./colors";
import { mapPixelsToPalette, type DitherMethod } from "./dither";

const adjustment: ColorAdjustment = {
  brightness: 0,
  contrast: 0,
  saturation: 0,
  gamma: 1,
  grayscale: false,
};
const palette = createPalette(
  [
    { id: 1, name: "黑", nameEn: "Black", rgb: [0, 0, 0] },
    { id: 2, name: "白", nameEn: "White", rgb: [255, 255, 255] },
  ] satisfies BaseColor[],
  [1],
);
const match = createColorMatcher(palette, "weighted-rgb");

describe("palette dithering", () => {
  it.each([
    "none",
    "floyd-steinberg",
    "atkinson",
    "bayer",
  ] as DitherMethod[])("maps pixels only to the selected palette with %s", async (method) => {
    const input = new Uint8ClampedArray([
      100, 100, 100, 255,
      150, 150, 150, 255,
      128, 128, 128, 255,
      200, 200, 200, 255,
    ]);
    const result = await mapPixelsToPalette(input, 2, 2, palette, match, {
      method,
      strength: 0.75,
      alphaThreshold: 8,
      adjustment,
    });

    expect([...result.indices].every((index) => index < palette.length)).toBe(true);
    for (let pixel = 0; pixel < 4; pixel += 1) {
      const color = palette[result.indices[pixel]];
      expect([...result.pixels.slice(pixel * 4, pixel * 4 + 3)]).toEqual([
        ...color.rgb,
      ]);
    }
  });

  it("preserves transparent pixels without diffusing into them", async () => {
    const input = new Uint8ClampedArray([
      100, 100, 100, 255,
      255, 0, 255, 0,
    ]);
    const result = await mapPixelsToPalette(input, 2, 1, palette, match, {
      method: "floyd-steinberg",
      strength: 1,
      alphaThreshold: 8,
      adjustment,
    });
    expect(result.indices[1]).toBe(0xffff);
    expect([...result.pixels.slice(4, 8)]).toEqual([0, 0, 0, 0]);
  });

  it("rejects invalid strength instead of silently clamping", async () => {
    await expect(
      mapPixelsToPalette(
        new Uint8ClampedArray([0, 0, 0, 255]),
        1,
        1,
        palette,
        match,
        {
          method: "none",
          strength: 2,
          alphaThreshold: 0,
          adjustment,
        },
      ),
    ).rejects.toThrow("抖动强度");
  });

  it.each([-1, 256, 1.5, Number.NaN])(
    "rejects invalid alpha threshold %s",
    async (alphaThreshold) => {
      await expect(
        mapPixelsToPalette(
          new Uint8ClampedArray([0, 0, 0, 255]),
          1,
          1,
          palette,
          match,
          {
            method: "none",
            strength: 0,
            alphaThreshold,
            adjustment,
          },
        ),
      ).rejects.toThrow("透明阈值");
    },
  );

  it("rejects non-finite color adjustments", async () => {
    await expect(
      mapPixelsToPalette(
        new Uint8ClampedArray([0, 0, 0, 255]),
        1,
        1,
        palette,
        match,
        {
          method: "none",
          strength: 0,
          alphaThreshold: 0,
          adjustment: { ...adjustment, gamma: Number.NaN },
        },
      ),
    ).rejects.toThrow("图像调整参数");
  });

  it("diffuses quantization error across a mid-tone field", async () => {
    const twoColorPalette = [
      { id: 0, mapColorId: 0, baseColorId: 0, shade: 1, name: "黑", rgb: [0, 0, 0] },
      { id: 1, mapColorId: 1, baseColorId: 1, shade: 1, name: "白", rgb: [255, 255, 255] },
    ] as const;
    const matchTwoColors = createColorMatcher(twoColorPalette, "weighted-rgb");
    const input = new Uint8ClampedArray(16 * 16 * 4);
    for (let pixel = 0; pixel < 16 * 16; pixel += 1) {
      input[pixel * 4] = 120;
      input[pixel * 4 + 1] = 120;
      input[pixel * 4 + 2] = 120;
      input[pixel * 4 + 3] = 255;
    }
    const result = await mapPixelsToPalette(
      input,
      16,
      16,
      twoColorPalette,
      matchTwoColors,
      {
        method: "floyd-steinberg",
        strength: 1,
        alphaThreshold: 8,
        adjustment,
      },
    );
    const colors = new Set(result.indices);
    expect(colors.size).toBe(2);
    expect(result.indices.every((index) => index < twoColorPalette.length)).toBe(
      true,
    );
  });

  it("honors cancellation between processing row batches", async () => {
    let cancelled = false;
    await expect(
      mapPixelsToPalette(
        new Uint8ClampedArray(4 * 4 * 4).fill(255),
        4,
        4,
        palette,
        match,
        {
          method: "floyd-steinberg",
          strength: 1,
          alphaThreshold: 8,
          adjustment,
          yieldEveryRows: 1,
          onProgress: () => {
            cancelled = true;
          },
          isCancelled: () => cancelled,
        },
      ),
    ).rejects.toMatchObject({ name: "AbortError" });
  });

  it("honors cancellation reported by the final progress callback", async () => {
    let cancelled = false;
    await expect(
      mapPixelsToPalette(
        new Uint8ClampedArray([128, 128, 128, 255]),
        1,
        1,
        palette,
        match,
        {
          method: "none",
          strength: 0,
          alphaThreshold: 8,
          adjustment,
          onProgress: () => {
            cancelled = true;
          },
          isCancelled: () => cancelled,
        },
      ),
    ).rejects.toMatchObject({ name: "AbortError" });
  });
});
