import { avatarGlyph } from "../ui/avatar/Avatar.tsx";
import { isAvatar } from "../../shared/avatar.ts";
import type { Score } from "../../shared/contracts.ts";

/** Portrait format accepted by Instagram feeds and most messaging apps. */
export const KEEPSAKE = { width: 1080, height: 1350 };

const colors = {
  paper: "#13172c",
  panel: "#202641",
  soft: "#303956",
  ink: "#f7f7ff",
  muted: "#c0c9e2",
  line: "#424c70",
  citrus: "#dbf780",
  aqua: "#8ae6da",
  lilac: "#c1b3ff",
  apricot: "#ffbc84",
  berry: "#ffabc6",
  sky: "#a4caff",
  silver: "#d3d6e2",
  silverDeep: "#7d8499",
  tileInk: "#172039",
};
const avatarFill: Record<string, string> = {
  sun: "#ffcf63",
  coral: "#ffa079",
  sky: "#8ed9ff",
  mint: "#8fe3b3",
  violet: "#c4adff",
  rose: "#ffa9ce",
};
const font = (weight: number, size: number) =>
  `${weight} ${size}px Inter, "Helvetica Neue", Arial, sans-serif`;
const emojiFont = (size: number) =>
  `${size}px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif`;
const trophyPaths = [
  "M6 9H4.5a2.5 2.5 0 0 1 0-5H6",
  "M18 9h1.5a2.5 2.5 0 0 0 0-5H18",
  "M4 22h16",
  "M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22",
  "M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22",
  "M18 2H6v7a6 6 0 0 0 12 0V2Z",
];

export interface KeepsakeText {
  finalLeaderboard: string;
  participants: (n: number) => string;
  rankOf: (rank: number, total: number) => string;
  ordinal: (rank: number) => string;
  approved: (done: number, total: number) => string;
  date: string;
}

function wrap(
  ctx: CanvasRenderingContext2D,
  text: string,
  width: number,
  lines: number,
) {
  const words = text.split(/\s+/);
  const out: string[] = [];
  let line = "";
  for (const word of words) {
    const next = line ? line + " " + word : word;
    if (ctx.measureText(next).width <= width) line = next;
    else {
      if (line) out.push(line);
      line = word;
    }
    if (out.length === lines) break;
  }
  if (out.length < lines && line) out.push(line);
  if (out.length === lines && words.join(" ") !== out.join(" ")) {
    let last = out[lines - 1];
    while (last && ctx.measureText(last + "…").width > width)
      last = last.slice(0, -1);
    out[lines - 1] = last + "…";
  }
  return out;
}

function fit(ctx: CanvasRenderingContext2D, text: string, width: number) {
  if (ctx.measureText(text).width <= width) return text;
  let t = text;
  while (t && ctx.measureText(t + "…").width > width) t = t.slice(0, -1);
  return t + "…";
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number | number[],
) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

function confetti(ctx: CanvasRenderingContext2D) {
  const palette = [
    colors.citrus,
    colors.aqua,
    colors.lilac,
    colors.apricot,
    colors.berry,
    colors.sky,
  ];
  let seed = 7;
  const rand = () => (seed = (seed * 9301 + 49297) % 233280) / 233280;
  for (let i = 0; i < 70; i++) {
    const x = rand() * KEEPSAKE.width;
    const y = rand() * 420;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rand() * Math.PI);
    ctx.globalAlpha = 0.25 + rand() * 0.45;
    ctx.fillStyle = palette[i % palette.length];
    ctx.fillRect(-7, -3, 14, 6);
    ctx.restore();
  }
}

