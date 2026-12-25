import { useEffect, useRef, useState } from "react";
import { Download, ImageDown, Share2, X } from "lucide-react";
import { useLocale } from "../../lib/i18n.tsx";
import { Button } from "../../ui/components.tsx";
import {
  drawPersonal,
  drawPodium,
  type KeepsakeText,
} from "../../lib/keepsake.ts";
import type { Score } from "../../../shared/contracts.ts";
import "./keepsake.css";

type Kind = "personal" | "podium";

/**
 * Keepsake images of a finished game: the podium for everyone, and for a
 * participant their own result. Made in the browser, nothing is uploaded.
 */
export function Keepsake({
  title,
  scores,
  me,
  done = 0,
  challenges = 0,
  className = "",
}: {
  title: string;
  scores: Score[];
  me?: Score;
  done?: number;
  challenges?: number;
  className?: string;
}) {
  const { t, locale } = useLocale();
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<Kind>(me ? "personal" : "podium");
  const [url, setUrl] = useState<string>();
  const [blob, setBlob] = useState<Blob>();
  const canvas = useRef<HTMLCanvasElement>();
  const closeButton = useRef<HTMLButtonElement>(null);

  const text: KeepsakeText = {
    finalLeaderboard: t("Classement final", "Final leaderboard"),
    participants: (n) =>
      n === 1
        ? t("1 participant", "1 participant")
        : t(`${n} participants`, `${n} participants`),
    rankOf: (rank, total) =>
      t(`sur ${total} participants`, `out of ${total} participants`),
    ordinal: (rank) =>
      locale === "fr"
        ? rank === 1
          ? "1er"
          : `${rank}e`
        : `${rank}${rank % 10 === 1 && rank % 100 !== 11 ? "st" : rank % 10 === 2 && rank % 100 !== 12 ? "nd" : rank % 10 === 3 && rank % 100 !== 13 ? "rd" : "th"}`,
    approved: (n, total) =>
      t(`${n}/${total} défis validés`, `${n}/${total} challenges approved`),
    date: new Date().toLocaleDateString(locale, {
      day: "numeric",
      month: "long",
      year: "numeric",
    }),
  };

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    let made: string | undefined;
    const el = (canvas.current ??= document.createElement("canvas"));
    const draw =
      kind === "personal" && me
        ? drawPersonal(el, title, me, scores.length, done, challenges, text)
        : drawPodium(el, title, scores, text);
    void draw.then(
      () =>
        new Promise<void>((resolve) =>
          el.toBlob((b) => {
            if (!cancelled && b) {
              made = URL.createObjectURL(b);
              setBlob(b);
              setUrl(made);
            }
            resolve();
          }, "image/png"),
        ),
    );
    return () => {
      cancelled = true;
      if (made) URL.revokeObjectURL(made);
      setUrl(undefined);
    };
    // The texts follow the locale already in the dependency list.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, kind, title, scores, me, done, challenges, locale]);

  useEffect(() => {
    if (!open) return;
    closeButton.current?.focus();
    const key = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [open]);

  const file = () =>
    blob &&
    new File(
      [blob],
      `joumble-${kind === "personal" ? "mon-resultat" : "podium"}.png`,
      { type: "image/png" },
    );
  const canShare =
    typeof navigator !== "undefined" &&
    "canShare" in navigator &&
    Boolean(blob) &&
    navigator.canShare({ files: [file()!] });

  return (
    <>
      <Button
        className={"secondary keepsake-open " + className}
        onClick={() => setOpen(true)}
      >
        <ImageDown size={18} aria-hidden="true" />
        {me
          ? t("Mon souvenir de la partie", "My game keepsake")
          : t("Image du podium", "Podium image")}
      </Button>
      {open && (
        <div className="keepsake-layer" onClick={() => setOpen(false)}>
          <section
            className="keepsake"
            role="dialog"
            aria-modal="true"
            aria-labelledby="keepsake-title"
            onClick={(e) => e.stopPropagation()}
          >
            <header>
              <h2 id="keepsake-title">
                {t("Un souvenir à partager", "A keepsake to share")}
              </h2>
              <button
                type="button"
                className="keepsake-close"
                ref={closeButton}
                aria-label={t("Fermer", "Close")}
                onClick={() => setOpen(false)}
              >
                <X aria-hidden="true" />
              </button>
            </header>
            {me && (
              <div className="keepsake-tabs" role="group">
                <button
                  type="button"
                  aria-pressed={kind === "personal"}
                  onClick={() => setKind("personal")}
                >
                  {t("Mon résultat", "My result")}
                </button>
                <button
                  type="button"
                  aria-pressed={kind === "podium"}
                  onClick={() => setKind("podium")}
                >
                  {t("Le podium", "The podium")}
                </button>
              </div>
            )}
            <div className="keepsake-preview" aria-busy={!url}>
              {url ? (
                <img
                  src={url}
                  alt={
                    kind === "personal" && me
                      ? t(
                          `${me.name}, ${text.ordinal(me.rank)} sur ${scores.length}, ${me.score} points`,
                          `${me.name}, ${text.ordinal(me.rank)} of ${scores.length}, ${me.score} points`,
                        )
                      : t(
                          "Podium final de la partie",
                          "Final podium of the game",
                        )
                  }
                />
              ) : (
                <span>
                  {t("Préparation de l’image…", "Preparing the image…")}
                </span>
              )}
            </div>
            <div className="keepsake-actions">
              {canShare && (
                <Button
                  onClick={() => {
                    const f = file();
                    if (f)
                      void navigator
                        .share({ files: [f], title })
                        .catch(() => {});
                  }}
                >
                  <Share2 size={18} aria-hidden="true" />
                  {t("Partager", "Share")}
                </Button>
              )}
              <a
                className={"button" + (canShare ? " secondary" : "")}
                href={url}
                download={file()?.name}
                aria-disabled={!url}
              >
                <Download size={18} aria-hidden="true" />
                {t("Télécharger l’image", "Download image")}
              </a>
            </div>
          </section>
        </div>
      )}
    </>
  );
}
