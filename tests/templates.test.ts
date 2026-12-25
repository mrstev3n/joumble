import { test } from "node:test";
import assert from "node:assert/strict";
import {
  challengeFromTemplate,
  pictureSvg,
  quizFromTemplate,
  templates,
  templateThemes,
} from "../src/features/organizer-space/templates.ts";
import {
  quizLaunchIssues,
  validateQuizShape,
} from "../worker/quiz/validation.ts";

const locales = ["fr", "en"] as const;

/** Every text of a template, in both languages. */
function strings(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (Array.isArray(value)) return value.flatMap(strings);
  if (value && typeof value === "object")
    return Object.values(value).flatMap(strings);
  return [];
}

test("the catalogue has unique ids and every theme is used", () => {
  const ids = templates.map((tpl) => tpl.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const theme of templateThemes)
    assert.ok(
      templates.some((tpl) => tpl.theme === theme.id),
      `theme ${theme.id} has no template`,
    );
  assert.ok(templates.length >= 20);
});

test("templates are written in both languages without em dashes", () => {
  for (const tpl of templates) {
    for (const locale of locales) {
      assert.ok(tpl.title[locale].trim(), `${tpl.id} title ${locale}`);
      assert.ok(tpl.summary[locale].trim(), `${tpl.id} summary ${locale}`);
    }
    for (const value of strings(tpl))
      assert.ok(!value.includes("—"), `${tpl.id}: ${value}`);
  }
});

test("every quiz template becomes a valid quiz the server accepts", () => {
  for (const tpl of templates) {
    if (tpl.kind !== "quiz") continue;
    const images = new Map<number, { id: string; version: number }>();
    tpl.questions.forEach((q, index) => {
      assert.ok(q.correct >= 0 && q.correct < q.choices.length, tpl.id);
      assert.ok(q.choices.length >= 2 && q.choices.length <= 6, tpl.id);
      for (const locale of locales) {
        const labels = q.choices.map((choice) => choice[locale]);
        assert.equal(new Set(labels).size, labels.length, `${tpl.id} ${index}`);
      }
      // Image quizzes show a drawing or a photo on every question, described for all.
      assert.equal(
        Boolean(q.picture || q.photo),
        tpl.media === "images",
        tpl.id,
      );
      assert.ok(
        !(q.picture && q.photo),
        `${tpl.id} ${index} picture and photo`,
      );
      if (q.photo)
        assert.ok(
          /^wikimedia:\d{1,12}$/.test(q.photo.image) &&
            q.photo.credit.includes("Wikimedia Commons"),
          `${tpl.id} ${index} photo id`,
        );
      if (q.picture || q.photo) {
        assert.ok(q.alt?.fr && q.alt.en, `${tpl.id} ${index} alt`);
        images.set(index, { id: crypto.randomUUID(), version: 1 });
      }
    });
    for (const locale of locales) {
      const content = quizFromTemplate(tpl, locale, images);
      validateQuizShape(content);
      assert.deepEqual(quizLaunchIssues(content), [], tpl.id);
    }
  }
});

test("every challenge template asks for the proof its format announces", () => {
  for (const tpl of templates) {
    if (tpl.kind !== "challenge") continue;
    const made = challengeFromTemplate(tpl, "fr");
    assert.ok(made.config.tasks.length >= 3, tpl.id);
    for (const task of made.config.tasks) {
      assert.ok(task.points > 0);
      assert.equal(task.proof, tpl.media);
    }
  }
});

test("question pictures are drawn as finite SVG", () => {
  for (const tpl of templates) {
    if (tpl.kind !== "quiz") continue;
    for (const q of tpl.questions) {
      if (!q.picture) continue;
      const svg = pictureSvg(q.picture);
      assert.match(svg, /^<svg [^>]*viewBox="0 0 900 600">.*<\/svg>$/);
      assert.ok(!svg.includes("NaN") && !svg.includes("undefined"), tpl.id);
    }
  }
});
