/**
 * Colour pairing check for every stylesheet in src/.
 *
 *   node --experimental-strip-types scripts/contrast-check.ts
 *
 * Three rules, enforced by tests/contrast.test.ts:
 * - a rule that paints a background also sets the text colour, so a surface
 *   never borrows a colour chosen for another surface;
 * - that pair reaches WCAG AA: 4.5:1, or 3:1 for a rule marked
 *   `/* contrast: large *\/` (large text, icons, borders of controls);
 * - a generic element rule (button, a, input…) that sets a colour sits inside
 *   :where(), so it can never outrank a component's own pair.
 *
 * A rule painting a surface without any text (a dot, a bar, a ring) says so
 * with `/* contrast: no text *\/`; a translucent surface names what it sits
 * on with `/* contrast: over var(--color-action) *\/`. Colours are resolved through the custom
 * properties, in the light theme and again in the dark quiz theme.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import postcss, { type Rule } from "postcss";

const root = new URL("..", import.meta.url).pathname;

type RGBA = [number, number, number, number];
export interface Issue {
  file: string;
  line: number;
  selector: string;
  kind: "unpaired" | "contrast" | "generic";
  detail: string;
}

function stylesheets(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return stylesheets(path);
    return name.endsWith(".css") ? [path] : [];
  });
}

const named: Record<string, RGBA> = {
  white: [255, 255, 255, 1],
  black: [0, 0, 0, 1],
  transparent: [0, 0, 0, 0],
};

function splitTop(value: string, separator: string) {
  const parts: string[] = [];
  let depth = 0;
  let current = "";
  for (const char of value) {
    if (char === "(") depth++;
    if (char === ")") depth--;
    if (char === separator && depth === 0) {
      parts.push(current.trim());
      current = "";
    } else current += char;
  }
  parts.push(current.trim());
  return parts;
}

type Env = Map<string, string>;

function resolve(value: string, env: Env, depth = 0): string | null {
  if (depth > 20) return null;
  const match = value.match(
    /var\(\s*(--[\w-]+)\s*(?:,\s*([^()]*(?:\([^()]*\))?[^()]*))?\)/,
  );
  if (!match) return value;
  const replacement = env.get(match[1]) ?? match[2];
  if (replacement === undefined) return null;
  return resolve(value.replace(match[0], replacement.trim()), env, depth + 1);
}

export function parseColor(input: string, env: Env): RGBA | null {
  const value = resolve(input.trim(), env)?.trim().toLowerCase();
  if (!value) return null;
  if (value in named) return named[value];
  const hex = value.match(/^#([0-9a-f]{3,8})$/);
  if (hex) {
    let h = hex[1];
    if (h.length <= 4) h = [...h].map((c) => c + c).join("");
    const n = (i: number) => parseInt(h.slice(i, i + 2), 16);
    return [n(0), n(2), n(4), h.length === 8 ? n(6) / 255 : 1];
  }
  const rgb = value.match(/^rgba?\(([^)]*)\)$/);
  if (rgb) {
    const parts = rgb[1].split(/[\s,/]+/).filter(Boolean);
    const alpha =
      parts[3] === undefined
        ? 1
        : parts[3].endsWith("%")
          ? parseFloat(parts[3]) / 100
          : +parts[3];
    return [+parts[0], +parts[1], +parts[2], alpha];
  }
  const mix = value.match(/^color-mix\(in srgb,(.*)\)$/);
  if (mix) {
    const [a, b] = splitTop(mix[1], ",");
    const weight = (part: string) => {
      const p = part.match(/\s(\d+(?:\.\d+)?)%$/);
      return {
        color: p ? part.slice(0, p.index) : part,
        share: p ? +p[1] / 100 : null,
      };
    };
    const first = weight(a);
    const second = weight(b);
    const p1 = first.share ?? (second.share === null ? 0.5 : 1 - second.share);
    const p2 = second.share ?? 1 - p1;
    const c1 = parseColor(first.color, env);
    const c2 = parseColor(second.color, env);
    if (!c1 || !c2) return null;
    // Premultiplied mix, as browsers do.
    const alpha = c1[3] * p1 + c2[3] * p2;
    if (alpha === 0) return [0, 0, 0, 0];
    const channel = (i: number) =>
      (c1[i] * c1[3] * p1 + c2[i] * c2[3] * p2) / alpha;
    return [channel(0), channel(1), channel(2), alpha];
  }
  return null;
}

function over(top: RGBA, bottom: RGBA): RGBA {
  const a = top[3];
  return [0, 1, 2]
    .map((i) => top[i] * a + bottom[i] * (1 - a))
    .concat(1) as RGBA;
}
function luminance([r, g, b]: RGBA) {
  const f = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}
export function ratio(a: RGBA, b: RGBA) {
  const [l1, l2] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (l1 + 0.05) / (l2 + 0.05);
}

/** The background colour a declaration paints, or null if it paints none we can read. */
function backgroundOf(rule: Rule): string | null {
  let found: string | null = null;
  rule.walkDecls(/^background(-color)?$/, (decl) => {
    if (decl.parent !== rule) return;
    if (/url\(|gradient\(/.test(decl.value)) return;
    const layers = splitTop(decl.value, " ").filter(
      (part) => !/^(no-repeat|center|padding-box|border-box)$/.test(part),
    );
    found = decl.prop === "background-color" ? decl.value : layers.join(" ");
  });
  return found;
}
function own(rule: Rule, prop: string) {
  let value: string | null = null;
  rule.each((node) => {
    if (node.type === "decl" && node.prop === prop) value = node.value;
  });
  return value as string | null;
}
function marked(rule: Rule, word: string) {
  let hit = false;
  rule.each((node) => {
    if (node.type === "comment" && node.text.includes("contrast: " + word))
      hit = true;
  });
  return hit;
}

// A whole area's reset: one scope class (or the page) then a bare element.
const generic =
  /^(?:(?:\.[\w-]+|body|html|:root)\s+)?(button|a|input|select|textarea|label|p|span|li|small|strong|em|b|dt|dd|th|td|code|figcaption|h[1-6])(:[\w-]+(\([^)]*\))?)*$/;
/** The selector of the resting state a :hover or [aria-…] rule refines. */
const state =
  /:(hover|focus-visible|focus-within|focus|active|enabled|checked)|:not\([^)]*\)|\[(aria|data)-[^\]]*\]|\.is-[\w-]+/g;

