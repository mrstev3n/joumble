import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { QRCodeSVG } from "qrcode.react";
import { ChevronLeft, ChevronRight, Pause, Play } from "lucide-react";
import { useLocale } from "../lib/i18n.tsx";
import { Logo } from "../ui/Logo.tsx";
import type { Score } from "../../shared/contracts.ts";
import { quizPodiumRanks } from "./quiz-play/podium.ts";
import { QUIZ_PAGE_SECONDS_DEFAULT } from "../../shared/quiz.ts";
import "./projection.css";

/** Seconds a page stays up, set per quiz by the organizer. */
export const RoomPageSecondsContext = createContext<number | undefined>(
  undefined,
);

export function RoomStage({
  title,
  phase,
  footer,
  children,
  className = "",
  phaseKey,
  theme,
}: {
  title?: string;
  phase?: string;
  footer?: ReactNode;
  children: ReactNode;
  className?: string;
  phaseKey?: string;
  theme?: "light" | "dark";
}) {
  return (
    <main
      className={"room-stage " + className}
      data-phase={phaseKey}
      data-theme={theme}
    >
      <header className="room-head">
        <Logo tone={theme === "light" ? "ink" : "inverse"} />
        {title && (
          <span className="room-title" dir="auto">
            {title}
          </span>
        )}
        {phase && <strong className="room-phase">{phase}</strong>}
      </header>
      <div className="room-scene">{children}</div>
      {footer && <footer className="room-foot">{footer}</footer>}
    </main>
  );
}

/** Flow exceptionally long public content onto additional slides at the same reading size. */
export function RoomPages({
  children,
  questionSeconds,
  questionRemainingSeconds,
}: {
  children: ReactNode;
  questionSeconds?: number;
  questionRemainingSeconds?: number;
}) {
  const { t } = useLocale();
  const pageSeconds =
    useContext(RoomPageSecondsContext) ?? QUIZ_PAGE_SECONDS_DEFAULT;
  const frame = useRef<HTMLDivElement>(null);
  const [pages, setPages] = useState(1);
  const [page, setPage] = useState(0);
  const timed =
    questionSeconds !== undefined || questionRemainingSeconds !== undefined;
  const [held, setHeld] = useState(false);
  const [reduced, setReduced] = useState(false);
  const [endAt] = useState(() => {
    const seconds = questionRemainingSeconds ?? questionSeconds;
    return seconds === undefined ? null : Date.now() + seconds * 1000;
  });
  useEffect(() => {
    if (!timed) return;
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduced(preference.matches);
    update();
    preference.addEventListener("change", update);
    return () => preference.removeEventListener("change", update);
  }, [timed]);
  useEffect(() => {
    const el = frame.current;
    if (!el) return;
    let active = true;
    const measure = () => {
      if (!active || !el.clientWidth) return;
      setPages(Math.max(1, Math.round(el.scrollWidth / el.clientWidth)));
    };
    const size = new ResizeObserver(measure);
    const content = new MutationObserver(measure);
    size.observe(el);
    content.observe(el, {
      childList: true,
      subtree: true,
      characterData: true,
    });
    el.addEventListener("load", measure, true);
    void document.fonts.ready.then(measure);
    measure();
    return () => {
      active = false;
      size.disconnect();
      content.disconnect();
      el.removeEventListener("load", measure, true);
    };
  }, []);
  useEffect(() => {
    setPage((p) => Math.min(p, pages - 1));
    if (pages < 2 || held || reduced) return;
    const budget = endAt === null ? Infinity : endAt - Date.now();
    if (budget <= 0) return;
    const timer = window.setInterval(
      () => setPage((p) => (p + 1) % pages),
      Math.min(pageSeconds * 1000, budget / pages),
    );
    return () => window.clearInterval(timer);
  }, [endAt, held, pages, pageSeconds, reduced]);
  const turnPage = (step: number) => {
    setHeld(true);
    setPage((current) => (current + pages + step) % pages);
  };
  useEffect(() => {
    const el = frame.current;
    if (el) el.scrollLeft = el.clientWidth * Math.min(page, pages - 1);
  }, [page, pages]);
  return (
    <div className="room-pages">
      <div className="room-pages-frame" ref={frame}>
        <div className="room-pages-flow">{children}</div>
      </div>
      {pages > 1 && timed ? (
        <nav
          className="room-page-controls"
          aria-label={t("Pages de la question", "Question pages")}
          onKeyDown={(event) => {
            if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
            event.preventDefault();
            turnPage(event.key === "ArrowRight" ? 1 : -1);
          }}
        >
          <button
            type="button"
            aria-label={t("Page précédente", "Previous page")}
            onClick={() => turnPage(-1)}
          >
            <ChevronLeft aria-hidden="true" />
          </button>
          <span className="room-page-number">
            {t("Page", "Page")} {Math.min(page + 1, pages)} / {pages}
          </span>
          <button
            type="button"
            aria-label={t("Page suivante", "Next page")}
            onClick={() => turnPage(1)}
          >
            <ChevronRight aria-hidden="true" />
          </button>
          {!reduced && (
            <button
              type="button"
              aria-label={
                held
                  ? t("Reprendre le défilement", "Resume paging")
                  : t("Suspendre le défilement", "Pause paging")
              }
              onClick={() => setHeld(!held)}
            >
              {held ? (
                <Play aria-hidden="true" />
              ) : (
                <Pause aria-hidden="true" />
              )}
            </button>
          )}
        </nav>
      ) : (
        pages > 1 && (
          <small className="room-page-number">
            {t("Page", "Page")} {Math.min(page + 1, pages)} / {pages}
          </small>
        )
      )}
    </div>
  );
}

