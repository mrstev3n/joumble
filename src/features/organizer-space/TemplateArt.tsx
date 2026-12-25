import type { ReactNode } from "react";
import type { TemplateMotif, TemplateTheme } from "./template-types.ts";

const INK = "#242725";
const BRAND = "#ce1757";
const WHITE = "#ffffff";

/** A pale ground per theme, so the catalogue reads by subject. */
export const grounds: Record<TemplateTheme, string> = {
  culture: "#fff0f4",
  monde: "#e7f5ee",
  sciences: "#e9efff",
  prevention: "#fff5dc",
  equipe: "#f2edfe",
  atelier: "#f1f1ee",
};

const line = {
  fill: "none",
  stroke: INK,
  strokeWidth: 4,
  strokeLinecap: "round",
  strokeLinejoin: "round",
} as const;
const shape = (fill: string) => ({
  fill,
  stroke: INK,
  strokeWidth: 4,
  strokeLinejoin: "round" as const,
});

const ring = (cx: number, cy: number, r: number, n: number, turn = 0) =>
  Array.from({ length: n }, (_, i) => {
    const a = -Math.PI / 2 + turn + (i * 2 * Math.PI) / n;
    return `${(cx + r * Math.cos(a)).toFixed(1)},${(cy + r * Math.sin(a)).toFixed(1)}`;
  });

