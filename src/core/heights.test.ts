import { describe, expect, it } from "vitest";
import { createPalette, type BaseColor } from "./colors";
import { allocateHeights } from "./heights";

const palette = createPalette(
  [{ id: 1, name: "绿", nameEn: "Green", rgb: [30, 100, 20] }] satisfies BaseColor[],
  [0, 1, 2],
);

describe("3D step height allocation", () => {
  it("assigns adjacent height changes for dark, flat, and bright shades", async () => {
    const result = await allocateHeights(
      new Uint16Array([0, 1, 2]),
      1,
      3,
      palette,
      { minY: 0, maxY: 20, baselineY: 10, maxDrift: 20 },
    );
    expect([...result.heights]).toEqual([9, 9, 10]);
    expect(result.degradedPixels).toBe(0);
  });

  it("clamps world limits and reports pixels whose target shade could not be met", async () => {
    const result = await allocateHeights(
      new Uint16Array([2, 2, 2]),
      1,
      3,
      palette,
      { minY: 0, maxY: 1, baselineY: 0, maxDrift: 20 },
    );
    expect([...result.heights]).toEqual([1, 1, 1]);
    expect(result.degradedPixels).toBe(2);
  });

  it("resets accumulated drift at the configured baseline and reports degradation", async () => {
    const result = await allocateHeights(
      new Uint16Array([2, 2, 2, 2]),
      1,
      4,
      palette,
      { minY: 0, maxY: 30, baselineY: 10, maxDrift: 1 },
    );
    expect([...result.heights]).toEqual([11, 11, 11, 11]);
    expect(result.resetCount).toBeGreaterThan(0);
    expect(result.degradedPixels).toBeGreaterThan(0);
  });

  it("rejects a baseline outside configured world bounds", async () => {
    await expect(
      allocateHeights(new Uint16Array([1]), 1, 1, palette, {
        minY: 0,
        maxY: 10,
        baselineY: 11,
        maxDrift: 4,
      }),
    ).rejects.toThrow("高度范围");
  });

  it("keeps transparent pixels unpainted and does not change the north reference", async () => {
    const result = await allocateHeights(
      new Uint16Array([2, 0xffff, 2]),
      1,
      3,
      palette,
      { minY: 0, maxY: 20, baselineY: 10, maxDrift: 20 },
    );
    expect([...result.heights]).toEqual([11, 11, 12]);
    expect(result.degradedPixels).toBe(0);
  });

  it("rejects an invalid palette index", async () => {
    await expect(
      allocateHeights(
        new Uint16Array([100]),
        1,
        1,
        palette,
        { minY: 0, maxY: 20, baselineY: 10, maxDrift: 20 },
      ),
    ).rejects.toThrow("有效色档");
  });

  it("rejects heights outside the Int16 storage range", async () => {
    await expect(
      allocateHeights(
        new Uint16Array([1]),
        1,
        1,
        palette,
        { minY: 0, maxY: 40000, baselineY: 10, maxDrift: 20 },
      ),
    ).rejects.toThrow("Int16");
  });

  it("reports progress and can be cancelled during height allocation", async () => {
    let cancelled = false;
    let progress = 0;
    await expect(
      allocateHeights(
        new Uint16Array(32).fill(1),
        1,
        32,
        palette,
        { minY: 0, maxY: 20, baselineY: 10, maxDrift: 20 },
        {
          yieldEveryPixels: 1,
          onProgress: (fraction) => {
            progress = fraction;
            cancelled = true;
          },
          isCancelled: () => cancelled,
        },
      ),
    ).rejects.toMatchObject({ name: "AbortError" });
    expect(progress).toBeGreaterThan(0);
  });
});