export function audit(): Issue[] {
  const files = stylesheets(join(root, "src"));
  const sheets = files.map((file) => ({
    file,
    css: postcss.parse(readFileSync(file, "utf8"), { from: file }),
  }));

  // Custom properties. The quiz and challenge screens carry their own theme,
  // which re-points the shared roles (--color-ink…) at its own colours; their
  // dark variant then changes those colours. Everything else reads :root.
  const base: Env = new Map();
  const themed: Env = new Map();
  const dark: Env = new Map();
  for (const { css } of sheets)
    css.walkDecls(/^--/, (decl) => {
      const selector =
        decl.parent?.type === "rule"
          ? (decl.parent as Rule).selector.trim()
          : ":root";
      if (/data-theme="dark"/.test(selector)) dark.set(decl.prop, decl.value);
      else if (/^\.(quiz-theme|croom)$/.test(selector))
        themed.set(decl.prop, decl.value);
      else if (!base.has(decl.prop) || selector === ":root")
        base.set(decl.prop, decl.value);
    });
  const plain: [string, Env][] = [["clair", base]];
  const themes: [string, Env][] = [
    ["quiz clair", new Map([...base, ...themed])],
    ["quiz sombre", new Map([...base, ...themed, ...dark])],
  ];

  // Classes that open many descendant rules wrap a whole area (.marketing, .quiz-theme…).
  const leading = new Map<string, number>();
  const colors = new Map<string, string>();
  for (const { css } of sheets)
    css.walkRules((rule) => {
      for (const selector of rule.selectors) {
        const head = selector.match(/^(\.[\w-]+)\s/)?.[1];
        if (head) leading.set(head, (leading.get(head) ?? 0) + 1);
      }
      const value = own(rule, "color");
      if (value)
        for (const selector of rule.selectors)
          colors.set(selector.trim(), value);
    });
  const scope = (selector: string) => {
    const head = selector.match(/^(\.[\w-]+)\s/)?.[1];
    return !head || (leading.get(head) ?? 0) >= 15;
  };

  const issues: Issue[] = [];
  for (const { file, css } of sheets) {
    css.walkRules((rule) => {
      if (
        rule.parent?.type === "atrule" &&
        /keyframes/.test((rule.parent as { name: string }).name)
      )
        return;
      const where = {
        file: relative(root, file),
        line: rule.source?.start?.line ?? 0,
        selector: rule.selector,
      };
      let color = own(rule, "color");

      if (color !== null && color !== "transparent") {
        const bare = rule.selectors.some(
          (s) =>
            !/:where\(/.test(s) && generic.test(s.trim()) && scope(s.trim()),
        );
        if (bare)
          issues.push({
            ...where,
            kind: "generic",
            detail: `couleur « ${color} » posée sur un élément générique hors de :where()`,
          });
      }

      const background = backgroundOf(rule);
      if (
        background === null ||
        /^(none|transparent|inherit|initial|unset)$/.test(background)
      )
        return;
      if (
        rule.selector.includes("::-webkit") ||
        rule.selector.includes("::backdrop")
      )
        return;
      if (marked(rule, "no text")) return;
      // A hover or selected state keeps the text colour of its resting rule.
      if (color === null) {
        const resting = rule.selectors.map((s) => s.replace(state, "").trim());
        if (
          resting.every(
            (s, i) => s !== rule.selectors[i].trim() && colors.has(s),
          )
        )
          color = colors.get(resting[0])!;
      }
      if (color === null) {
        issues.push({
          ...where,
          kind: "unpaired",
          detail: `fond « ${background} » sans couleur de texte dans la même règle`,
        });
        return;
      }
      if (/^(inherit|currentcolor)$/i.test(color)) {
        issues.push({
          ...where,
          kind: "unpaired",
          detail: `fond « ${background} » avec une couleur héritée`,
        });
        return;
      }
      const minimum = marked(rule, "large") ? 3 : 4.5;
      // The quiz theme exists only on quiz and challenge screens.
      const onThemedScreen =
        /quiz-(play|projection|runtime|theme)|croom/.test(rule.selector) ||
        /quiz-play|quiz-projection|challenge-room/.test(file);
      for (const [name, env] of onThemedScreen ? themes : plain) {
        const bg = parseColor(background, env);
        const fg = parseColor(color, env);
        if (!bg || !fg || bg[3] === 0) continue;
        // A translucent surface names what it sits on: /* contrast: over var(--x) */.
        let under = "var(--color-surface)";
        rule.each((node) => {
          const over =
            node.type === "comment" && node.text.match(/contrast: over (.+)/);
          if (over) under = over[1].trim();
        });
        const surface = parseColor(under, env) ?? [255, 255, 255, 1];
        const base = over(bg, surface);
        const value = ratio(over(fg, base), base);
        if (value < minimum)
          issues.push({
            ...where,
            kind: "contrast",
            detail: `thème ${name} : ${value.toFixed(2)}:1 pour « ${color} » sur « ${background} », ${minimum}:1 attendu`,
          });
      }
    });
  }
  return issues;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const issues = audit();
  const counts = issues.reduce<Record<string, number>>(
    (all, i) => ({ ...all, [i.kind]: (all[i.kind] ?? 0) + 1 }),
    {},
  );
  for (const issue of issues)
    console.log(
      `${issue.kind}\t${issue.file}:${issue.line}\t${issue.selector.replace(/\s+/g, " ")}\t${issue.detail}`,
    );
  console.log(counts);
}
