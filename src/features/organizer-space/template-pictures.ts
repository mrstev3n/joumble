import type { FlagDrawing, QuizPicture } from "./template-types.ts";

const W = 900;
const H = 600;
const INK = "#242725";
const BRAND = "#ce1757";

const point = (cx: number, cy: number, r: number, angle: number) =>
  [cx + r * Math.cos(angle), cy + r * Math.sin(angle)] as const;
const fixed = ([x, y]: readonly [number, number]) =>
  `${x.toFixed(1)},${y.toFixed(1)}`;

const starPath = (cx: number, cy: number, r: number) => {
  const points: string[] = [];
  for (let i = 0; i < 10; i++)
    points.push(
      fixed(
        point(cx, cy, i % 2 ? r * 0.4 : r, -Math.PI / 2 + (i * Math.PI) / 5),
      ),
    );
  return points.join(" ");
};

function flagShapes(flag: FlagDrawing) {
  const shapes: string[] = [];
  if (flag.direction === "benin") {
    shapes.push(
      `<rect width="${W * 0.4}" height="${H}" fill="${flag.bands[0]}"/>`,
    );
    shapes.push(
      `<rect x="${W * 0.4}" width="${W * 0.6}" height="${H / 2}" fill="${flag.bands[1]}"/>`,
    );
    shapes.push(
      `<rect x="${W * 0.4}" y="${H / 2}" width="${W * 0.6}" height="${H / 2}" fill="${flag.bands[2]}"/>`,
    );
  } else {
    const n = flag.bands.length;
    flag.bands.forEach((color, i) =>
      shapes.push(
        flag.direction === "vertical"
          ? `<rect x="${(W / n) * i}" width="${W / n + 1}" height="${H}" fill="${color}"/>`
          : `<rect y="${(H / n) * i}" width="${W}" height="${H / n + 1}" fill="${color}"/>`,
      ),
    );
  }
  if (flag.disc)
    shapes.push(
      `<circle cx="${W / 2}" cy="${H / 2}" r="${H * 0.3}" fill="${flag.disc.color}"/>`,
    );
  if (flag.star)
    shapes.push(
      `<polygon points="${starPath(W / 2, H / 2, (flag.star.size ?? 0.16) * H)}" fill="${flag.star.color}"/>`,
    );
  // A thin outline keeps white flags visible on a white screen.
  shapes.push(
    `<rect x="1" y="1" width="${W - 2}" height="${H - 2}" fill="none" stroke="#c9ccd1" stroke-width="2"/>`,
  );
  return shapes;
}

/** A clock face: numbers, an ink hour hand and a raspberry minute hand. */
function clockShapes(hours: number, minutes: number) {
  const [cx, cy, r] = [W / 2, H / 2, 260];
  const shapes = [
    `<circle cx="${cx}" cy="${cy}" r="${r}" fill="#fff" stroke="${INK}" stroke-width="14"/>`,
  ];
  for (let i = 0; i < 60; i++) {
    const angle = (i * Math.PI) / 30;
    const long = i % 5 === 0;
    const [x1, y1] = point(cx, cy, r - (long ? 40 : 22), angle);
    const [x2, y2] = point(cx, cy, r - 12, angle);
    shapes.push(
      `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${INK}" stroke-width="${long ? 9 : 4}" stroke-linecap="round"/>`,
    );
  }
  for (let n = 1; n <= 12; n++) {
    const [x, y] = point(cx, cy, r - 88, -Math.PI / 2 + (n * Math.PI) / 6);
    shapes.push(
      `<text x="${x.toFixed(1)}" y="${(y + 19).toFixed(1)}" font-family="Arial, Helvetica, sans-serif" font-size="54" font-weight="700" text-anchor="middle" fill="${INK}">${n}</text>`,
    );
  }
  const hand = (turn: number, length: number, width: number, color: string) => {
    const [x, y] = point(cx, cy, length, -Math.PI / 2 + turn * 2 * Math.PI);
    return `<line x1="${cx}" y1="${cy}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}" stroke="${color}" stroke-width="${width}" stroke-linecap="round"/>`;
  };
  shapes.push(hand(((hours % 12) + minutes / 60) / 12, 125, 24, INK));
  shapes.push(hand(minutes / 60, 200, 14, BRAND));
  shapes.push(`<circle cx="${cx}" cy="${cy}" r="18" fill="${INK}"/>`);
  return shapes;
}

/** A regular polygon standing on one side, with its corners marked. */
function polygonShapes(sides: number) {
  const [cx, cy, r] = [W / 2, H / 2 + 20, 250];
  const start = Math.PI / 2 + Math.PI / sides;
  const corners = Array.from({ length: sides }, (_, i) =>
    point(cx, cy, r, start + (i * 2 * Math.PI) / sides),
  );
  return [
    `<polygon points="${corners.map(fixed).join(" ")}" fill="${BRAND}" stroke="${INK}" stroke-width="12" stroke-linejoin="round"/>`,
    ...corners.map(
      ([x, y]) =>
        `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="14" fill="#fff" stroke="${INK}" stroke-width="6"/>`,
    ),
  ];
}