function avatar(
  ctx: CanvasRenderingContext2D,
  score: Pick<Score, "avatar" | "name">,
  cx: number,
  cy: number,
  r: number,
  ring?: [string, string],
  glow = 0,
) {
  if (ring) {
    const g = ctx.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
    g.addColorStop(0, ring[0]);
    g.addColorStop(1, ring[1]);
    ctx.save();
    if (glow) {
      ctx.shadowColor = ring[0];
      ctx.shadowBlur = glow;
    }
    ctx.beginPath();
    ctx.arc(cx, cy, r + r * 0.09, 0, Math.PI * 2);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.restore();
    ctx.beginPath();
    ctx.arc(cx, cy, r + r * 0.03, 0, Math.PI * 2);
    ctx.fillStyle = colors.paper;
    ctx.fill();
  }
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = isAvatar(score.avatar)
    ? avatarFill[score.avatar.color]
    : colors.soft;
  ctx.fill();
  const glyph = avatarGlyph(score.avatar);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  if (glyph) {
    ctx.font = emojiFont(r * 1.05);
    ctx.fillText(glyph, cx, cy + r * 0.06);
  } else {
    ctx.fillStyle = colors.tileInk;
    ctx.font = font(800, r * 0.9);
    ctx.fillText(
      Array.from(score.name.trim())[0]?.toUpperCase() ?? "",
      cx,
      cy + r * 0.04,
    );
  }
}

function trophy(
  ctx: CanvasRenderingContext2D,
  cx: number,
  top: number,
  size: number,
) {
  ctx.save();
  ctx.translate(cx - size / 2, top);
  ctx.scale(size / 24, size / 24);
  ctx.strokeStyle = colors.citrus;
  ctx.lineWidth = 2;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.shadowColor = colors.citrus;
  ctx.shadowBlur = 18;
  for (const d of trophyPaths) ctx.stroke(new Path2D(d));
  ctx.restore();
}

function frame(
  ctx: CanvasRenderingContext2D,
  title: string,
  text: KeepsakeText,
) {
  const { width } = KEEPSAKE;
  ctx.fillStyle = colors.paper;
  ctx.fillRect(0, 0, width, KEEPSAKE.height);
  confetti(ctx);
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left";
  ctx.fillStyle = colors.ink;
  ctx.font = font(800, 40);
  ctx.fillText("Joumble", 72, 104);
  ctx.textAlign = "right";
  ctx.fillStyle = colors.muted;
  ctx.font = font(600, 28);
  ctx.fillText(text.date, width - 72, 104);
  ctx.textAlign = "left";
  ctx.fillStyle = colors.ink;
  ctx.font = font(800, 54);
  const lines = wrap(ctx, title, width - 144, 2);
  lines.forEach((line, i) => ctx.fillText(line, 72, 200 + i * 64));
  return 200 + (lines.length - 1) * 64;
}

function footer(ctx: CanvasRenderingContext2D, label: string) {
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = colors.muted;
  ctx.font = font(600, 28);
  ctx.fillText(label, KEEPSAKE.width / 2, KEEPSAKE.height - 56);
}

const rings: [string, string][] = [
  [colors.citrus, colors.aqua],
  [colors.lilac, colors.aqua],
  [colors.silver, colors.silverDeep],
];
const rankGlow = [
  { color: colors.citrus, blur: 48 },
  { color: colors.lilac, blur: 26 },
  { color: colors.silver, blur: 12 },
];

