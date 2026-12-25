/** Where a found image comes from. "demo" is the local demonstration. */
export type ImageBankProvider = "pixabay" | "wikimedia" | "openverse" | "demo";
/** The sources an organizer can search, in the order the editor offers them. */
export const IMAGE_BANK_SOURCES: Exclude<ImageBankProvider, "demo">[] = [
  "openverse",
  "wikimedia",
  "pixabay",
];
/**
 * The sources searched when the organizer has chosen none: Wikimedia and
 * Openverse together, so that one busy source still leaves results; with room
 * for one source only, Wikimedia. Otherwise the first offered.
 */
export const defaultImageBankSources = (
  offered: ImageBankProvider[],
): ImageBankProvider[] => {
  // Wikimedia first: alone, it is the one less often saturated.
  const pair = (["wikimedia", "openverse"] as const).filter((s) =>
    offered.includes(s),
  );
  return (pair.length ? pair : offered.slice(0, 1)).slice(
    0,
    imageBankSourceLimit(offered.length),
  );
};
export const IMAGE_BANK_SOURCE_NAMES: Record<ImageBankProvider, string> = {
  pixabay: "Pixabay",
  wikimedia: "Wikimedia Commons",
  openverse: "Openverse",
  demo: "Joumble",
};
/**
 * How many sources one search may ask at once: two when three or more are
 * offered, otherwise one. It spares the providers' shared quotas.
 */
export const imageBankSourceLimit = (offered: number) => (offered > 2 ? 2 : 1);

/** One result of an image bank search, as the editor shows it. */
export interface ImageBankHit {
  /** "provider:id", the identifier the import expects. */
  id: string;
  source: ImageBankProvider;
  /** Small preview served by Joumble as a data URL: no third-party request. */
  thumbnail: string;
  /** The provider's keywords or title; a starting point for the alternative text. */
  description: string;
  author: string;
  /** The image's page at the provider, for the organizer to check its source. */
  pageUrl: string;
  /** Licence as the provider names it, when it gives one. */
  license?: string;
  /** Legend ready to show under the image: author, site, licence. */
  credit: string;
  width: number;
  height: number;
}
export interface ImageBankResults {
  sources: ImageBankProvider[];
  query: string;
  page: number;
  hasMore: boolean;
  hits: ImageBankHit[];
  /** Asked sources that did not answer, while others did. */
  unavailable?: ImageBankProvider[];
}
