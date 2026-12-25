import assert from "node:assert/strict";
import test from "node:test";

const stored = new Map<string, string>();
let broken = false;
Object.defineProperty(globalThis, "localStorage", {
  configurable: true,
  value: {
    getItem(key: string) {
      if (broken) throw new Error("denied");
      return stored.get(key) ?? null;
    },
    setItem(key: string, value: string) {
      if (broken) throw new Error("denied");
      stored.set(key, value);
    },
  },
});

const { soundAvailable, soundAllowed, soundChosen, setSoundAllowed } =
  await import("../src/lib/sound.ts");

test("un téléphone de joueur reste silencieux tant qu'on n'a rien choisi", () => {
  stored.clear();
  assert.equal(soundAllowed("player"), false);
  assert.equal(soundChosen("player"), false);
  // L'organisateur garde son réglage d'origine, la projection reste coupée.
  assert.equal(soundAllowed("organizer"), true);
  assert.equal(soundAllowed("projection"), false);
});

test("un choix déjà enregistré sur l'appareil est respecté", () => {
  stored.clear();
  stored.set("joumble.sound.player", "on");
  assert.equal(soundAllowed("player"), true);
  assert.equal(soundChosen("player"), true);
  stored.set("joumble.sound.player", "off");
  assert.equal(soundAllowed("player"), false);
  assert.equal(soundChosen("player"), true);
});

test("la réponse à la question est gardée et ne se repose plus", () => {
  stored.clear();
  setSoundAllowed("player", true);
  assert.equal(stored.get("joumble.sound.player"), "on");
  assert.equal(soundAllowed("player"), true);
  assert.equal(soundChosen("player"), true);
  setSoundAllowed("player", false);
  assert.equal(stored.get("joumble.sound.player"), "off");
  assert.equal(soundAllowed("player"), false);
});

test("sans stockage, la réponse vaut pour la page et la question ne revient pas", () => {
  broken = true;
  try {
    assert.equal(soundAllowed("projection"), false);
    assert.equal(soundChosen("projection"), false);
    setSoundAllowed("projection", false);
    assert.equal(soundChosen("projection"), true);
  } finally {
    broken = false;
  }
});

test("the community edition offers audio only on the projection", () => {
  assert.equal(soundAvailable("organizer"), false);
  assert.equal(soundAvailable("player"), false);
  assert.equal(soundAvailable("projection"), true);
});
