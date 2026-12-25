/**
 * Word cloud layout: the words fill a silhouette, the most cited in the middle
 * and largest. Pure, so the tests run it without a browser: the caller gives
 * the mask and a way to measure text.
 */
import type { QuizCloudShape } from "../../../shared/quiz-question-types.ts";

/** Every silhouette is drawn in this box; the layout keeps its units. */
export const CLOUD_WIDTH = 1000;
export const CLOUD_HEIGHT = 640;
const CELL = 4;

type Part =
  | { kind: "circle"; cx: number; cy: number; r: number }
  | {
      kind: "ellipse";
      cx: number;
      cy: number;
      rx: number;
      ry: number;
      /** Degrees, clockwise. */
      angle: number;
    }
  | { kind: "rect"; x: number; y: number; w: number; h: number; r: number }
  | { kind: "polygon"; points: [number, number][] };

const SHAPES: Record<QuizCloudShape, Part[]> = {
  cloud: [
    { kind: "circle", cx: 310, cy: 360, r: 170 },
    { kind: "circle", cx: 500, cy: 265, r: 215 },
    { kind: "circle", cx: 705, cy: 345, r: 175 },
    { kind: "circle", cx: 185, cy: 445, r: 120 },
    { kind: "circle", cx: 840, cy: 445, r: 115 },
    { kind: "rect", x: 185, y: 360, w: 655, h: 205, r: 100 },
  ],
  butterfly: [
    { kind: "ellipse", cx: 300, cy: 225, rx: 215, ry: 135, angle: 28 },
    { kind: "ellipse", cx: 700, cy: 225, rx: 215, ry: 135, angle: -28 },
    { kind: "ellipse", cx: 365, cy: 460, rx: 150, ry: 100, angle: -38 },
    { kind: "ellipse", cx: 635, cy: 460, rx: 150, ry: 100, angle: 38 },
    { kind: "rect", x: 481, y: 150, w: 38, h: 400, r: 19 },
    { kind: "ellipse", cx: 455, cy: 95, rx: 70, ry: 8, angle: 62 },
    { kind: "ellipse", cx: 545, cy: 95, rx: 70, ry: 8, angle: -62 },
  ],
  heart: [
    { kind: "circle", cx: 365, cy: 240, r: 175 },
    { kind: "circle", cx: 635, cy: 240, r: 175 },
    {
      kind: "polygon",
      points: [
        [200, 300],
        [800, 300],
        [500, 615],
      ],
    },
  ],
  bubble: [
    { kind: "rect", x: 70, y: 40, w: 860, h: 440, r: 140 },
    {
      kind: "polygon",
      points: [
        [250, 460],
        [430, 460],
        [180, 615],
      ],
    },
  ],
  circle: [{ kind: "circle", cx: 500, cy: 320, r: 300 }],
};

function insidePart(part: Part, x: number, y: number): boolean {
  switch (part.kind) {
    case "circle":
      return (x - part.cx) ** 2 + (y - part.cy) ** 2 <= part.r ** 2;
    case "ellipse": {
      const a = (-part.angle * Math.PI) / 180;
      const dx = x - part.cx,
        dy = y - part.cy;
      const u = dx * Math.cos(a) - dy * Math.sin(a);
      const v = dx * Math.sin(a) + dy * Math.cos(a);
      return (u / part.rx) ** 2 + (v / part.ry) ** 2 <= 1;
    }
    case "rect": {
      if (
        x < part.x ||
        y < part.y ||
        x > part.x + part.w ||
        y > part.y + part.h
      )
        return false;
      const nx = Math.min(
        Math.max(x, part.x + part.r),
        part.x + part.w - part.r,
      );
      const ny = Math.min(
        Math.max(y, part.y + part.r),
        part.y + part.h - part.r,
      );
      return (x - nx) ** 2 + (y - ny) ** 2 <= part.r ** 2;
    }
    case "polygon": {
      let inside = false;
      const p = part.points;
      for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
        const [xi, yi] = p[i],
          [xj, yj] = p[j];
        if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi)
          inside = !inside;
      }
      return inside;
    }
  }
}

/**
 * The silhouette as one SVG path, for the flat shape behind the words. Every
 * part turns clockwise, so where two parts overlap the fill stays whole.
 */
