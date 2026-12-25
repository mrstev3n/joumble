/**
 * Image bank of the local demonstration: a few of Joumble's own illustrations,
 * so the editor's search can be tried without a provider key. Nothing leaves
 * the machine. Used by the local harness only, never by the Worker.
 */
import { readFile } from "node:fs/promises";
import type { ImageBankSource } from "../worker/image-bank/source.ts";
import { bytesToBase64 } from "../worker/image-bank/source.ts";

const images = [
  ["leaderboard-accent", "marketing", "classement, podium, trophée"],
  ["leaf-illustration", "marketing", "feuille, nature, plante"],
  ["raspberry-accent", "marketing", "framboise, fruit, couleur"],
  ["activities", "system", "activités, cartes, atelier"],
  ["waiting", "system", "attente, salle, partie"],
] as const;

const file = (name: string, folder: string) =>
  new URL(`../public/images/${folder}/${name}.webp`, import.meta.url);

export function createDemoImageBank(): ImageBankSource {
  return {
    provider: "demo",
    async search(query, page) {
      const words = query.toLowerCase().split(" ");
      const matching = images.filter(([name, , tags]) =>
        words.some((w) => (name + " " + tags).toLowerCase().includes(w)),
      );
      const shown = page === 1 ? (matching.length ? matching : images) : [];
      return {
        sources: ["demo"],
        query,
        page,
        hasMore: false,
        hits: await Promise.all(
          shown.map(async ([name, folder, tags]) => ({
            id: `demo:${name}`,
            source: "demo" as const,
            credit: "Joumble",
            thumbnail:
              "data:image/webp;base64," +
              bytesToBase64(await readFile(file(name, folder))),
            description: tags,
            author: "Joumble",
            pageUrl: "http://127.0.0.1:15173/",
            width: 0,
            height: 0,
          })),
        ),
      };
    },
    async image(id) {
      // A template's Pixabay photo gets a stand-in, so templates can be tried.
      const stand = /^\d{1,12}$/.test(id)
        ? images[Number(id) % images.length]
        : undefined;
      const found = stand ?? images.find(([name]) => name === id);
      if (!found) throw new Error("not_found");
      const [name, folder, tags] = found;
      return {
        bytes: new Uint8Array(await readFile(file(name, folder))),
        mime: "image/webp",
        name: stand
          ? `Démonstration à la place de Pixabay ${id}`
          : `Démonstration ${name} · ${tags}`,
      };
    },
  };
}