export async function drawPodium(
  canvas: HTMLCanvasElement,
  title: string,
  scores: Score[],
  text: KeepsakeText,
) {
  await document.fonts?.ready;
  canvas.width = KEEPSAKE.width;
  canvas.height = KEEPSAKE.height;
  const ctx = canvas.getContext("2d")!;
  const bottom = frame(ctx, title, text);
  ctx.fillStyle = colors.citrus;
  ctx.font = font(800, 30);
  ctx.textAlign = "left";
  ctx.fillText(text.finalLeaderboard.toUpperCase(), 72, bottom + 64);

  const top3 = scores.slice(0, 3);
  const base = 1010;
  const cols = [
    { i: 1, x: 250, w: 250, h: 190, r: 66 },
    { i: 0, x: 540, w: 280, h: 260, r: 86 },
    { i: 2, x: 830, w: 250, h: 150, r: 58 },
  ];
  for (const c of cols) {
    const s = top3[c.i];
    if (!s) continue;
    const left = c.x - c.w / 2;
    roundRect(ctx, left, base - c.h, c.w, c.h, [24, 24, 0, 0]);
    ctx.fillStyle = c.i === 0 ? colors.soft : colors.panel;
    ctx.fill();
    const g = rankGlow[c.i];
    ctx.save();
    ctx.shadowColor = g.color;
    ctx.shadowBlur = g.blur;
    ctx.fillStyle = g.color;
    ctx.globalAlpha = c.i === 0 ? 1 : c.i === 1 ? 0.8 : 0.6;
    ctx.font = font(800, c.h * 0.55);
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.fillText(String(s.rank), c.x, base - c.h + 18);
    ctx.restore();
    const cy = base - c.h - 120 - c.r;
    avatar(ctx, s, c.x, cy, c.r, rings[c.i], c.i === 0 ? 40 : 0);
    if (c.i === 0) trophy(ctx, c.x, cy - c.r - 84, 64);
    ctx.textAlign = "center";
    ctx.textBaseline = "alphabetic";
    ctx.fillStyle = c.i === 0 ? colors.citrus : colors.ink;
    ctx.font = font(800, c.i === 0 ? 40 : 32);
    ctx.fillText(fit(ctx, s.name, c.w + 20), c.x, cy + c.r + 58);
    ctx.fillStyle = colors.muted;
    ctx.font = font(700, 28);
    ctx.fillText(`${s.score} pts`, c.x, cy + c.r + 98);
  }

  const rest = scores.slice(3, 6);
  rest.forEach((s, i) => {
    const y = base + 36 + i * 70;
    roundRect(ctx, 72, y, KEEPSAKE.width - 144, 60, 16);
    ctx.fillStyle = colors.panel;
    ctx.fill();
    ctx.textBaseline = "middle";
    ctx.textAlign = "right";
    ctx.fillStyle = colors.muted;
    ctx.font = font(800, 26);
    ctx.fillText(String(s.rank), 132, y + 30);
    avatar(ctx, s, 172, y + 30, 20);
    ctx.textAlign = "left";
    ctx.fillStyle = colors.ink;
    ctx.font = font(600, 28);
    ctx.fillText(fit(ctx, s.name, 640), 210, y + 31);
    ctx.textAlign = "right";
    ctx.font = font(800, 28);
    ctx.fillText(`${s.score} pts`, KEEPSAKE.width - 100, y + 31);
  });
  footer(ctx, text.participants(scores.length));
}

export async function drawPersonal(
  canvas: HTMLCanvasElement,
  title: string,
  me: Score,
  total: number,
  done: number,
  challenges: number,
  text: KeepsakeText,
) {
  await document.fonts?.ready;
  canvas.width = KEEPSAKE.width;
  canvas.height = KEEPSAKE.height;
  const ctx = canvas.getContext("2d")!;
  frame(ctx, title, text);
  const top = me.rank <= 3 ? me.rank - 1 : -1;
  const cx = KEEPSAKE.width / 2;
  avatar(
    ctx,
    me,
    cx,
    560,
    170,
    top >= 0 ? rings[top] : [colors.line, colors.soft],
    top === 0 ? 60 : 0,
  );
  if (top === 0) trophy(ctx, cx, 300, 90);
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = colors.ink;
  ctx.font = font(800, 64);
  ctx.fillText(fit(ctx, me.name, 900), cx, 820);
  ctx.save();
  const glow = top >= 0 ? rankGlow[top] : { color: colors.citrus, blur: 30 };
  ctx.shadowColor = glow.color;
  ctx.shadowBlur = glow.blur + 10;
  ctx.fillStyle = top >= 1 ? glow.color : colors.citrus;
  ctx.font = font(800, 190);
  ctx.fillText(text.ordinal(me.rank), cx, 1020);
  ctx.restore();
  ctx.fillStyle = colors.muted;
  ctx.font = font(600, 34);
  ctx.fillText(text.rankOf(me.rank, total), cx, 1080);
  roundRect(ctx, cx - 300, 1120, 600, 96, 48);
  ctx.fillStyle = colors.panel;
  ctx.fill();
  ctx.fillStyle = colors.ink;
  ctx.font = font(800, 38);
  ctx.textBaseline = "middle";
  ctx.fillText(
    `${me.score} pts · ${text.approved(done, challenges)}`,
    cx,
    1169,
  );
  footer(ctx, "joumble");
}
