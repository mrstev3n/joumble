import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { QRCodeSVG } from "qrcode.react";
import { ChevronDown, Hourglass, Trophy, Users, Zap } from "lucide-react";
import { useLocale } from "../../lib/i18n.tsx";
import { Logo } from "../../ui/Logo.tsx";
import { Button, formatDuration } from "../../ui/components.tsx";
import { Avatar } from "../../ui/avatar/Avatar.tsx";
import type { Score, Session } from "../../../shared/contracts.ts";
import { useFlip } from "./flip.ts";
import { Confetti } from "./Confetti.tsx";
import { useTimeAdded } from "../../lib/time-added.ts";
import { armSound, arrivalSound, playSound } from "../../lib/sound.ts";
import { SoundToggle } from "../../ui/SoundToggle.tsx";
import "../quiz-play/quiz-theme.css";
import "./challenge-room.css";

type Phase = "lobby" | "running" | "review" | "finished";

function joinUrl(code: string) {
  return location.origin + "/join/" + encodeURIComponent(code);
}

function CodeLines({ code }: { code: string }) {
  return (
    <strong className="croom-code" aria-label={code.split("").join(" ")}>
      {code}
    </strong>
  );
}

function Clock({
  seconds,
  label,
  state,
}: {
  seconds: number | null;
  label: string;
  state?: "ending" | "waiting";
}) {
  return (
    <div className="croom-clock" data-state={state}>
      <span className="croom-micro">{label}</span>
      <span className="croom-clock-value" role="timer">
        {seconds === null ? "--:--" : formatDuration(seconds)}
      </span>
    </div>
  );
}

function PhasePill({ phase }: { phase: Phase }) {
  const { t } = useLocale();
  const text = {
    lobby: t("Inscriptions ouvertes", "Registration open"),
    running: t("Partie en cours", "Game in progress"),
    review: t("Corrections en cours", "Reviewing"),
    finished: t("Partie terminée", "Game finished"),
  }[phase];
  return (
    <span className="croom-pill" data-phase={phase}>
      {phase !== "finished" && (
        <span className="croom-live" aria-hidden="true" />
      )}
      {text}
    </span>
  );
}

/** French punctuation keeps its thin space attached to the previous word. */
function frenchSpacing(text: string) {
  return text.replace(/ ([:;!?»])/g, "\u202f$1").replace(/« /g, "«\u202f");
}

/** How many rows of a list fit in its box, measured on the first row. */
function useFit(count: number) {
  const box = useRef<HTMLUListElement>(null);
  const [fit, setFit] = useState(count);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => {
      const row = el.firstElementChild as HTMLElement | null;
      if (!row) return setFit(count);
      const gap = parseFloat(getComputedStyle(el).rowGap) || 0;
      const rows = Math.floor(
        (el.clientHeight + gap) / (row.offsetHeight + gap),
      );
      setFit(Math.max(1, rows));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [count]);
  return [box, fit] as const;
}

function Roster({ people }: { people: Score[] }) {
  const { t } = useLocale();
  const [box, fit] = useFit(people.length);
  const max = fit;
  const shown = people.slice(-max).reverse();
  return (
    <section className="croom-panel croom-roster" aria-live="polite">
      <header className="croom-panel-head">
        <h2>
          <span className="croom-live" aria-hidden="true" />
          {t("Participants", "Participants")}
        </h2>
        <span className="croom-count">{people.length}</span>
      </header>
      {people.length ? (
        <ul ref={box}>
          {shown.map((p) => (
            <li key={p.id} className="croom-arrival">
              <Avatar avatar={p.avatar} name={p.name} />
              <bdi>{p.name}</bdi>
            </li>
          ))}
        </ul>
      ) : (
        <p className="croom-empty">
          {t(
            "Les premiers participants apparaîtront ici.",
            "The first participants will appear here.",
          )}
        </p>
      )}
      {people.length > max && (
        <p className="croom-more">
          {t(
            `et ${people.length - max} autres`,
            `and ${people.length - max} more`,
          )}
        </p>
      )}
    </section>
  );
}