export function cloudShapePath(shape: QuizCloudShape = "cloud"): string {
  return SHAPES[shape]
    .map((part) => {
      switch (part.kind) {
        case "circle":
          return `M${part.cx - part.r} ${part.cy}a${part.r} ${part.r} 0 1 1 ${2 * part.r} 0a${part.r} ${part.r} 0 1 1 ${-2 * part.r} 0Z`;
        case "ellipse": {
          const a = (part.angle * Math.PI) / 180;
          const dx = part.rx * Math.cos(a),
            dy = part.rx * Math.sin(a);
          const r = (n: number) => Math.round(n * 10) / 10;
          return `M${r(part.cx - dx)} ${r(part.cy - dy)}A${part.rx} ${part.ry} ${part.angle} 1 1 ${r(part.cx + dx)} ${r(part.cy + dy)}A${part.rx} ${part.ry} ${part.angle} 1 1 ${r(part.cx - dx)} ${r(part.cy - dy)}Z`;
        }
        case "rect": {
          const { x, y, w, h, r } = part;
          return `M${x + r} ${y}H${x + w - r}A${r} ${r} 0 0 1 ${x + w} ${y + r}V${y + h - r}A${r} ${r} 0 0 1 ${x + w - r} ${y + h}H${x + r}A${r} ${r} 0 0 1 ${x} ${y + h - r}V${y + r}A${r} ${r} 0 0 1 ${x + r} ${y}Z`;
        }
        case "polygon":
          return `M${part.points.map(([x, y]) => `${x} ${y}`).join("L")}Z`;
      }
    })
    .join("");
}

export interface CloudMask {
  cols: number;
  rows: number;
  /** One cell is CELL units square; 1 when the cell lies inside the shape. */
  inside: Uint8Array;
}

/** The mask of a built-in silhouette, sampled at the centre of each cell. */
export function cloudShapeMask(shape: QuizCloudShape = "cloud"): CloudMask {
  const cols = CLOUD_WIDTH / CELL,
    rows = CLOUD_HEIGHT / CELL;
  const inside = new Uint8Array(cols * rows);
  const parts = SHAPES[shape];
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      const x = (c + 0.5) * CELL,
        y = (r + 0.5) * CELL;
      if (parts.some((part) => insidePart(part, x, y)))
        inside[r * cols + c] = 1;
    }
  return { cols, rows, inside };
}

/**
 * A mask from the pixels of an image drawn over the CLOUD_WIDTH × CLOUD_HEIGHT
 * box at one pixel per cell: transparent pixels are outside, and an opaque
 * image counts its dark pixels, as a black shape drawn on white.
 */
export function cloudImageMask(pixels: Uint8ClampedArray): CloudMask {
  const cols = CLOUD_WIDTH / CELL,
    rows = CLOUD_HEIGHT / CELL;
  const inside = new Uint8Array(cols * rows);
  let transparent = false;
  for (let i = 3; i < pixels.length; i += 4)
    if (pixels[i] < 128) {
      transparent = true;
      break;
    }
  for (let i = 0; i < cols * rows; i++) {
    const [r, g, b, a] = pixels.subarray(i * 4, i * 4 + 4);
    inside[i] = transparent
      ? Number(a >= 128)
      : Number(0.299 * r + 0.587 * g + 0.114 * b < 160);
  }
  return { cols, rows, inside };
}

export type CloudMeasure = (text: string) => {
  /** At a font size of 1 unit. */
  width: number;
  ascent: number;
  descent: number;
};

export interface CloudWord {
  text: string;
  count: number;
  /** Font size, in the units of the box. */
  size: number;
  /** Top left corner and size of the space the word takes. */
  x: number;
  y: number;
  width: number;
  height: number;
  /** The baseline starts here; a vertical word reads from the bottom up. */
  originX: number;
  originY: number;
  vertical: boolean;
  tone: "accent" | "ink" | "muted";
}

export interface CloudLayout {
  words: CloudWord[];
  /** The part of the box the shape covers, with a margin, as an SVG viewBox. */
  viewBox: [number, number, number, number];
}

const hash = (text: string) =>
  [...text].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);

/**
 * Places the words inside the mask without overlap. The biggest word starts at
 * the centre of the shape; each next one follows a spiral out from there to
 * the first free spot. When a word finds no room, every size shrinks and the
 * layout starts again; below the smallest readable size, the remaining words
 * are left out of the drawing (the list read aloud still has them).
 */
