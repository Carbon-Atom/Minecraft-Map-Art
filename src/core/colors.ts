export type Rgb = readonly [number, number, number];
export type Lab = readonly [number, number, number];

export interface BaseColor {
  id: number;
  name: string;
  nameEn: string;
  rgb: Rgb;
}

export interface PaletteColor {
  id: number;
  mapColorId: number;
  baseColorId: number;
  shade: number;
  name: string;
  rgb: Rgb;
}

export type MapArtMode = "2d" | "3d";

interface LabTreeNode {
  index: number;
  axis: number;
  left: LabTreeNode | null;
  right: LabTreeNode | null;
}

export interface ColorAdjustment {
  brightness: number;
  contrast: number;
  saturation: number;
  gamma: number;
  grayscale: boolean;
}

export type ColorMetric = "ciede2000" | "weighted-rgb";

export const MAP_SHADE_MULTIPLIERS = [180, 220, 255, 135] as const;

export function getMapShade(
  base: Rgb,
  shade: number,
  shadeMultipliers: readonly number[] = MAP_SHADE_MULTIPLIERS,
): Rgb {
  const multiplier = shadeMultipliers[shade];
  if (multiplier === undefined) {
    throw new RangeError(`无效的地图明暗档位：${shade}`);
  }
  return [
    Math.floor((base[0] * multiplier) / 255),
    Math.floor((base[1] * multiplier) / 255),
    Math.floor((base[2] * multiplier) / 255),
  ];
}

export function createPalette(
  baseColors: readonly BaseColor[],
  allowedShades: readonly number[] = [1],
  shadeMultipliers: readonly number[] = MAP_SHADE_MULTIPLIERS,
): PaletteColor[] {
  return baseColors.flatMap((base) =>
    allowedShades.map((shade) => ({
      id: base.id * 4 + shade,
      mapColorId: base.id * 4 + shade,
      baseColorId: base.id,
      shade,
      name: `${base.name} · ${["暗", "中暗", "原色", "最暗"][shade]}`,
      rgb: getMapShade(base.rgb, shade, shadeMultipliers),
    })),
  );
}

export function selectPaletteForMode(
  palette: readonly PaletteColor[],
  mode: MapArtMode,
): PaletteColor[] {
  return palette.filter((color) =>
    mode === "2d" ? color.shade === 1 : color.shade >= 0 && color.shade < 3,
  );
}

export function adjustRgb(
  rgb: Rgb,
  adjustment: ColorAdjustment,
): Rgb {
  const contrastFactor =
    ((adjustment.contrast + 100) / 100) ** 2;
  const gamma = Math.max(0.1, adjustment.gamma);
  const adjusted = rgb.map((channel) => {
    const contrasted = ((channel / 255 - 0.5) * contrastFactor + 0.5) * 255;
    const brightened = contrasted + adjustment.brightness * 2.55;
    return clamp((brightened / 255) ** (1 / gamma) * 255, 0, 255);
  }) as [number, number, number];

  const luminance =
    adjusted[0] * 0.2126 + adjusted[1] * 0.7152 + adjusted[2] * 0.0722;
  const saturation = (adjustment.saturation + 100) / 100;
  const saturated = adjusted.map((channel) =>
    clamp(luminance + (channel - luminance) * saturation, 0, 255),
  ) as [number, number, number];

  if (adjustment.grayscale) {
    return [luminance, luminance, luminance];
  }
  return saturated;
}