function Lobby({ session, people }: { session: Session; people: Score[] }) {
  const { t } = useLocale();
  return (
    <div className="croom-lobby">
      <section className="croom-intro">
        <h1 className="croom-invite">
          {t("Rejoignez la partie", "Join the game")}
        </h1>
        <p className="croom-how">
          {t(
            "Scannez le QR code avec votre téléphone, ou ouvrez cette adresse et saisissez le code.",
            "Scan the QR code with your phone, or open this address and enter the code.",
          )}
        </p>
        <p className="croom-address">{new URL(location.origin).host}/join</p>
        {session.description && (
          <p className="croom-lede" dir="auto">
            {frenchSpacing(session.description)}
          </p>
        )}
      </section>
      <section className="croom-ticket" aria-label={t("Rejoindre", "Join")}>
        <div className="croom-qr">
          <QRCodeSVG
            value={joinUrl(session.code)}
            size={320}
            marginSize={0}
            title={t("Rejoindre la partie", "Join the game")}
          />
        </div>
        <span className="croom-micro">
          {t("Code de la partie", "Game code")}
        </span>
        <CodeLines code={session.code} />
        <p className="croom-joined">
          <Users aria-hidden="true" />
          {people.length === 0
            ? t("En attente des participants", "Waiting for participants")
            : people.length === 1
              ? t("1 participant a rejoint", "1 participant joined")
              : t(
                  `${people.length} participants ont rejoint`,
                  `${people.length} participants joined`,
                )}
        </p>
      </section>
      <Roster people={people} />
    </div>
  );
}

function Podium({ scores, finished }: { scores: Score[]; finished: boolean }) {
  const { t } = useLocale();
  const top = scores.slice(0, 3);
  // Visual order 2 · 1 · 3, the winner in the middle.
  const order = [1, 0, 2].filter((i) => top[i]);
  return (
    <section
      className="croom-podium"
      data-finished={finished || undefined}
      aria-label={
        finished
          ? t("Podium final", "Final podium")
          : t("Podium provisoire", "Live podium")
      }
    >
      {order.map((i) => {
        const s = top[i];
        return (
          <article
            key={s.id}
            data-flip-id={s.id}
            className="croom-place"
            data-place={i + 1}
            data-rank={s.rank}
            data-score={s.score}
          >
            <div className="croom-place-person">
              {finished && i === 0 && (
                <Trophy className="croom-place-trophy" aria-hidden="true" />
              )}
              <span className="croom-ring">
                <Avatar avatar={s.avatar} name={s.name} />
                <span className="croom-badge" aria-hidden="true">
                  {s.rank === 1
                    ? t("1er", "1st")
                    : s.rank === 2
                      ? t("2e", "2nd")
                      : s.rank === 3
                        ? t("3e", "3rd")
                        : t(`${s.rank}e`, `${s.rank}th`)}
                </span>
              </span>
              <strong className="croom-place-name">
                <bdi>{s.name}</bdi>
              </strong>
              <span className="croom-place-score">
                {s.score}
                <small> pts</small>
              </span>
            </div>
            <div
              className="croom-block"
              aria-label={t("Rang", "Rank") + " " + s.rank}
            >
              <span className="croom-block-rank" aria-hidden="true">
                {s.rank}
              </span>
            </div>
          </article>
        );
      })}
    </section>
  );
}

function Ranks({ scores, size }: { scores: Score[]; size: number }) {
  const { t } = useLocale();
  const rest = scores.slice(3);
  const pages = Math.max(1, Math.ceil(rest.length / size));
  const [page, setPage] = useState(0);
  useEffect(() => {
    if (pages < 2) return setPage(0);
    const timer = window.setInterval(
      () => setPage((p) => (p + 1) % pages),
      8000,
    );
    return () => window.clearInterval(timer);
  }, [pages]);
  const current = Math.min(page, pages - 1);
  const shown = rest.slice(current * size, current * size + size);
  if (!rest.length) return null;
  const from = current * size + 4;
  const to = from + shown.length - 1;
  return (
    <section className="croom-panel croom-ranks">
      <header className="croom-panel-head">
        <h2 className="croom-micro">
          {t("Suite du classement", "Next places")}
        </h2>
        <span className="croom-range">
          {from === to ? from : t(`${from} à ${to}`, `${from} to ${to}`)}{" "}
          {t("sur", "of")} {scores.length}
        </span>
      </header>
      <ol key={current} className="croom-rank-list">
        {shown.map((s, i) => (
          <li
            key={s.id}
            data-flip-id={s.id}
            data-rank={s.rank}
            style={{ "--i": i } as React.CSSProperties}
          >
            <span className="croom-rank-num">{s.rank}</span>
            <Avatar avatar={s.avatar} name={s.name} />
            <bdi>{s.name}</bdi>
            <strong>
              {s.score}
              <small> pts</small>
            </strong>
          </li>
        ))}
      </ol>
    </section>
  );
}

function SideJoin({ code }: { code: string }) {
  const { t } = useLocale();
  return (
    <section className="croom-panel croom-side-join">
      <span className="croom-micro">
        {t("Encore le temps de rejoindre", "Still time to join")}
      </span>
      <div className="croom-qr croom-qr-small">
        <QRCodeSVG value={joinUrl(code)} size={200} marginSize={0} />
      </div>
      <CodeLines code={code} />
    </section>
  );
}

