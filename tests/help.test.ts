import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import {
  articleBlocks,
  articleBySlug,
  articles,
  matchesArticle,
} from "../src/features/help/articles.ts";
import { guideList } from "../src/features/help/guide-catalogue.ts";
import { anchors, links, parse } from "../src/features/help/markup.ts";

const root = new URL("../src/", import.meta.url).pathname;
function sources(dir = root): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory()
      ? sources(path)
      : /\.tsx?$/.test(name)
        ? [path]
        : [];
  });
}
const code = sources().map((path) => ({
  path,
  text: readFileSync(path, "utf8"),
}));

test("le format des articles donne titres, paragraphes, listes et liens", () => {
  const blocks = parse(`
## Titre {#ancre}
Un paragraphe avec [un lien](/aide/x#y).

- un
- deux
`);
  assert.deepEqual(
    blocks.map((b) => b.kind),
    ["heading", "paragraph", "list"],
  );
  assert.deepEqual(anchors(blocks), ["ancre"]);
  assert.deepEqual(links(blocks), ["/aide/x#y"]);
});

test("chaque article existe dans les deux langues avec les mêmes sections", () => {
  const slugs = new Set<string>();
  for (const article of articles) {
    assert.ok(!slugs.has(article.slug), `doublon : ${article.slug}`);
    slugs.add(article.slug);
    const fr = anchors(articleBlocks(article, "fr"));
    const en = anchors(articleBlocks(article, "en"));
    assert.ok(fr.length > 0, `${article.slug} : aucune section`);
    assert.deepEqual(fr, en, `${article.slug} : sections FR et EN différentes`);
    for (const slug of article.related ?? [])
      assert.ok(articleBySlug(slug), `${article.slug} : voir aussi ${slug}`);
  }
});

const resolves = (slug: string, section?: string) => {
  const article = articleBySlug(slug);
  if (!article) return false;
  return !section || anchors(articleBlocks(article, "fr")).includes(section);
};

test("les liens écrits dans les articles mènent à un article et à une section qui existent", () => {
  for (const article of articles)
    for (const locale of ["fr", "en"] as const)
      for (const href of links(articleBlocks(article, locale))) {
        const help = href.match(/^\/aide\/([a-z0-9-]+)(?:#([a-z0-9-]+))?$/);
        if (href === "/aide" || !href.startsWith("/aide")) continue;
        assert.ok(
          help && resolves(help[1], help[2]),
          `${article.slug} (${locale}) : ${href}`,
        );
      }
});

test("chaque lien d’aide de l’interface mène à un article et à une section qui existent", () => {
  let count = 0;
  for (const { path, text } of code) {
    for (const match of text.matchAll(/<HelpLink\b([^>]*?)\/?>/gs)) {
      // The editor passes its own article down: checked through `help={{ … }}` below.
      if (match[1].includes("{...props.help}")) continue;
      const article = match[1].match(/article="([a-z0-9-]+)"/)?.[1];
      const section = match[1].match(/section="([a-z0-9-]+)"/)?.[1];
      assert.ok(article, `${path} : HelpLink sans article`);
      assert.ok(resolves(article, section), `${path} : ${article}#${section}`);
      count++;
    }
    for (const match of text.matchAll(
      /help=\{\{\s*article:\s*"([a-z0-9-]+)"/g,
    )) {
      assert.ok(resolves(match[1]), `${path} : ${match[1]}`);
      count++;
    }
  }
  assert.ok(count >= 10, `seulement ${count} liens d’aide trouvés`);
});

test("chaque étape de guide vise un élément marqué dans l’interface", () => {
  const marked = new Set(
    code.flatMap(({ text }) =>
      [
        ...text.matchAll(
          /data-guide=(?:"([a-z-]+)"|\{[^}]*"([a-z-]+)"[^}]*\})/g,
        ),
      ].map((m) => m[1] ?? m[2]),
    ),
  );
  for (const guide of guideList) {
    assert.ok(guide.steps.length > 0, `${guide.id} : aucune étape`);
    for (const step of guide.steps)
      if (step.target)
        assert.ok(marked.has(step.target), `${guide.id} : ${step.target}`);
    assert.ok(
      code.some(
        ({ text }) =>
          text.includes(`id="${guide.id}"`) ||
          text.includes(`id: "${guide.id}"`),
      ),
      `${guide.id} : guide jamais affiché`,
    );
  }
});

test("la recherche trouve un article par ses mots, sans accents ni ordre", () => {
  const jokers = articles.filter((a) =>
    matchesArticle("JOKERS indice", a, "fr"),
  );
  assert.ok(jokers.some((a) => a.slug === "preparer-un-quiz"));
  const code = articles.filter((a) => matchesArticle("code retour", a, "fr"));
  assert.ok(code.some((a) => a.slug === "retrouver-sa-place"));
  assert.equal(
    articles.filter((a) => matchesArticle("zzzz", a, "en")).length,
    0,
  );
});

test("les textes d’aide respectent les règles d’écriture de Joumble", () => {
  const texts = [
    ...articles.flatMap((a) => [
      a.title.fr,
      a.title.en,
      a.summary.fr,
      a.summary.en,
      a.body.fr,
      a.body.en,
    ]),
    ...guideList.flatMap((g) =>
      g.steps.flatMap((s) =>
        [s, ...(s.remote && s.remote !== "skip" ? [s.remote] : [])].flatMap(
          (v) => [v.title.fr, v.title.en, v.text.fr, v.text.en],
        ),
      ),
    ),
  ];
  for (const text of texts) {
    assert.ok(!text.includes("—"), `tiret cadratin : ${text.slice(0, 60)}`);
    assert.ok(!/\*\*/.test(text), `gras semé : ${text.slice(0, 60)}`);
    assert.ok(!/!(\s|$)/.test(text), `exclamation : ${text.slice(0, 60)}`);
    assert.ok(
      !/ce n[’']est pas .{1,40}, c[’']est/i.test(text),
      `formule « ce n’est pas X, c’est Y » : ${text.slice(0, 60)}`,
    );
  }
});