export function RoomJoin({ code, path }: { code: string; path: string }) {
  const { t } = useLocale();
  return (
    <section className="room-join">
      <div className="projection-qr">
        <QRCodeSVG
          value={location.origin + path + "/" + encodeURIComponent(code)}
          size={256}
          marginSize={4}
          title={t("Rejoindre la partie", "Join the game")}
        />
      </div>
      <div>
        <p>{t("Code de la partie", "Game code")}</p>
        <strong className="projection-code">
          <bdi>{code}</bdi>
        </strong>
        <p>
          {new URL(location.origin).host}
          <wbr />
          <span className="room-join-path">{path}</span>
        </p>
      </div>
    </section>
  );
}

export function RoomRoster({
  names,
  count,
}: {
  names: string[];
  count: number;
}) {
  const { t } = useLocale();
  return (
    <section className="room-roster">
      <h2>
        {count}{" "}
        {count === 1
          ? t("participant", "participant")
          : t("participants", "participants")}
      </h2>
      {names.length ? (
        <RoomPages>
          <ul className="room-names">
            {names.map((name, index) => (
              <li key={index}>
                <span className="room-avatar" aria-hidden="true">
                  {Array.from(name.trim())[0]?.toUpperCase()}
                </span>
                <bdi>{name}</bdi>
              </li>
            ))}
          </ul>
          {count > names.length && (
            <p>
              {t("Pseudos affichés", "Names shown")} · {names.length} / {count}
            </p>
          )}
        </RoomPages>
      ) : (
        <p>
          {count
            ? t("Le groupe est en place.", "The group is ready.")
            : t("En attente des participants", "Waiting for participants")}
        </p>
      )}
    </section>
  );
}

export function RoomRanks<T extends Score>({
  scores,
  quiz = false,
  finished = false,
  avatar,
  animatePodium = false,
}: {
  scores: T[];
  animatePodium?: boolean;
  avatar?: (score: T) => ReactNode;
  quiz?: boolean;
  finished?: boolean;
}) {
  const { t } = useLocale();
  const ranks =
    quiz && finished && animatePodium ? quizPodiumRanks(scores) : [];
  const podiumStep = (rank: number) => {
    const step = ranks.indexOf(rank);
    return step >= 0 ? step : undefined;
  };
  const unit = (score: number) =>
    quiz
      ? score === 1
        ? t("bonne réponse", "correct answer")
        : t("bonnes réponses", "correct answers")
      : "pts";
  if (!scores.length)
    return (
      <p>
        {t(
          "Le classement apparaîtra avec les premiers résultats.",
          "The leaderboard will appear with the first results.",
        )}
      </p>
    );
  return (
    <div className="room-rank-layout">
      <section
        aria-label={
          finished
            ? t("Podium final", "Final podium")
            : t("Podium provisoire", "Provisional podium")
        }
        className={"room-podium" + (quiz ? " quiz-podium" : "")}
      >
        {scores.slice(0, 3).map((s, i) => (
          <article
            key={s.id}
            className={"room-place room-place-" + i}
            data-rank={s.rank}
            data-podium-step={podiumStep(s.rank)}
          >
            {avatar ? (
              avatar(s)
            ) : (
              <span className="room-avatar" aria-hidden="true">
                {Array.from(s.name.trim())[0]?.toUpperCase()}
              </span>
            )}
            <strong className="room-name">
              <bdi>{s.name}</bdi>
            </strong>
            <p className="podium-score">
              {s.score} {unit(s.score)}
            </p>
            <div
              className="room-plinth"
              aria-label={t("Rang", "Rank") + " " + s.rank}
            >
              {quiz && finished && (
                <span
                  className="room-podium-fill quiz-podium-accent"
                  aria-hidden="true"
                />
              )}
              <span className="podium-rank">{s.rank}</span>
            </div>
          </article>
        ))}
      </section>
      {scores.length > 3 && (
        <RoomPages>
          <ol className="room-ranks">
            {scores.slice(3).map((s) => (
              <li key={s.id} data-podium-step={podiumStep(s.rank)}>
                <strong
                  className={
                    podiumStep(s.rank) === undefined
                      ? "rank"
                      : "rank quiz-podium-accent"
                  }
                >
                  {s.rank}
                </strong>
                <bdi>{s.name}</bdi>
                <strong>
                  {s.score} {quiz ? t("pt", "pt") : "pts"}
                </strong>
              </li>
            ))}
          </ol>
        </RoomPages>
      )}
    </div>
  );
}