/** A disc cut into equal parts, the first ones coloured. */
function fractionShapes(parts: number, filled: number) {
  const [cx, cy, r] = [W / 2, H / 2, 250];
  const shapes: string[] = [];
  for (let i = 0; i < parts; i++) {
    const from = -Math.PI / 2 + (i * 2 * Math.PI) / parts;
    const to = from + (2 * Math.PI) / parts;
    const [x1, y1] = point(cx, cy, r, from);
    const [x2, y2] = point(cx, cy, r, to);
    shapes.push(
      `<path d="M${cx} ${cy} L${x1.toFixed(1)} ${y1.toFixed(1)} A${r} ${r} 0 0 1 ${x2.toFixed(1)} ${y2.toFixed(1)} Z" fill="${i < filled ? BRAND : "#fff"}" stroke="${INK}" stroke-width="10" stroke-linejoin="round"/>`,
    );
  }
  return shapes;
}

const flame = (color: string, scale = 1) =>
  `<path transform="translate(450 300) scale(${scale})" d="M0 -150 C70 -80 110 -10 85 60 C70 105 35 130 0 130 C-35 130 -70 105 -85 60 C-100 15 -80 -30 -45 -60 C-45 -20 -25 5 0 10 C-10 -45 -20 -100 0 -150 Z" fill="${color}"/>`;

/** Safety signs following the shapes and colours of ISO 7010. */
function signShapes(sign: Extract<QuizPicture, { kind: "sign" }>["sign"]) {
  switch (sign) {
    case "danger":
      return [
        `<polygon points="450,70 715,525 185,525" fill="#f9c80e" stroke="${INK}" stroke-width="36" stroke-linejoin="round"/>`,
        `<rect x="428" y="215" width="44" height="170" rx="22" fill="${INK}"/>`,
        `<circle cx="450" cy="440" r="28" fill="${INK}"/>`,
      ];
    case "forbidden":
      return [
        `<circle cx="450" cy="300" r="245" fill="#fff"/>`,
        flame(INK, 0.95),
        `<circle cx="450" cy="300" r="215" fill="none" stroke="#c8102e" stroke-width="60"/>`,
        `<line x1="298" y1="148" x2="602" y2="452" stroke="#c8102e" stroke-width="60"/>`,
      ];
    case "mandatory":
      return [
        `<circle cx="450" cy="300" r="245" fill="#005387"/>`,
        `<rect x="425" y="160" width="50" height="190" rx="25" fill="#fff"/>`,
        `<circle cx="450" cy="415" r="31" fill="#fff"/>`,
      ];
    case "first-aid":
      return [
        `<rect x="205" y="55" width="490" height="490" rx="28" fill="#009a44"/>`,
        `<path d="M390 145 H510 V240 H605 V360 H510 V455 H390 V360 H295 V240 H390 Z" fill="#fff"/>`,
      ];
    case "fire":
      return [
        `<rect x="205" y="55" width="490" height="490" rx="28" fill="#c8102e"/>`,
        flame("#fff"),
      ];
    case "exit":
      return [
        `<rect x="90" y="110" width="720" height="380" rx="28" fill="#009a44"/>`,
        `<rect x="560" y="165" width="170" height="270" fill="none" stroke="#fff" stroke-width="22"/>`,
        `<path d="M170 300 H450 M375 220 L465 300 L375 380" fill="none" stroke="#fff" stroke-width="40" stroke-linecap="round" stroke-linejoin="round"/>`,
      ];
  }
}

function drawingShapes(picture: Exclude<QuizPicture, { kind: "flag" }>) {
  return picture.kind === "clock"
    ? clockShapes(picture.hours, picture.minutes)
    : picture.kind === "polygon"
      ? polygonShapes(picture.sides)
      : picture.kind === "fraction"
        ? fractionShapes(picture.parts, picture.filled)
        : signShapes(picture.sign);
}

/** SVG markup of a question picture at 900 × 600. */
export function pictureSvg(picture: QuizPicture) {
  const shapes =
    picture.kind === "flag"
      ? flagShapes(picture)
      : [
          `<rect width="${W}" height="${H}" fill="#fff"/>`,
          ...drawingShapes(picture),
        ];
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${shapes.join("")}</svg>`;
}

/**
 * The picture on a 16:9 catalogue card: a flag fills it, a drawing sits in
 * the middle of the theme's ground.
 */
export function pictureCoverSvg(picture: QuizPicture, ground: string) {
  if (picture.kind === "flag")
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 47 ${W} 506" preserveAspectRatio="xMidYMid slice">${flagShapes(picture).join("")}</svg>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 180"><rect width="320" height="180" rx="6" fill="${ground}"/><svg x="20" y="6" width="280" height="168" viewBox="0 0 ${W} ${H}">${drawingShapes(picture).join("")}</svg></svg>`;
}

/** Rasterises a picture into a PNG file the quiz media import accepts. */
export async function pictureFile(
  picture: QuizPicture,
  name: string,
): Promise<File> {
  const url = URL.createObjectURL(
    new Blob([pictureSvg(picture)], { type: "image/svg+xml" }),
  );
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = W;
    canvas.height = H;
    canvas.getContext("2d")!.drawImage(image, 0, 0);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/png"),
    );
    if (!blob) throw new Error("invalid_media");
    return new File([blob], name, { type: "image/png" });
  } finally {
    URL.revokeObjectURL(url);
  }
}
