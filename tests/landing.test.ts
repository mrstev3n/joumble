import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import ts from "typescript";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { StaticRouter } from "react-router";

// Render the real TSX tree without adding a browser/test framework dependency.
// Only the service boundary is replaced: this page must never need live data.
function renderLanding(locale: "fr" | "en", view?: "review" | "leaderboard") {
  const require = createRequire(import.meta.url);
  const cache = new Map<string, { exports: any }>();
  const load = (file: string): any => {
    if (file.endsWith(".css")) return {};
    if (file.endsWith("/lib/client.ts"))
      return { appConfig: () => ({ mode: "local" }) };
    if (cache.has(file)) return cache.get(file)!.exports;
    const module = { exports: {} };
    cache.set(file, module);
    const compiled = ts.transpileModule(readFileSync(file, "utf8"), {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        jsx: ts.JsxEmit.ReactJSX,
        esModuleInterop: true,
      },
      fileName: file,
    }).outputText;
    const localRequire = (specifier: string) =>
      specifier.startsWith(".")
        ? load(path.resolve(path.dirname(file), specifier))
        : require(specifier);
    new Function("require", "module", "exports", compiled)(
      localRequire,
      module,
      module.exports,
    );
    return module.exports;
  };
  const Landing = load(
    path.resolve(
      view
        ? "src/features/marketing/Experience.tsx"
        : "src/features/Landing.tsx",
    ),
  );
  const Component =
    view === "leaderboard" ? Landing.SampleLeaderboard : Landing.default;
  const { LocaleProvider } = load(path.resolve("src/lib/i18n.tsx"));
  const previous = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: { getItem: () => locale },
  });
  try {
    return renderToStaticMarkup(
      React.createElement(
        StaticRouter,
        { location: "/" },
        React.createElement(LocaleProvider, {}, React.createElement(Component)),
      ),
    );
  } finally {
    if (previous) Object.defineProperty(globalThis, "localStorage", previous);
    else Reflect.deleteProperty(globalThis, "localStorage");
  }
}

for (const locale of ["fr", "en"] as const) {
  test(`landing ${locale}: real access routes, unique anchor targets and honest examples`, () => {
    const html = renderLanding(locale);
    // Signed out: the page offers sign-in and an account request, never the space itself.
    assert.match(html, /href="\/login"/);
    assert.match(html, /href="\/login\?mode=request"/);
    assert.doesNotMatch(html, /href="\/app"/);
    assert.match(html, /href="\/join"/);
    assert.doesNotMatch(html, /href="#"/);
    assert.doesNotMatch(
      html,
      /Projetez les défis|Display challenges and rankings|scores and challenges|scores et les défis/,
    );
    const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]);
    assert.equal(new Set(ids).size, ids.length, "IDs must be unique");
    for (const [, target] of html.matchAll(/href="#([^"]+)"/g))
      assert.ok(ids.includes(target), `missing anchor ${target}`);
    assert.match(
      html,
      locale === "fr" ? /Demander un compte/ : /Ask for an account/,
    );
    assert.match(
      html,
      locale === "fr" ? /[Dd]onnées fictives/ : /[Ss]ample data/,
    );
    assert.match(html, /aria-expanded="false"/);
  });
}

for (const locale of ["fr", "en"] as const) {
  test(`review example ${locale}: private expandable samples are separate from the public leaderboard`, () => {
    const html = renderLanding(locale, "review");
    assert.equal([...html.matchAll(/aria-expanded="false"/g)].length, 4);
    for (const [, id] of html.matchAll(/aria-controls="([^"]+)"/g))
      assert.ok(html.includes(`id="${id}"`), `missing sample panel ${id}`);
    assert.match(html, locale === "fr" ? /données fictives/ : /sample data/);
    assert.doesNotMatch(html, /<form|type="file"|\.pdf|<img[^>]+data:/);
  });
  test(`public leaderboard ${locale}: only names, points and tied ranks`, () => {
    const html = renderLanding(locale, "leaderboard");
    assert.match(html, /Jules/);
    assert.match(html, /Amina/);
    assert.equal([...html.matchAll(/<td>3<\/td>/g)].length, 2);
    assert.doesNotMatch(
      html,
      /Validé|Accepted|Partiel|Partial|À reprendre|Try again|feedback|commentaire|<button/,
    );
  });
}
