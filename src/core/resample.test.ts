import { describe, expect, it } from "vitest";
import { resamplePixels } from "./resample";

describe("transparent image resampling", () => {
  const source = {
    width: 2,
    height: 1,
    data: new Uint8ClampedArray([
      255, 0, 0, 255,
      0, 0, 255, 0,
    ]),
  };

  it.each(["bilinear", "lanczos"] as const)(
    "keeps transparent RGB from bleeding into visible pixels with %s",
    async (interpolation) => {
      const pixels = await resamplePixels(source, 4, 1, {
        fitMode: "stretch",
        interpolation,
      });

      expect(pixels[4]).toBe(255);
      expect(pixels[5]).toBe(0);
      expect(pixels[6]).toBe(0);
      expect(pixels[7]).toBeGreaterThan(0);
    },
  );
});