const motifs: Record<TemplateMotif, () => ReactNode> = {
  book: () => (
    <>
      <path
        d="M160 60 C135 48 100 46 80 52 L80 134 C100 128 135 130 160 142 Z"
        {...shape(WHITE)}
      />
      <path
        d="M160 60 C185 48 220 46 240 52 L240 134 C220 128 185 130 160 142 Z"
        {...shape(WHITE)}
      />
      <path
        d="M98 74 H142 M98 88 H142 M98 102 H134 M178 88 H222 M178 102 H222 M178 116 H210"
        {...line}
        strokeWidth={3}
      />
      <path d="M200 40 H214 V76 L207 70 L200 76 Z" fill={BRAND} />
    </>
  ),
  camera: () => (
    <>
      <rect x="118" y="46" width="40" height="20" rx="4" fill={INK} />
      <rect x="88" y="60" width="144" height="90" rx="12" {...shape(WHITE)} />
      <circle cx="160" cy="105" r="30" {...shape(BRAND)} />
      <circle cx="160" cy="105" r="12" {...shape(WHITE)} />
      <rect x="200" y="72" width="18" height="10" rx="2" fill={INK} />
    </>
  ),
  speech: () => (
    <>
      <path
        d="M86 44 H174 Q190 44 190 60 V92 Q190 108 174 108 H120 L96 128 L102 108 H86 Q70 108 70 92 V60 Q70 44 86 44 Z"
        {...shape(WHITE)}
      />
      <circle cx="108" cy="76" r="6" fill={INK} />
      <circle cx="130" cy="76" r="6" fill={INK} />
      <circle cx="152" cy="76" r="6" fill={INK} />
      <path
        d="M156 86 H234 Q250 86 250 102 V126 Q250 142 234 142 H226 L232 160 L206 142 H156 Q140 142 140 126 V102 Q140 86 156 86 Z"
        {...shape(BRAND)}
      />
      <path d="M162 108 H226 M162 122 H206" {...line} stroke={WHITE} />
    </>
  ),
  magnifier: () => (
    <>
      <path d="M176 112 L224 154" {...line} strokeWidth={16} />
      <circle
        cx="146"
        cy="84"
        r="42"
        fill={WHITE}
        stroke={INK}
        strokeWidth={8}
      />
      <polygon
        points={ring(146, 84, 18, 10)
          .map((p, i) => (i % 2 ? scale(p, 146, 84, 0.45) : p))
          .join(" ")}
        fill={BRAND}
      />
    </>
  ),
  lock: () => (
    <>
      <path
        d="M128 84 V64 A32 32 0 0 1 192 64 V84"
        {...line}
        strokeWidth={10}
      />
      <rect x="110" y="82" width="100" height="74" rx="10" {...shape(BRAND)} />
      <circle cx="160" cy="112" r="10" fill={WHITE} />
      <rect x="155" y="112" width="10" height="24" rx="4" fill={WHITE} />
    </>
  ),
  globe: () => (
    <>
      <circle cx="160" cy="90" r="58" fill={WHITE} />
      <path
        d="M138 50 C150 44 168 48 170 60 C172 72 158 76 162 88 C166 100 150 108 140 98 C130 88 124 72 128 60 Z"
        fill={BRAND}
      />
      <path
        d="M184 96 C194 92 206 98 204 110 C202 122 188 130 180 122 C172 114 174 100 184 96 Z"
        fill={BRAND}
      />
      <ellipse cx="160" cy="90" rx="24" ry="58" {...line} strokeWidth={3} />
      <path
        d="M102 90 H218 M110 62 Q160 74 210 62 M110 118 Q160 106 210 118"
        {...line}
        strokeWidth={3}
      />
      <circle cx="160" cy="90" r="58" {...line} />
    </>
  ),
  pyramid: () => (
    <>
      <circle cx="90" cy="58" r="14" {...line} />
      <polygon points="196,148 234,88 272,148" {...shape(WHITE)} />
      <polygon points="96,148 160,50 160,148" fill={BRAND} />
      <polygon points="160,50 224,148 160,148" fill={WHITE} />
      <polygon points="96,148 160,50 224,148" {...line} />
      <path d="M56 148 H272" {...line} />
    </>
  ),
  flask: () => (
    <>
      <path
        d="M127 118 H193 L208 142 Q212 150 202 150 H118 Q108 150 112 142 Z"
        fill={BRAND}
      />
      <path
        d="M150 44 V84 L112 142 Q108 150 118 150 H202 Q212 150 208 142 L170 84 V44 M142 44 H178"
        {...line}
      />
      <circle cx="150" cy="134" r="6" fill={WHITE} />
      <circle cx="172" cy="126" r="4" fill={WHITE} />
      <circle cx="186" cy="34" r="6" {...shape(WHITE)} strokeWidth={3} />
      <circle cx="198" cy="18" r="4" {...shape(WHITE)} strokeWidth={3} />
    </>
  ),
  leaf: () => (
    <>
      <path
        d="M100 140 C100 80 150 42 228 42 C228 112 180 140 120 140 Z"
        {...shape(BRAND)}
      />
      <path
        d="M106 134 C140 108 172 84 208 60 M140 112 L136 90 M170 90 L184 74 M156 100 L178 100"
        {...line}
        stroke={WHITE}
      />
      <path d="M100 140 L84 158" {...line} />
    </>
  ),
  ball: () => {
    const outer = ring(160, 90, 36, 5);
    return (
      <>
        <circle cx="160" cy="90" r="56" fill={WHITE} />
        {outer.map((p, i) => {
          const [x, y] = p.split(",").map(Number);
          const ex = 160 + (x - 160) * 1.56;
          const ey = 90 + (y - 90) * 1.56;
          return (
            <path
              key={i}
              d={`M${p} L${ex.toFixed(1)} ${ey.toFixed(1)}`}
              {...line}
              strokeWidth={3}
            />
          );
        })}
        <polygon points={ring(160, 90, 20, 5).join(" ")} fill={BRAND} />
        <path
          d={
            outer
              .map((p, i) => (i ? "L" : "M") + p.replace(",", " "))
              .join(" ") + "Z"
          }
          {...line}
          strokeWidth={3}
        />
        <circle cx="160" cy="90" r="56" {...line} />
      </>
    );
  },
  music: () => (
    <>
      <path
        d="M100 150 H230 M100 136 H230"
        {...line}
        strokeWidth={2}
        stroke="#9aa09d"
      />
      <polygon points="142,56 210,42 210,58 142,72" fill={INK} />
      <path d="M142 58 V128 M210 44 V116" {...line} />
      <ellipse
        cx="128"
        cy="130"
        rx="17"
        ry="12"
        transform="rotate(-20 128 130)"
        {...shape(BRAND)}
      />
      <ellipse
        cx="196"
        cy="118"
        rx="17"
        ry="12"
        transform="rotate(-20 196 118)"
        {...shape(BRAND)}
      />
    </>
  ),
  pen: () => (
    <>
      <rect x="76" y="38" width="124" height="114" rx="6" {...shape(WHITE)} />
      <path
        d="M94 66 H180 M94 82 H184 M94 98 H158 M94 114 H170"
        {...line}
        strokeWidth={3}
      />
      <g transform="rotate(38 214 88)">
        <rect x="202" y="24" width="24" height="12" fill={INK} />
        <rect x="202" y="34" width="24" height="90" {...shape(BRAND)} />
        <polygon points="202,124 226,124 214,148" {...shape(WHITE)} />
        <polygon points="210,140 218,140 214,148" fill={INK} />
      </g>
    </>
  ),
  heart: () => (
    <>
      <path
        d="M160 148 C110 114 86 94 86 70 C86 52 100 40 118 40 C134 40 146 50 160 64 C174 50 186 40 202 40 C220 40 234 52 234 70 C234 94 210 114 160 148 Z"
        {...shape(BRAND)}
      />
      <path
        d="M100 90 H136 L146 70 L160 112 L172 82 L180 90 H220"
        {...line}
        stroke={WHITE}
        strokeWidth={6}
      />
    </>
  ),
  people: () => (
    <>
      <circle cx="104" cy="80" r="15" {...shape(WHITE)} />
      <path d="M76 146 A28 28 0 0 1 132 146 Z" {...shape(WHITE)} />
      <circle cx="216" cy="80" r="15" {...shape(WHITE)} />
      <path d="M188 146 A28 28 0 0 1 244 146 Z" {...shape(WHITE)} />
      <circle cx="160" cy="66" r="19" {...shape(BRAND)} />
      <path d="M124 146 A36 36 0 0 1 196 146 Z" {...shape(BRAND)} />
      <path d="M60 146 H260" {...line} />
    </>
  ),
  badge: () => (
    <>
      <path d="M138 16 L150 50 M182 16 L170 50" {...line} />
      <path
        d="M116 52 H204 Q214 52 214 62 V142 Q214 152 204 152 H116 Q106 152 106 142 V62 Q106 52 116 52 Z"
        {...shape(WHITE)}
      />
      <path d="M108 54 H212 V78 H108 Z" fill={BRAND} />
      <rect x="148" y="44" width="24" height="12" rx="3" fill={INK} />
      <circle cx="160" cy="104" r="14" {...shape(WHITE)} />
      <path d="M130 132 H190" {...line} />
      <path d="M142 142 H178" {...line} strokeWidth={3} stroke="#9aa09d" />
    </>
  ),
  paw: () => (
    <>
      <ellipse cx="160" cy="118" rx="34" ry="28" {...shape(BRAND)} />
      <ellipse cx="114" cy="84" rx="13" ry="17" {...shape(WHITE)} />
      <ellipse cx="142" cy="60" rx="13" ry="17" {...shape(WHITE)} />
      <ellipse cx="178" cy="60" rx="13" ry="17" {...shape(WHITE)} />
      <ellipse cx="206" cy="84" rx="13" ry="17" {...shape(WHITE)} />
    </>
  ),
  checklist: () => (
    <>
      <rect x="102" y="40" width="116" height="118" rx="8" {...shape(WHITE)} />
      <rect x="136" y="30" width="48" height="18" rx="4" fill={INK} />
      {[66, 94].map((y) => (
        <g key={y}>
          <rect x="120" y={y} width="18" height="18" rx="3" fill={BRAND} />
          <path
            d={`M124 ${y + 9} L128 ${y + 13} L134 ${y + 5}`}
            {...line}
            stroke={WHITE}
            strokeWidth={3}
          />
          <path d={`M148 ${y + 9} H200`} {...line} strokeWidth={3} />
        </g>
      ))}
      <rect
        x="120"
        y="122"
        width="18"
        height="18"
        rx="3"
        {...shape(WHITE)}
        strokeWidth={3}
      />
      <path d="M148 131 H188" {...line} strokeWidth={3} />
    </>
  ),
};

function scale(p: string, cx: number, cy: number, k: number) {
  const [x, y] = p.split(",").map(Number);
  return `${(cx + (x - cx) * k).toFixed(1)},${(cy + (y - cy) * k).toFixed(1)}`;
}

/** Every drawing a cover can use, in the order the cover picker shows them. */
export const templateMotifs = Object.keys(motifs) as TemplateMotif[];

/** The drawn cover of a template without a picture of its own. */
export function TemplateArt({
  motif,
  theme,
}: {
  motif: TemplateMotif;
  theme: TemplateTheme;
}) {
  return (
    <svg className="org-format-art" viewBox="0 0 320 180" aria-hidden="true">
      <rect width="320" height="180" rx="6" fill={grounds[theme]} />
      {motifs[motif]()}
    </svg>
  );
}
