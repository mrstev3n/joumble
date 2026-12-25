import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import {
  formatClock,
  listKeyAction,
  moveItem,
  previewKeyAction,
  readColumns,
  readWidths,
  saveStateLabel,
} from "../src/features/editor-shell/model.ts";
import { runtimeLoader } from "./quiz-runtime-fixture.ts";

const require = createRequire(import.meta.url);

test("moveItem moves one item and ignores moves out of range", () => {
  assert.deepEqual(moveItem(["a", "b", "c"], 0, 2), ["b", "c", "a"]);
  assert.deepEqual(moveItem(["a", "b", "c"], 2, 0), ["c", "a", "b"]);
  assert.deepEqual(moveItem(["a", "b"], 0, 5), ["a", "b"]);
});

test("the save state is written in Joumble's language, never as a dash", () => {
  const at = new Date(2026, 11, 3, 14, 5);
  assert.equal(formatClock(at, "fr"), "14 h 05");
  assert.equal(
    saveStateLabel({ kind: "saved", at }, "fr"),
    "Enregistré à 14 h 05",
  );
  assert.equal(saveStateLabel({ kind: "saved", at }, "en"), "Saved at 2:05 PM");
  assert.equal(
    saveStateLabel({ kind: "dirty" }, "fr"),
    "Modifications non enregistrées",
  );
  assert.equal(saveStateLabel({ kind: "error" }, "en"), "Saving failed");
  assert.equal(saveStateLabel({ kind: "idle" }, "fr"), "Aucune modification");
  assert.equal(
    saveStateLabel({ kind: "draft", at }, "fr"),
    "Brouillon enregistré à 14 h 05",
  );
});

test("stored columns fall back to open when storage is unreadable", () => {
  assert.deepEqual(readColumns({ getItem: () => "{oops" }), {
    rail: true,
    panel: true,
  });
  assert.deepEqual(readColumns({ getItem: () => '{"rail":false}' }), {
    rail: false,
    panel: true,
  });
});

test("column widths are read back within their limits", () => {
  assert.deepEqual(readWidths({ getItem: () => null }), {
    rail: 248,
    panel: 320,
  });
  assert.deepEqual(readWidths({ getItem: () => '{"rail":9999,"panel":300}' }), {
    rail: 420,
    panel: 300,
  });
  assert.deepEqual(readWidths({ getItem: () => "{oops" }), {
    rail: 248,
    panel: 320,
  });
});

test("the preview keys move between items and never fire while typing", () => {
  const base = { altKey: false, ctrlKey: false, metaKey: false };
  const body = { tagName: "BODY" };
  assert.equal(
    previewKeyAction({ ...base, key: "ArrowLeft", target: body }),
    "previous",
  );
  assert.equal(
    previewKeyAction({ ...base, key: "ArrowRight", target: body }),
    "next",
  );
  assert.equal(
    previewKeyAction({ ...base, key: "Escape", target: body }),
    "exit",
  );
  assert.equal(
    previewKeyAction({
      ...base,
      key: "ArrowRight",
      target: { tagName: "INPUT" },
    }),
    null,
  );
  assert.equal(
    previewKeyAction({
      ...base,
      key: "ArrowRight",
      metaKey: true,
      target: body,
    }),
    null,
  );
  // Chrome's autofill sends a keydown without a key.
  assert.equal(
    previewKeyAction({ ...base, key: undefined, target: null }),
    null,
  );
});

test("arrows select, Alt and arrows move, within the list", () => {
  assert.deepEqual(listKeyAction("ArrowDown", false, 0, 3), {
    kind: "select",
    to: 1,
  });
  assert.deepEqual(listKeyAction("ArrowUp", true, 2, 3), {
    kind: "move",
    to: 1,
  });
  assert.equal(listKeyAction("ArrowUp", false, 0, 3), null);
  assert.deepEqual(listKeyAction("End", false, 0, 3), {
    kind: "select",
    to: 2,
  });
});

test("the shell renders the three columns with typed, numbered thumbnails", () => {
  const React = require("react");
  const { renderToStaticMarkup } = require("react-dom/server");
  const { MemoryRouter } = require("react-router");
  const load = runtimeLoader({
    "/lib/sound.ts": { useFoldSound: () => {} },
    "/lib/client.ts": {
      appConfig: () => ({ mode: "local" }),
      ApiError: class extends Error {},
    },
  });
  const { EditorShell } = load("src/features/editor-shell/EditorShell.tsx");
  const html: string = renderToStaticMarkup(
    React.createElement(
      MemoryRouter,
      null,
      React.createElement(EditorShell, {
        back: { to: "/app/activites", label: "Activités" },
        title: "Génie en herbe",
        titlePlaceholder: "Quiz sans titre",
        onTitleChange: () => {},
        kindLabel: "Quiz",
        saveState: { kind: "dirty" },
        save: { onClick: () => {} },
        history: {
          undo: () => {},
          redo: () => {},
          canUndo: false,
          canRedo: false,
        },
        onSettings: () => {},
        preview: React.createElement("p", null, "Aperçu en jeu"),
        primary: { label: "Enregistrer", onClick: () => {} },
        itemNoun: "Question",
        items: [
          {
            id: "q1",
            typeLabel: "Choix unique",
            text: "Quelle est la capitale du Bénin ?",
          },
          {
            id: "q2",
            typeLabel: "Choix multiple",
            text: "",
            issue: "À compléter : texte",
          },
        ],
        selectedId: "q1",
        onSelect: () => {},
        onMove: () => {},
        railActions: React.createElement(
          "button",
          null,
          "Ajouter une question",
        ),
        stage: React.createElement("p", null, "Scène"),
        panelTitle: "Question 1",
        panel: React.createElement("p", null, "Réglages"),
      }),
    ),
  );
  assert.match(html, /Question 1 sur 2/);
  assert.match(html, /Choix multiple/);
  assert.match(html, /Sans texte/);
  assert.match(html, /À compléter : texte/);
  assert.match(html, /Modifications non enregistrées/);
  assert.match(html, /Aperçu/);
  assert.doesNotMatch(html, /Concentration/);
  assert.match(html, /aria-current="true"/);
  assert.doesNotMatch(html, /—/);
});
