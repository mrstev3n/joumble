import assert from "node:assert/strict";
import test from "node:test";
import { audit, parseColor, ratio } from "../scripts/contrast-check.ts";

test("le calcul du contraste suit WCAG", () => {
  const env = new Map([
    ["--ink", "#202322"],
    ["--paper", "var(--white)"],
    ["--white", "#fff"],
  ]);
  const white = parseColor("var(--paper)", env)!;
  assert.equal(
    Math.round(ratio(parseColor("#000", env)!, white) * 10) / 10,
    21,
  );
  assert.ok(ratio(parseColor("var(--ink)", env)!, white) > 15);
  const mixed = parseColor("color-mix(in srgb, #000 50%, #fff)", env)!;
  assert.ok(Math.abs(mixed[0] - 127.5) < 1);
});

test("chaque fond a sa couleur de texte et la paire est lisible", () => {
  const issues = audit();
  assert.deepEqual(
    issues.map(
      (issue) =>
        `${issue.file}:${issue.line} ${issue.selector} : ${issue.detail}`,
    ),
    [],
  );
});

test("chaque couleur de réponse porte une encre lisible à distance", async () => {
  const { readFileSync } = await import("node:fs");
  const postcss = (await import("postcss")).default;
  const css = postcss.parse(
    readFileSync(
      new URL("../src/features/quiz-play/quiz-theme.css", import.meta.url),
      "utf8",
    ),
  );
  const pairs = new Map<string, { fill?: string; ink?: string }>();
  css.walkRules(/data-choice-index="\d"\]\)$/, (rule) => {
    const index = rule.selector.match(/data-choice-index="(\d)"/)![1];
    const pair = pairs.get(index) ?? {};
    rule.walkDecls("--choice-fill", (d) => void (pair.fill = d.value));
    rule.walkDecls("--choice-ink", (d) => void (pair.ink = d.value));
    pairs.set(index, pair);
  });
  assert.deepEqual([...pairs.keys()].sort(), ["0", "1", "2", "3", "4", "5"]);
  const env = new Map<string, string>();
  for (const [index, { fill, ink }] of pairs) {
    assert.ok(fill && ink, `choix ${index} : aplat et encre attendus`);
    const value = ratio(parseColor(ink, env)!, parseColor(fill, env)!);
    assert.ok(value >= 4.5, `choix ${index} : ${value.toFixed(2)}:1`);
  }
});
