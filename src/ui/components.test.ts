import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import ts from "typescript";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { StaticRouter } from "react-router";

// Exercise the real component tree with only the service boundary replaced.
function fixture(locale: "fr" | "en" = "fr", location = "/app") {
  const require = createRequire(import.meta.url);
  const cache = new Map<string, { exports: any }>();
  function load(file: string): any {
    if (file.endsWith("/lib/client.ts"))
      return {
        appConfig: () => ({ mode: "local" }),
        logout: async () => {},
        ApiError: class extends Error {},
      };
    // Vite bundles style imports; the server render only needs the markup.
    if (file.endsWith(".css")) return {};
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
    new Function("require", "module", "exports", compiled)(
      (specifier: string) =>
        specifier.startsWith(".")
          ? load(path.resolve(path.dirname(file), specifier))
          : require(specifier),
      module,
      module.exports,
    );
    return module.exports;
  }
  const ui = load(path.resolve("src/ui/components.tsx"));
  const { LocaleProvider } = load(path.resolve("src/lib/i18n.tsx"));
  function render(element: React.ReactNode) {
    const previous = Object.getOwnPropertyDescriptor(
      globalThis,
      "localStorage",
    );
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      value: { getItem: () => locale },
    });
    try {
      return renderToStaticMarkup(
        React.createElement(
          StaticRouter,
          { location },
          React.createElement(LocaleProvider, {}, element),
        ),
      );
    } finally {
      if (previous) Object.defineProperty(globalThis, "localStorage", previous);
      else Reflect.deleteProperty(globalThis, "localStorage");
    }
  }
  return { ui, render };
}
for (const locale of ["fr", "en"] as const) {
  test(`shared components ${locale}: tied ranks, exact score extremes and complete synthetic names`, () => {
    const { ui, render } = fixture(locale);
    const name = "Équipe des explorateurs du collectif de demain";
    const html = render(
      React.createElement(ui.Leaderboard, {
        scores: [
          { id: "a", name, score: 1000300, rank: 1 },
          { id: "b", name: "Zoë", score: 1, rank: 2 },
          { id: "c", name: "🧑🏽‍🎨", score: 0, rank: 3 },
          { id: "d", name: "A", score: 0, rank: 3 },
        ],
        dark: true,
      }),
    );
    assert.ok(html.includes(name));
    for (const score of ["1000300", ">1<", ">0<"])
      assert.ok(html.includes(score));
    assert.equal([...html.matchAll(/class="rank">3</g)].length, 2);
    assert.doesNotMatch(html, /�|NaN|99\+/);
    const empty = render(React.createElement(ui.Leaderboard, { scores: [] }));
    assert.match(empty, locale === "fr" ? /apparaîtront/ : /will appear/);
  });
  test(`shared components ${locale}: error retry, loading and all session states stay textual`, () => {
    const { ui, render } = fixture(locale);
    const html = render(
      React.createElement(ui.ErrorNotice, {
        error: new Error("pending_reviews"),
        retry: () => {},
      }),
    );
    assert.match(html, /role="alert"/);
    assert.match(
      html,
      locale === "fr" ? /Terminez les corrections/ : /Resolve pending reviews/,
    );
    assert.match(html, locale === "fr" ? /Réessayer/ : /Try again/);
    for (const state of ["draft", "lobby", "running", "review", "finished"]) {
      const status = render(React.createElement(ui.Status, { state }));
      assert.match(status, new RegExp(`class="status ${state}"`));
      assert.match(status, /aria-hidden="true"/);
      assert.match(status, /<\/i>[^<]+<\/span>/);
    }
    assert.match(
      render(React.createElement(ui.LoadingNotice)),
      locale === "fr" ? /Chargement…/ : /Loading…/,
    );
  });
}
test("field preserves explicit ID and composes caller, hint and error descriptions", () => {
  const { ui, render } = fixture();
  const html = render(
    React.createElement(ui.Field, {
      id: "activity-title",
      label: "Nom complet de l’activité",
      hint: "Un titre qui restera visible.",
      error: "Indiquez un titre.",
      "aria-describedby": "external",
      required: true,
      value: "Texte conservé",
      readOnly: true,
    }),
  );
  assert.match(
    html,
    /<label for="activity-title">Nom complet de l’activité<\/label>/,
  );
  assert.match(html, /id="activity-title"/);
  assert.match(
    html,
    /aria-describedby="external activity-title-hint activity-title-error"/,
  );
  assert.match(html, /aria-invalid="true"/);
  assert.match(html, /value="Texte conservé"/);
});
test("button keeps submit and disabled contracts; illustration defaults decorative", () => {
  const { ui, render } = fixture();
  const html = render(
    React.createElement(
      ui.Button,
      { type: "submit", disabled: true, className: "secondary" },
      "Publier les résultats définitifs",
    ),
  );
  assert.match(html, /type="submit"/);
  assert.match(html, /disabled=""/);
  assert.match(html, /button secondary/);
  const image = render(
    React.createElement(ui.ProductIllustration, { kind: "waiting" }),
  );
  assert.match(image, /src="\/images\/system\/waiting.webp"/);
  assert.match(image, /alt="" aria-hidden="true"/);
  const named = render(
    React.createElement(ui.ProductIllustration, {
      kind: "activities",
      alt: "Carnet d’atelier",
    }),
  );
  assert.doesNotMatch(named, /aria-hidden/);
});
test("inverse brand keeps native identity", () => {
  const { ui, render } = fixture("en", "/app");
  assert.match(
    render(React.createElement(ui.Brand, { small: true, inverse: true })),
    /class="brand small inverse"/,
  );
});