function Challenges({ session }: { session: Session }) {
  const { t } = useLocale();
  return (
    <section className="croom-panel croom-challenges">
      <header className="croom-panel-head">
        <h2 className="croom-micro">{t("Les défis", "Challenges")}</h2>
        {session.speedBonus && (
          <span className="croom-bonus">
            <Zap aria-hidden="true" />
            {t("Bonus de rapidité", "Speed bonus")}
          </span>
        )}
      </header>
      <ol>
        {session.tasks.map((task) => (
          <li key={task.id}>
            <bdi dir="auto">{task.title}</bdi>
            <strong>
              {task.points}
              <small> pts</small>
            </strong>
          </li>
        ))}
      </ol>
    </section>
  );
}

function Board({
  session,
  scores,
  phase,
  canJoin,
}: {
  session: Session;
  scores: Score[];
  phase: Phase;
  canJoin: boolean;
}) {
  const { t } = useLocale();
  const finished = phase === "finished";
  const area = useRef<HTMLDivElement>(null);
  useFlip(area, scores.map((s) => s.id + ":" + s.rank).join("|"));
  return (
    <div
      className="croom-board"
      data-finished={finished || undefined}
      data-side={!finished || scores.length > 3 ? "" : undefined}
    >
      <div className="croom-main" ref={area}>
        <div className="croom-board-head">
          {finished && <Trophy className="croom-trophy" aria-hidden="true" />}
          <h1>
            {finished
              ? t("Classement final", "Final leaderboard")
              : t("Classement en direct", "Live leaderboard")}
          </h1>
          {phase === "review" && (
            <p>
              {t(
                "Les scores restent provisoires pendant les corrections.",
                "Scores stay provisional while the organizer reviews.",
              )}
            </p>
          )}
        </div>
        {scores.length ? (
          <>
            <Podium scores={scores} finished={finished} />
          </>
        ) : (
          <p className="croom-empty croom-empty-board">
            {t(
              "Le podium se remplira avec les premiers défis validés.",
              "The podium fills up as the first challenges are approved.",
            )}
          </p>
        )}
      </div>
      {!finished && (
        <aside className="croom-side">
          {canJoin && <SideJoin code={session.code} />}
          {scores.length > 3 ? (
            <Ranks scores={scores} size={canJoin ? 4 : 7} />
          ) : (
            <Challenges session={session} />
          )}
        </aside>
      )}
      {finished && scores.length > 3 && (
        <aside className="croom-side">
          <Ranks scores={scores} size={8} />
        </aside>
      )}
    </div>
  );
}

function Final({
  scores,
  onRefresh,
}: {
  scores: Score[];
  onRefresh: () => void;
}) {
  const { t } = useLocale();
  const table = useRef<HTMLElement>(null);
  return (
    <div className="croom-final">
      <section className="croom-final-hero">
        <h1 className="croom-final-title">
          {t("Classement final", "Final leaderboard")}
        </h1>
        {scores.length ? (
          <Podium scores={scores} finished />
        ) : (
          <p className="croom-empty croom-empty-board">
            {t("Aucun score à afficher.", "No scores to show.")}
          </p>
        )}
        {scores.length > 3 && (
          <button
            type="button"
            className="croom-scroll-cue"
            onClick={() =>
              table.current?.scrollIntoView({ behavior: "smooth" })
            }
          >
            {t("Classement complet", "Full leaderboard")}
            <ChevronDown aria-hidden="true" />
          </button>
        )}
      </section>
      <section className="croom-final-table" ref={table}>
        <header>
          <h2>{t("Classement complet", "Full leaderboard")}</h2>
          <Button className="secondary" onClick={onRefresh}>
            {t("Actualiser le classement", "Refresh leaderboard")}
          </Button>
        </header>
        <ol>
          {scores.map((s, i) => (
            <li
              key={s.id}
              data-rank={s.rank}
              data-top={s.rank <= 3 ? s.rank : undefined}
              style={{ "--i": i } as React.CSSProperties}
            >
              <span className="croom-final-rank">{s.rank}</span>
              <Avatar avatar={s.avatar} name={s.name} />
              <bdi>{s.name}</bdi>
              <strong>
                {s.score}
                <small> pts</small>
              </strong>
            </li>
          ))}
        </ol>
      </section>
      <Confetti />
    </div>
  );
}