export function rgbToLab([red, green, blue]: Rgb): Lab {
  const r = linearize(red / 255);
  const g = linearize(green / 255);
  const b = linearize(blue / 255);

  const x = (r * 0.4124564 + g * 0.3575761 + b * 0.1804375) / 0.95047;
  const y = r * 0.2126729 + g * 0.7151522 + b * 0.072175;
  const z = (r * 0.0193339 + g * 0.119192 + b * 0.9503041) / 1.08883;
  const fx = labPivot(x);
  const fy = labPivot(y);
  const fz = labPivot(z);

  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

export function deltaE2000(first: Lab, second: Lab): number {
  const [l1, a1, b1] = first;
  const [l2, a2, b2] = second;
  const c1 = Math.hypot(a1, b1);
  const c2 = Math.hypot(a2, b2);
  const meanC = (c1 + c2) / 2;
  const meanC7 = meanC ** 7;
  const g = 0.5 * (1 - Math.sqrt(meanC7 / (meanC7 + 25 ** 7)));
  const a1Prime = (1 + g) * a1;
  const a2Prime = (1 + g) * a2;
  const c1Prime = Math.hypot(a1Prime, b1);
  const c2Prime = Math.hypot(a2Prime, b2);
  const h1Prime = hueAngle(a1Prime, b1);
  const h2Prime = hueAngle(a2Prime, b2);
  const deltaLPrime = l2 - l1;
  const deltaCPrime = c2Prime - c1Prime;
  const deltaHAngle =
    c1Prime * c2Prime === 0
      ? 0
      : wrapHueDifference(h2Prime - h1Prime);
  const deltaHPrime =
    2 *
    Math.sqrt(c1Prime * c2Prime) *
    Math.sin(degreesToRadians(deltaHAngle / 2));
  const meanLPrime = (l1 + l2) / 2;
  const meanCPrime = (c1Prime + c2Prime) / 2;
  const meanHPrime = meanHue(h1Prime, h2Prime, c1Prime * c2Prime === 0);
  const t =
    1 -
    0.17 * cosDegrees(meanHPrime - 30) +
    0.24 * cosDegrees(2 * meanHPrime) +
    0.32 * cosDegrees(3 * meanHPrime + 6) -
    0.2 * cosDegrees(4 * meanHPrime - 63);
  const deltaTheta = 30 * Math.exp(-(((meanHPrime - 275) / 25) ** 2));
  const meanCPrime7 = meanCPrime ** 7;
  const rC = 2 * Math.sqrt(meanCPrime7 / (meanCPrime7 + 25 ** 7));
  const sL =
    1 +
    (0.015 * (meanLPrime - 50) ** 2) /
      Math.sqrt(20 + (meanLPrime - 50) ** 2);
  const sC = 1 + 0.045 * meanCPrime;
  const sH = 1 + 0.015 * meanCPrime * t;
  const rT = -Math.sin(degreesToRadians(2 * deltaTheta)) * rC;
  const lTerm = deltaLPrime / sL;
  const cTerm = deltaCPrime / sC;
  const hTerm = deltaHPrime / sH;

  return Math.sqrt(
    lTerm ** 2 + cTerm ** 2 + hTerm ** 2 + rT * cTerm * hTerm,
  );
}

export function findClosestColor(
  rgb: Rgb,
  palette: readonly PaletteColor[],
  metric: ColorMetric,
  labPalette?: readonly Lab[],
): number {
  if (palette.length === 0) {
    throw new RangeError("目标调色板为空");
  }

  if (metric === "weighted-rgb") {
    let bestIndex = 0;
    let bestDistance = Number.POSITIVE_INFINITY;
    for (let index = 0; index < palette.length; index += 1) {
      const candidate = palette[index].rgb;
      const redMean = (rgb[0] + candidate[0]) / 2;
      const redWeight = 2 + redMean / 256;
      const blueWeight = 2 + (255 - redMean) / 256;
      const distance =
        redWeight * (rgb[0] - candidate[0]) ** 2 +
        4 * (rgb[1] - candidate[1]) ** 2 +
        blueWeight * (rgb[2] - candidate[2]) ** 2;
      if (distance < bestDistance) {
        bestDistance = distance;
        bestIndex = index;
      }
    }
    return bestIndex;
  }

  const targetLab = rgbToLab(rgb);
  let bestIndex = 0;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (let index = 0; index < palette.length; index += 1) {
    const candidateLab = labPalette?.[index] ?? rgbToLab(palette[index].rgb);
    const distance = deltaE2000(targetLab, candidateLab);
    if (distance < bestDistance) {
      bestDistance = distance;
      bestIndex = index;
    }
  }
  return bestIndex;
}

export function createColorMatcher(
  palette: readonly PaletteColor[],
  metric: ColorMetric,
  labPalette?: readonly Lab[],
): (rgb: Rgb) => number {
  if (palette.length === 0) {
    throw new RangeError("目标调色板为空");
  }
  if (metric === "weighted-rgb") {
    return (rgb) => findClosestColor(rgb, palette, metric);
  }

  const labs = labPalette ?? palette.map((color) => rgbToLab(color.rgb));
  if (labs.length !== palette.length) {
    throw new RangeError("调色板颜色与 Lab 数据数量不一致");
  }
  const candidateCount = Math.min(8, palette.length);
  const tree = buildLabTree(
    labs.map((_, index) => index),
    labs,
    0,
  );
  const candidateIndices = new Int32Array(candidateCount);
  const candidateDistances = new Float64Array(candidateCount);

  return (rgb) => {
    const targetLab = rgbToLab(rgb);
    candidateDistances.fill(Number.POSITIVE_INFINITY);
    const found = findNearestLabCandidates(
      tree,
      targetLab,
      labs,
      candidateIndices,
      candidateDistances,
      0,
    );

    let bestIndex = candidateIndices[0];
    let bestDistance = Number.POSITIVE_INFINITY;
    for (let index = 0; index < found; index += 1) {
      const paletteIndex = candidateIndices[index];
      const distance = deltaE2000(targetLab, labs[paletteIndex]);
      if (distance < bestDistance) {
        bestDistance = distance;
        bestIndex = paletteIndex;
      }
    }
    return bestIndex;
  };
}

function buildLabTree(
  indices: number[],
  labs: readonly Lab[],
  depth: number,
): LabTreeNode | null {
  if (indices.length === 0) return null;
  const axis = depth % 3;
  indices.sort((left, right) => labs[left][axis] - labs[right][axis]);
  const middle = Math.floor(indices.length / 2);
  return {
    index: indices[middle],
    axis,
    left: buildLabTree(indices.slice(0, middle), labs, depth + 1),
    right: buildLabTree(indices.slice(middle + 1), labs, depth + 1),
  };
}

function findNearestLabCandidates(
  node: LabTreeNode | null,
  target: Lab,
  labs: readonly Lab[],
  indices: Int32Array,
  distances: Float64Array,
  count: number,
): number {
  if (!node) return count;
  const point = labs[node.index];
  const deltaL = target[0] - point[0];
  const deltaA = target[1] - point[1];
  const deltaB = target[2] - point[2];
  const distance = deltaL * deltaL + deltaA * deltaA + deltaB * deltaB;
  let insertion = 0;
  while (insertion < count && distances[insertion] <= distance) insertion += 1;
  if (insertion < indices.length) {
    const nextCount = Math.min(indices.length, count + 1);
    for (let index = nextCount - 1; index > insertion; index -= 1) {
      indices[index] = indices[index - 1];
      distances[index] = distances[index - 1];
    }
    indices[insertion] = node.index;
    distances[insertion] = distance;
    count = nextCount;
  }

  const difference = target[node.axis] - point[node.axis];
  const near = difference < 0 ? node.left : node.right;
  const far = difference < 0 ? node.right : node.left;
  count = findNearestLabCandidates(near, target, labs, indices, distances, count);
  if (count < indices.length || difference * difference < distances[count - 1]) {
    count = findNearestLabCandidates(far, target, labs, indices, distances, count);
  }
  return count;
}

function linearize(value: number): number {
  return value <= 0.04045
    ? value / 12.92
    : ((value + 0.055) / 1.055) ** 2.4;
}

function labPivot(value: number): number {
  return value > 216 / 24389
    ? Math.cbrt(value)
    : (24389 / 27 * value + 16) / 116;
}

function hueAngle(a: number, b: number): number {
  const angle = (Math.atan2(b, a) * 180) / Math.PI;
  return angle < 0 ? angle + 360 : angle;
}

function wrapHueDifference(value: number): number {
  if (value > 180) return value - 360;
  if (value < -180) return value + 360;
  return value;
}

function meanHue(h1: number, h2: number, zeroChroma: boolean): number {
  if (zeroChroma) return h1 + h2;
  if (Math.abs(h1 - h2) <= 180) return (h1 + h2) / 2;
  return h1 + h2 < 360 ? (h1 + h2 + 360) / 2 : (h1 + h2 - 360) / 2;
}

function cosDegrees(value: number): number {
  return Math.cos(degreesToRadians(value));
}

function degreesToRadians(value: number): number {
  return (value * Math.PI) / 180;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