test("Logo variants share one vector asset, preserve native wordmark and expose one deliberate name", () => {
  const { ui, render } = fixture();
  for (const lockup of ["wordmark", "symbol"]) {
    for (const tone of ["inherit", "ink", "inverse"]) {
      for (const decorative of [false, true]) {
        const html = render(
          React.createElement(ui.Logo, {
            lockup,
            tone,
            decorative,
            size: 24,
            label: "Marque Joumble",
          }),
        );
        assert.match(html, /href="\/favicon.svg#joumble-symbol"/);
        assert.match(html, /width="24" height="24"/);
        assert.match(html, new RegExp(`logo-tone-${tone}`));
        assert.doesNotMatch(html, /<img|<image|<path|\.webp|\.png/);
        assert.equal(html.includes('class="logo-name"'), lockup === "wordmark");
        if (decorative) {
          assert.doesNotMatch(html, /role="img"|aria-label=/);
          assert.match(html, /aria-hidden="true"/);
        } else {
          assert.equal([...html.matchAll(/role="img"/g)].length, 1);
          assert.equal(
            [...html.matchAll(/aria-label="Marque Joumble"/g)].length,
            1,
          );
        }
      }
    }
  }
  const link = render(
    React.createElement(ui.Brand, { lockup: "symbol", inverse: true }),
  );
  assert.equal([...link.matchAll(/aria-label="Joumble"/g)].length, 1);
  assert.doesNotMatch(link, /role="img"|logo-name/);
  assert.match(link, /href="\/"/);
});

test("canonical favicon is real vector geometry and live UI has no raster logo references", () => {
  const svg = readFileSync("public/favicon.svg", "utf8");
  assert.match(svg, /id="joumble-symbol"/);
  assert.match(svg, /fill="currentColor"/);
  assert.match(svg, /<(?:path|rect|circle|ellipse|polygon|polyline|line)\b/);
  assert.doesNotMatch(svg, /<image|data:|\.png|\.webp/);
  for (const file of [
    "src/ui/components.tsx",
    "src/ui/Logo.tsx",
    "src/features/marketing/Navigation.tsx",
    "src/features/marketing/Experience.tsx",
    "index.html",
  ]) {
    assert.doesNotMatch(
      readFileSync(file, "utf8"),
      /logo-mark\.(png|webp)/,
      file,
    );
  }
  assert.match(
    readFileSync("index.html", "utf8"),
    /type="image\/svg\+xml"[\s\S]*href="\/favicon.svg"/,
  );
});

test("Select keeps native labels, options, selected value and disabled/error descriptions", () => {
  const { ui, render } = fixture();
  for (const [value, text] of [
    ["manual", "Manuelle"],
    ["automatic", "Automatique"],
    ["inherit", "Hériter des réglages de la partie"],
  ]) {
    const html = render(
      React.createElement(
        "label",
        { className: "field" },
        "Progression de cette question",
        React.createElement(
          ui.Select,
          {
            id: "question-progression",
            name: "progression",
            value,
            disabled: true,
            required: true,
            "aria-describedby": "progression-error",
            "aria-invalid": true,
            onChange: () => {},
          },
          React.createElement("option", { value: "manual" }, "Manuelle"),
          React.createElement("option", { value: "automatic" }, "Automatique"),
          React.createElement(
            "option",
            { value: "inherit" },
            "Hériter des réglages de la partie",
          ),
        ),
      ),
    );
    assert.match(
      html,
      /<select class="select-input" id="question-progression"/,
    );
    assert.match(html, /name="progression"/);
    assert.match(html, /disabled="" required=""/);
    assert.match(
      html,
      /aria-describedby="progression-error" aria-invalid="true"/,
    );
    assert.ok(html.includes(`value="${value}" selected="">${text}</option>`));
    assert.equal([...html.matchAll(/<select\b/g)].length, 1);
    assert.equal([...html.matchAll(/<option\b/g)].length, 3);
    assert.match(
      html,
      /class="lucide lucide-chevron-down select-chevron" aria-hidden="true"/,
    );
    assert.doesNotMatch(html, /role="combobox"|tabindex=|data:image/);
  }
});