/** The room's sounds: arrivals, the start, the last seconds, time up and the final. */
function useRoomSounds(phase: Phase, seconds: number | null, people: number) {
  const last = useRef<{ phase: Phase; people: number; lowest: number }>();
  useEffect(() => armSound("projection"), []);
  useEffect(() => {
    const before = last.current;
    const running = phase === "running" && seconds !== null;
    const lowest =
      running && before?.phase === "running"
        ? Math.min(before.lowest, seconds)
        : running
          ? seconds
          : Infinity;
    last.current = { phase, people, lowest };
    if (!before) return;
    if (phase === "lobby") arrivalSound(before.people, people, "projection");
    else if (phase === "running" && before.phase === "lobby")
      playSound("launch", "projection");
    else if (
      phase === "review" &&
      before.phase === "running" &&
      before.lowest !== 0
    )
      playSound("timeUp", "projection");
    else if (phase === "finished" && before.phase !== "finished")
      playSound("final", "projection");
    if (!running || seconds >= before.lowest) return;
    if (seconds === 0) playSound("timeUp", "projection");
    else if (seconds <= 5) playSound("urgent", "projection");
  }, [phase, seconds, people]);
}

export function ChallengeRoom({
  session,
  scores,
  seconds,
  status,
  onRefresh,
}: {
  session: Session;
  scores: Score[];
  seconds: number | null;
  status?: ReactNode;
  onRefresh: () => void;
}) {
  const { t } = useLocale();
  const phase: Phase =
    session.state === "lobby" ||
    session.state === "running" ||
    session.state === "review" ||
    session.state === "finished"
      ? session.state
      : "lobby";
  const dark = phase !== "lobby";
  const canJoin = phase === "running" && seconds !== 0;
  const ending = phase === "running" && seconds !== null && seconds <= 60;
  const added = useTimeAdded(session.endsAt);
  useRoomSounds(phase, seconds, scores.length);
  return (
    <main
      className="croom quiz-theme"
      data-theme={dark ? "dark" : "light"}
      data-phase={phase}
    >
      <header className="croom-head">
        <Logo tone={dark ? "inverse" : "ink"} />
        <span className="croom-sep" aria-hidden="true" />
        <span className="croom-head-title" dir="auto" title={session.title}>
          {frenchSpacing(session.title)}
        </span>
        <PhasePill phase={phase} />
      </header>
      <div className="croom-scene" key={dark ? "dark" : "light"}>
        {phase === "lobby" ? (
          <Lobby session={session} people={scores} />
        ) : phase === "finished" ? (
          <Final scores={scores} onRefresh={onRefresh} />
        ) : (
          <Board
            session={session}
            scores={scores}
            phase={phase}
            canJoin={canJoin}
          />
        )}
      </div>
      <footer className="croom-foot" hidden={phase === "finished"}>
        {phase === "lobby" ? (
          <Clock
            seconds={session.durationMinutes * 60}
            label={t("Durée prévue", "Planned duration")}
            state="waiting"
          />
        ) : phase === "running" ? (
          <div className="croom-clock-row">
            <Clock
              seconds={seconds}
              label={
                ending
                  ? t("Dernière minute", "Last minute")
                  : t("Temps restant", "Time remaining")
              }
              state={ending ? "ending" : undefined}
            />
            {added !== null && (
              <span className="croom-added" role="status" key={session.endsAt}>
                +{added} min
              </span>
            )}
          </div>
        ) : (
          <div className="croom-clock">
            <span className="croom-micro">
              {phase === "review"
                ? t("Temps écoulé", "Time is up")
                : t("Résultats", "Results")}
            </span>
            <span className="croom-foot-note">
              {phase === "review" ? (
                <>
                  <Hourglass aria-hidden="true" />
                  {t(
                    "Validation des derniers défis",
                    "Approving the last challenges",
                  )}
                </>
              ) : (
                t("Validés par l’organisateur", "Approved by the organizer")
              )}
            </span>
          </div>
        )}
        <div className="croom-facts">
          <span>
            <strong>{session.tasks.length}</strong>{" "}
            {session.tasks.length === 1
              ? t("défi", "challenge")
              : t("défis", "challenges")}
          </span>
          <span>
            <strong>{scores.length}</strong>{" "}
            {scores.length === 1
              ? t("participant", "participant")
              : t("participants", "participants")}
          </span>
        </div>
        <div className="croom-foot-end">
          {status}
          <SoundToggle surface="projection" />
          {phase === "finished" && (
            <Button className="secondary" onClick={onRefresh}>
              {t("Actualiser le classement", "Refresh leaderboard")}
            </Button>
          )}
        </div>
      </footer>
    </main>
  );
}