export function layoutCloud(
  input: { text: string; count: number }[],
  mask: CloudMask,
  measure: CloudMeasure,
  { minSize = 34 }: { minSize?: number } = {},
): CloudLayout {
  const { cols, rows, inside } = mask;
  let area = 0,
    sumX = 0,
    sumY = 0,
    minC = cols,
    maxC = -1,
    minR = rows,
    maxR = -1;
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++)
      if (inside[r * cols + c]) {
        area++;
        sumX += c;
        sumY += r;
        minC = Math.min(minC, c);
        maxC = Math.max(maxC, c);
        minR = Math.min(minR, r);
        maxR = Math.max(maxR, r);
      }
  const margin = 4 * CELL;
  const viewBox: CloudLayout["viewBox"] = area
    ? [
        minC * CELL - margin,
        minR * CELL - margin,
        (maxC - minC + 1) * CELL + 2 * margin,
        (maxR - minR + 1) * CELL + 2 * margin,
      ]
    : [0, 0, CLOUD_WIDTH, CLOUD_HEIGHT];
  const ranked = [...input]
    .filter((w) => w.text.trim())
    .sort((a, b) => b.count - a.count || a.text.localeCompare(b.text));
  if (!area || !ranked.length) return { words: [], viewBox };
  const top = ranked[0].count;
  const metrics = ranked.map((w) => measure(w.text));
  const weight = ranked.map((w) => 0.26 + 0.74 * (w.count / top) ** 0.65);
  // A first scale too large to fit, shrunk step by step until every word fits, then the cap that
  // keeps the leading word inside the width and height of the shape.
  const shapeArea = area * CELL * CELL;
  const textArea = ranked.reduce(
    (sum, _, i) =>
      sum +
      metrics[i].width *
        (metrics[i].ascent + metrics[i].descent) *
        weight[i] ** 2,
    0,
  );
  const shapeWidth = (maxC - minC + 1) * CELL,
    shapeHeight = (maxR - minR + 1) * CELL;
  let scale = Math.min(
    Math.sqrt((1.4 * shapeArea) / textArea),
    (0.7 * shapeWidth) / (metrics[0].width * weight[0]),
    (0.34 * shapeHeight) / weight[0],
  );
  const centreX = (sumX / area + 0.5) * CELL,
    centreY = (sumY / area + 0.5) * CELL;
  const blocked = new Uint8Array(cols * rows);
  const table = new Int32Array((cols + 1) * (rows + 1));
  const rebuild = () => {
    for (let r = 0; r < rows; r++) {
      let line = 0;
      for (let c = 0; c < cols; c++) {
        line += inside[r * cols + c] && !blocked[r * cols + c] ? 0 : 1;
        table[(r + 1) * (cols + 1) + c + 1] =
          table[r * (cols + 1) + c + 1] + line;
      }
    }
  };
  const cells = (x: number, y: number, w: number, h: number) => {
    const c0 = Math.floor(x / CELL),
      r0 = Math.floor(y / CELL),
      c1 = Math.ceil((x + w) / CELL),
      r1 = Math.ceil((y + h) / CELL);
    if (c0 < 0 || r0 < 0 || c1 > cols || r1 > rows) return null;
    return [c0, r0, c1, r1] as const;
  };
  const free = (x: number, y: number, w: number, h: number) => {
    const box = cells(x, y, w, h);
    if (!box) return false;
    const [c0, r0, c1, r1] = box,
      W = cols + 1;
    return (
      table[r1 * W + c1] -
        table[r0 * W + c1] -
        table[r1 * W + c0] +
        table[r0 * W + c0] ===
      0
    );
  };
  const spiral = function* () {
    const step = CELL * 1.5,
      ring = (CELL * 2.2) / (2 * Math.PI),
      aspect = shapeWidth / shapeHeight,
      limit = Math.hypot(shapeWidth, shapeHeight);
    for (let t = 0, r = 0; r < limit;) {
      yield [
        centreX + r * Math.cos(t) * Math.sqrt(aspect),
        centreY + (r * Math.sin(t)) / Math.sqrt(aspect),
      ] as const;
      t += step / Math.max(r, step);
      r = ring * t;
    }
  };
  for (let attempt = 0; attempt < 20; attempt++) {
    blocked.fill(0);
    rebuild();
    const placed: CloudWord[] = [];
    let missed = false;
    for (let i = 0; i < ranked.length; i++) {
      const size = Math.max(minSize, scale * weight[i]);
      const m = metrics[i];
      const pad = size * 0.06;
      const w = m.width * size + 2 * pad,
        h = (m.ascent + m.descent) * size + 2 * pad;
      // Most words lie flat; one in four of the smaller ones prefers to stand,
      // and any word may try the other way when its own finds no room.
      const prefersVertical = i >= 3 && hash(ranked[i].text) % 4 === 0;
      const orientations = prefersVertical
        ? [true, false]
        : i < 3
          ? [false]
          : [false, true];
      let spot: CloudWord | undefined;
      for (const vertical of orientations) {
        const bw = vertical ? h : w,
          bh = vertical ? w : h;
        for (const [px, py] of spiral()) {
          const x = px - bw / 2,
            y = py - bh / 2;
          if (!free(x, y, bw, bh)) continue;
          spot = {
            text: ranked[i].text,
            count: ranked[i].count,
            size: Math.round(size * 10) / 10,
            x,
            y,
            width: bw,
            height: bh,
            originX: vertical ? x + pad + m.ascent * size : x + pad,
            originY: vertical ? y + bh - pad : y + pad + m.ascent * size,
            vertical,
            tone:
              ranked[i].count === top || i < 2
                ? "accent"
                : i % 2
                  ? "ink"
                  : "muted",
          };
          break;
        }
        if (spot) break;
      }
      if (!spot) {
        // Shrinking helps only while this word is above the smallest size.
        if (scale * weight[i] > minSize && attempt < 19) {
          missed = true;
          break;
        }
        continue;
      }
      placed.push(spot);
      const box = cells(spot.x, spot.y, spot.width, spot.height)!;
      for (let r = box[1]; r < box[3]; r++)
        blocked.fill(1, r * cols + box[0], r * cols + box[2]);
      rebuild();
    }
    if (!missed) return { words: placed, viewBox };
    scale *= 0.93;
  }
  return { words: [], viewBox };
}
