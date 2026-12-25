/**
 * Question types on the phone and in the corrections: put items in order,
 * match pairs, type a short answer or a word for the cloud.
 *
 * An ordered item moves with its up and down buttons, is dragged by its
 * letter, or is picked up from the keyboard with Space or Enter, moved with
 * the arrows, set down with Space and put back with Escape. Pairs are linked
 * by touching an item, then its match, as on a paper matching game. Every
 * change is announced.
 */
import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type Announcements,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { ArrowDown, ArrowUp, Check, X } from "lucide-react";
import type {
  QuizAnswer,
  QuizCorrection,
  QuizPublicQuestion,
} from "../../../shared/quiz.ts";
import {
  QUIZ_SHORT_ANSWER_MAX,
  QUIZ_WORD_MAX,
  quizIsArranged,
} from "../../../shared/quiz-question-types.ts";
import { useLocale } from "../../lib/i18n.tsx";
import { Button } from "../../ui/components.tsx";
import { QuizError } from "./QuizError.tsx";
import { QuizWordCloud } from "./QuizWordCloud.tsx";
import type { QuizActor } from "../../lib/quiz-client.ts";
import "./quiz-types.css";

type Item = { id: string; text: string };

const same = (a: string[], b: string[]) =>
  a.length === b.length && a.every((id, i) => id === b[i]);

/** The answer field for a question type, in place of the choice buttons. */
export function QuizTypedAnswer({
  question,
  recorded,
  editable,
  send,
  onRecorded,
  once = false,
}: {
  question: QuizPublicQuestion;
  recorded: QuizAnswer | null | undefined;
  editable: boolean;
  /**
   * Rythme libre: nothing is saved along the way, the participant submits
   * once and the answer is final.
   */
  once?: boolean;
  /** Absent in the editor's preview: nothing is sent. */
  send?: (fields: { order: string[] } | { text: string }) => Promise<unknown>;
  onRecorded?: () => void;
}) {
  const own = recorded?.questionId === question.id ? recorded : null;
  const [status, setStatus] = useState<"idle" | "sending" | "recorded">(
    own ? "recorded" : "idle",
  );
  const [error, setError] = useState<unknown>();
  const submit = async (fields: { order: string[] } | { text: string }) => {
    if (!send) return false;
    setStatus("sending");
    setError(undefined);
    try {
      await send(fields);
      setStatus("recorded");
      onRecorded?.();
      return true;
    } catch (cause) {
      setError(cause);
      setStatus(own ? "recorded" : "idle");
      return false;
    }
  };
  return quizIsArranged(question) ? (
    <ArrangedAnswer
      key={question.id}
      question={question}
      recorded={own?.order}
      editable={editable && Boolean(send)}
      status={status}
      error={error}
      submit={submit}
      once={once}
    />
  ) : (
    <TextAnswer
      key={question.id}
      question={question}
      recorded={own?.text}
      editable={editable && Boolean(send)}
      status={status}
      error={error}
      submit={submit}
      once={once}
    />
  );
}

function ArrangedAnswer(props: FieldProps<string[]>) {
  return props.question.questionType === "match" ? (
    <MatchAnswer {...props} />
  ) : (
    <OrderAnswer {...props} />
  );
}

type FieldProps<T> = {
  question: QuizPublicQuestion;
  recorded: T | undefined;
  editable: boolean;
  status: "idle" | "sending" | "recorded";
  error: unknown;
  submit: (fields: { order: string[] } | { text: string }) => Promise<boolean>;
  once?: boolean;
};

const letter = (index: number) => String.fromCharCode(65 + index);
type Side = "left" | "right";
type Picked = { side: Side; key: string } | undefined;

/** Records a full answer shortly after the last change, so a series is one record. */
function useSettledSave(
  submit: FieldProps<string[]>["submit"],
  recorded: string[] | undefined,
) {
  const saved = useRef<string[] | undefined>(recorded);
  const timer = useRef<ReturnType<typeof setTimeout>>();
  useEffect(() => () => clearTimeout(timer.current), []);
  const cancel = () => clearTimeout(timer.current);
  const schedule = (next: string[]) => {
    cancel();
    timer.current = setTimeout(() => {
      if (saved.current && same(saved.current, next)) return;
      void submit({ order: next }).then((ok) => {
        if (ok) saved.current = next;
      });
    }, 600);
  };
  const now = (next: string[]) => {
    cancel();
    void submit({ order: next }).then((ok) => {
      if (ok) saved.current = next;
    });
  };
  return { saved, schedule, cancel, now };
}

function OrderAnswer({
  question,
  recorded,
  editable,
  status,
  error,
  submit,
  once,
}: FieldProps<string[]>) {
  const { t } = useLocale();
  const [order, setOrder] = useState<string[]>(
    recorded?.length ? recorded : question.choices.map((c) => c.id),
  );
  const { saved, schedule, now } = useSettledSave(submit, recorded);
  const change = (next: string[]) => {
    setOrder(next);
    if (!once) schedule(next);
  };
  const dirty = !saved.current || !same(saved.current, order);
  if (once)
    return (
      <div className="quiz-typed">
        <p id={`quiz-arrange-help-${question.id}`} className="quiz-typed-help">
          {t(
            "Du premier au dernier. Déplacez un élément avec ses flèches, ou faites-le glisser par sa lettre.",
            "First to last. Move an item with its arrows, or drag it by its letter.",
          )}
        </p>
        <QuizArrangeList
          items={question.choices.map((c) => ({ id: c.id, text: c.text }))}
          order={order}
          onChange={change}
          disabled={!editable || status === "sending"}
          describedBy={`quiz-arrange-help-${question.id}`}
        />
        <OnceSubmit
          ready={editable && status !== "sending"}
          onSubmit={() => void submit({ order })}
        />
        {Boolean(error) && <QuizError error={error} />}
      </div>
    );
  return (
    <div className="quiz-typed">
      <p id={`quiz-arrange-help-${question.id}`} className="quiz-typed-help">
        {t(
          "Du premier au dernier. Déplacez un élément avec ses flèches, ou faites-le glisser par sa lettre.",
          "First to last. Move an item with its arrows, or drag it by its letter.",
        )}
      </p>
      <QuizArrangeList
        items={question.choices.map((c) => ({ id: c.id, text: c.text }))}
        order={order}
        onChange={change}
        disabled={!editable}
        describedBy={`quiz-arrange-help-${question.id}`}
      />
      <TypedStatus
        status={dirty && status === "recorded" ? "changed" : status}
        empty={t("Ordre pas encore envoyé", "Order not sent yet")}
      />
      {editable && !saved.current && status === "idle" && (
        <Button onClick={() => now(order)}>
          {t("Valider cet ordre", "Confirm this order")}
        </Button>
      )}
      {Boolean(error) && <QuizError error={error} />}
    </div>
  );
}

/**
 * Items keep their letter, shape and colour wherever they move; the place
 * numbers on the left do not move. Buttons, a drag by the letter, or the
 * keyboard (Space, arrows, Space, Escape) rearrange them.
 */
export function QuizArrangeList({
  items,
  order,
  onChange,
  disabled,
  describedBy,
}: {
  items: Item[];
  order: string[];
  onChange: (order: string[]) => void;
  disabled: boolean;
  describedBy?: string;
}) {
  const { t } = useLocale();
  const identity = new Map(items.map((item, i) => [item.id, i]));
  const byId = new Map(items.map((item) => [item.id, item]));
  const total = order.length;
  const name = (id: string | number) => byId.get(String(id))?.text ?? "";
  const position = (id: string | number) => order.indexOf(String(id)) + 1;
  const where = (n: number) =>
    `${t("position", "position")} ${n} ${t("sur", "of")} ${total}`;
  const announcements: Announcements = {
    onDragStart: ({ active }) =>
      `${name(active.id)} ${t("saisi", "picked up")}, ${where(position(active.id))}.`,
    onDragOver: ({ active, over }) =>
      over
        ? `${name(active.id)}, ${where(position(over.id))}.`
        : `${name(active.id)}.`,
    onDragEnd: ({ active, over }) =>
      `${name(active.id)} ${t("posé", "dropped")}, ${where(position(over?.id ?? active.id))}.`,
    onDragCancel: ({ active }) =>
      `${t("Déplacement annulé.", "Move cancelled.")} ${name(active.id)}, ${where(position(active.id))}.`,
  };
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );
  const [moved, setMoved] = useState("");
  const move = (index: number, delta: number) => {
    onChange(arrayMove(order, index, index + delta));
    setMoved(`${name(order[index])}, ${where(index + delta + 1)}.`);
  };
  const end = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    onChange(
      arrayMove(
        order,
        order.indexOf(String(active.id)),
        order.indexOf(String(over.id)),
      ),
    );
  };
  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragEnd={end}
      accessibility={{
        announcements,
        screenReaderInstructions: {
          draggable: t(
            "Appuyez sur Espace ou Entrée pour saisir l’élément, sur les flèches pour le déplacer, sur Espace pour le poser, sur Échap pour annuler.",
            "Press Space or Enter to pick the item up, the arrows to move it, Space to drop it, Escape to cancel.",
          ),
        },
      }}
    >
      <SortableContext items={order} strategy={verticalListSortingStrategy}>
        <ol className="quiz-arrange" aria-describedby={describedBy}>
          {order.map((id, index) => (
            <li key={id} className="quiz-arrange-row">
              <span className="quiz-arrange-place" aria-hidden="true">
                {index + 1}
              </span>
              <ArrangeCard
                id={id}
                index={index}
                identity={identity.get(id) ?? 0}
                text={name(id)}
                label={`${name(id)}, ${where(index + 1)}`}
                total={total}
                disabled={disabled}
                move={move}
              />
            </li>
          ))}
        </ol>
      </SortableContext>
      <span className="visually-hidden" role="status" aria-live="polite">
        {moved}
      </span>
    </DndContext>
  );
}

function ArrangeCard({
  id,
  index,
  identity,
  text,
  label,
  total,
  disabled,
  move,
}: {
  id: string;
  index: number;
  identity: number;
  text: string;
  label: string;
  total: number;
  disabled: boolean;
  move: (index: number, delta: number) => void;
}) {
  const { t } = useLocale();
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id, disabled });
  return (
    <div
      ref={setNodeRef}
      className="quiz-arrange-card quiz-tile"
      data-dragging={isDragging || undefined}
      data-choice-index={identity}
      style={{ transform: CSS.Translate.toString(transform), transition }}
    >
      <button
        ref={setActivatorNodeRef}
        type="button"
        className="quiz-arrange-handle"
        aria-label={`${t("Déplacer", "Move")} ${label}`}
        disabled={disabled}
        {...attributes}
        {...listeners}
      >
        <strong className="quiz-choice-symbol" aria-hidden="true">
          {letter(identity)}
        </strong>
      </button>
      <bdi className="quiz-arrange-text">{text}</bdi>
      <button
        type="button"
        className="quiz-arrange-step"
        aria-label={`${t("Monter", "Move up")} ${label}`}
        disabled={disabled || index === 0}
        onClick={() => move(index, -1)}
      >
        <ArrowUp aria-hidden="true" />
      </button>
      <button
        type="button"
        className="quiz-arrange-step"
        aria-label={`${t("Descendre", "Move down")} ${label}`}
        disabled={disabled || index === total - 1}
        onClick={() => move(index, 1)}
      >
        <ArrowDown aria-hidden="true" />
      </button>
    </div>
  );
}

function MatchAnswer({
  question,
  recorded,
  editable,
  status,
  error,
  submit,
  once,
}: FieldProps<string[]>) {
  const { t } = useLocale();
  const lefts = question.choices.map((c) => ({ id: c.id, text: c.text }));
  const rights = question.pairs ?? [];
  const [links, setLinks] = useState<(string | undefined)[]>(() =>
    lefts.map((_, i) => recorded?.[i]),
  );
  const [picked, setPicked] = useState<Picked>();
  const [said, setSaid] = useState("");
  const { saved, schedule, cancel } = useSettledSave(submit, recorded);
  const rightText = (id: string) => rights.find((r) => r.id === id)?.text ?? "";
  const link = (left: number, right: string) => {
    const next = [...links];
    if (next[left] === right) {
      next[left] = undefined;
      setSaid(`${lefts[left].text} ${t("détaché", "unlinked")}.`);
    } else {
      // The right-hand answer leaves its former partner, which takes this
      // item's former answer: every link stays one to one.
      const other = next.indexOf(right);
      if (other >= 0) next[other] = next[left];
      next[left] = right;
      setSaid(
        `${lefts[left].text} ${t("relié à", "linked to")} ${rightText(right)}.`,
      );
    }
    setLinks(next);
    setPicked(undefined);
    if (once) return;
    if (next.every(Boolean)) schedule(next as string[]);
    else cancel();
  };
  const tap = (side: Side, key: string) => {
    if (!picked || picked.side === side) {
      setPicked(
        picked?.side === side && picked.key === key ? undefined : { side, key },
      );
      return;
    }
    if (side === "left") link(Number(key), picked.key);
    else link(Number(picked.key), key);
  };
  const complete = links.every(Boolean);
  const dirty =
    !saved.current || !complete || !same(saved.current, links as string[]);
  return (
    <div className="quiz-typed">
      <p className="quiz-typed-help">
        {t(
          "Touchez un élément, puis son associé. Touchez à nouveau une paire reliée pour la défaire.",
          "Tap an item, then its match. Tap a linked pair again to undo it.",
        )}
      </p>
      <QuizMatchBoard
        lefts={lefts}
        rights={rights}
        links={links}
        picked={picked}
        onTap={editable && status !== "sending" ? tap : undefined}
      />
      <span className="visually-hidden" role="status" aria-live="polite">
        {said}
      </span>
      {once ? (
        <OnceSubmit
          ready={editable && complete && status !== "sending"}
          hint={
            complete
              ? undefined
              : t(
                  "Reliez toutes les paires pour valider.",
                  "Link every pair to submit.",
                )
          }
          onSubmit={() => void submit({ order: links as string[] })}
        />
      ) : (
        <TypedStatus
          status={
            !complete
              ? saved.current
                ? "changed"
                : "idle"
              : dirty && status === "recorded"
                ? "changed"
                : status
          }
          empty={t(
            "Reliez toutes les paires pour envoyer",
            "Link every pair to send",
          )}
        />
      )}
      {Boolean(error) && <QuizError error={error} />}
    </div>
  );
}

type Point = { x: number; y: number };

/**
 * Two columns joined by lines, as on a paper matching game. Left items keep
 * the letter, shape and colour of a choice; a linked right answer takes the
 * letter of its partner, so the link never rests on colour alone.
 */
export function QuizMatchBoard({
  lefts,
  rights,
  links,
  picked,
  onTap,
  notes,
  marks,
}: {
  lefts: Item[];
  rights: Item[];
  links: (string | undefined)[];
  picked?: Picked;
  onTap?: (side: Side, key: string) => void;
  /** A short line under each left item, such as the share who found it. */
  notes?: string[];
  marks?: (boolean | undefined)[];
}) {
  const { t } = useLocale();
  const box = useRef<HTMLDivElement>(null);
  const [geometry, setGeometry] = useState<{
    lefts: (Point | undefined)[];
    rights: Map<string, Point>;
  }>({ lefts: [], rights: new Map() });
  const signature = links.join("|") + lefts.length + rights.length;
  useLayoutEffect(() => {
    const element = box.current;
    if (!element) return;
    const measure = () => {
      const frame = element.getBoundingClientRect();
      const rtl = getComputedStyle(element).direction === "rtl";
      const edge = (node: Element | null, end: boolean): Point | undefined => {
        if (!node) return undefined;
        const r = node.getBoundingClientRect();
        const right = end !== rtl;
        return {
          x: (right ? r.right : r.left) - frame.left,
          y: r.top + r.height / 2 - frame.top,
        };
      };
      setGeometry({
        lefts: lefts.map((_, i) =>
          edge(element.querySelector(`[data-match-left="${i}"]`), true),
        ),
        rights: new Map(
          rights.flatMap((r) => {
            const p = edge(
              element.querySelector(`[data-match-right="${CSS_ESCAPE(r.id)}"]`),
              false,
            );
            return p ? [[r.id, p] as const] : [];
          }),
        ),
      });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
    // Measured again whenever a link or the size of either column changes.
  }, [signature]);
  const partner = new Map(
    links.flatMap((id, i) => (id ? [[id, i] as const] : [])),
  );
  const leftLabel = (item: Item, i: number) => {
    const id = links[i];
    const right = rights.find((r) => r.id === id);
    return `${letter(i)}, ${item.text}, ${
      right
        ? `${t("relié à", "linked to")} ${right.text}`
        : t("pas encore relié", "not linked yet")
    }`;
  };
  const lines = (
    <svg className="quiz-match-lines" aria-hidden="true">
      {links.map((id, i) => {
        const a = geometry.lefts[i];
        const b = id ? geometry.rights.get(id) : undefined;
        return a && b ? (
          <g key={i} className="quiz-match-line" data-choice-index={i}>
            <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} />
            <circle cx={a.x} cy={a.y} r="5" />
            <circle cx={b.x} cy={b.y} r="5" />
          </g>
        ) : null;
      })}
    </svg>
  );
  // At the reveal each item faces its right answer, row by row, and the
  // answer carries the share of the room and the participant's own mark.
  if (notes)
    return (
      <div ref={box} className="quiz-match" data-aligned="">
        {lines}
        <ol className="quiz-match-rows">
          {lefts.map((item, i) => {
            const right = rights.find((r) => r.id === links[i]);
            return (
              <li key={item.id} className="quiz-match-row">
                <div
                  className="quiz-match-item quiz-tile"
                  data-choice-index={i}
                  data-match-left={i}
                >
                  <strong className="quiz-choice-symbol" aria-hidden="true">
                    {letter(i)}
                  </strong>
                  <bdi className="quiz-match-text">{item.text}</bdi>
                </div>
                <div
                  className="quiz-match-item quiz-match-right"
                  data-match-right={right?.id}
                  data-linked=""
                >
                  <span className="quiz-match-text">
                    <bdi>{right?.text}</bdi>
                    <small>
                      {marks?.[i] !== undefined && (
                        <span className="quiz-typed-mark" data-right={marks[i]}>
                          {marks[i] ? (
                            <Check
                              aria-label={t("Paire trouvée", "Pair found")}
                            />
                          ) : (
                            <X aria-label={t("Paire manquée", "Pair missed")} />
                          )}
                        </span>
                      )}
                      {notes[i]}
                    </small>
                  </span>
                </div>
              </li>
            );
          })}
        </ol>
      </div>
    );
  return (
    <div ref={box} className="quiz-match">
      {lines}
      <ol className="quiz-match-column">
        {lefts.map((item, i) => {
          const content = (
            <>
              <strong className="quiz-choice-symbol" aria-hidden="true">
                {letter(i)}
              </strong>
              <bdi className="quiz-match-text">{item.text}</bdi>
            </>
          );
          return (
            <li key={item.id}>
              {onTap ? (
                <button
                  type="button"
                  className="quiz-match-item quiz-tile"
                  data-choice-index={i}
                  data-match-left={i}
                  aria-pressed={
                    picked?.side === "left" && picked.key === String(i)
                  }
                  aria-label={leftLabel(item, i)}
                  onClick={() => onTap("left", String(i))}
                >
                  {content}
                </button>
              ) : (
                <div
                  className="quiz-match-item quiz-tile"
                  data-choice-index={i}
                  data-match-left={i}
                >
                  {content}
                </div>
              )}
            </li>
          );
        })}
      </ol>
      <ol className="quiz-match-column">
        {rights.map((item) => {
          const i = partner.get(item.id);
          const content = (
            <>
              {i !== undefined && (
                <span className="quiz-match-badge" data-choice-index={i}>
                  <strong className="quiz-choice-symbol" aria-hidden="true">
                    {letter(i)}
                  </strong>
                </span>
              )}
              <bdi className="quiz-match-text">{item.text}</bdi>
            </>
          );
          const label = `${item.text}, ${
            i !== undefined
              ? `${t("relié à", "linked to")} ${lefts[i]?.text ?? ""}`
              : t("pas encore relié", "not linked yet")
          }`;
          return (
            <li key={item.id}>
              {onTap ? (
                <button
                  type="button"
                  className="quiz-match-item quiz-match-right"
                  data-match-right={item.id}
                  data-linked={i !== undefined || undefined}
                  aria-pressed={
                    picked?.side === "right" && picked.key === item.id
                  }
                  aria-label={label}
                  onClick={() => onTap("right", item.id)}
                >
                  {content}
                </button>
              ) : (
                <div
                  className="quiz-match-item quiz-match-right"
                  data-match-right={item.id}
                  data-linked={i !== undefined || undefined}
                >
                  {content}
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

const CSS_ESCAPE = (value: string) => globalThis.CSS?.escape?.(value) ?? value;

function TextAnswer({
  question,
  recorded,
  editable,
  status,
  error,
  submit,
  once,
}: FieldProps<string>) {
  const { t } = useLocale();
  const id = useId();
  const cloud = question.questionType === "wordcloud";
  const max = cloud ? QUIZ_WORD_MAX : QUIZ_SHORT_ANSWER_MAX;
  const [value, setValue] = useState(recorded ?? "");
  const [saved, setSaved] = useState(recorded);
  const trimmed = value.trim().replace(/\s+/g, " ");
  const changed = trimmed !== (saved ?? "");
  const send = (event: FormEvent) => {
    event.preventDefault();
    if (trimmed && changed && editable)
      void submit({ text: trimmed }).then((ok) => {
        if (ok) setSaved(trimmed);
      });
  };
  return (
    <form className="quiz-typed" onSubmit={send}>
      <label className="field" htmlFor={id}>
        {cloud
          ? t("Votre mot ou courte expression", "Your word or short phrase")
          : t("Votre réponse", "Your answer")}
        <small>
          {cloud
            ? t(
                `${max} caractères au plus. La salle découvre le nuage de mots à la révélation.`,
                `${max} characters at most. The room sees the word cloud at the reveal.`,
              )
            : t(
                "Les majuscules et les accents ne comptent pas.",
                "Capitals and accents do not count.",
              )}
        </small>
      </label>
      <input
        id={id}
        className="quiz-typed-input"
        value={value}
        maxLength={max}
        autoComplete="off"
        autoCapitalize="off"
        spellCheck={false}
        enterKeyHint="send"
        disabled={!editable}
        onChange={(e) => setValue(e.target.value)}
      />
      <Button
        type="submit"
        disabled={!editable || !trimmed || !changed || status === "sending"}
      >
        {once
          ? t("Valider ma réponse", "Submit my answer")
          : saved
            ? t("Remplacer ma réponse", "Replace my answer")
            : t("Envoyer", "Send")}
      </Button>
      {once ? (
        <p className="help">
          {t(
            "Une fois validée, la réponse ne change plus.",
            "Once submitted, the answer cannot change.",
          )}
        </p>
      ) : (
        <TypedStatus
          status={
            saved && changed && status === "recorded" ? "changed" : status
          }
          empty={t("Écrivez votre réponse", "Type your answer")}
          recorded={saved}
        />
      )}
      {Boolean(error) && <QuizError error={error} />}
    </form>
  );
}

/** Rythme libre: one final submission, as for a choice. */
function OnceSubmit({
  ready,
  hint,
  onSubmit,
}: {
  ready: boolean;
  hint?: string;
  onSubmit: () => void;
}) {
  const { t } = useLocale();
  return (
    <>
      <Button disabled={!ready} onClick={onSubmit}>
        {t("Valider ma réponse", "Submit my answer")}
      </Button>
      <p className="help">
        {hint ??
          t(
            "Une fois validée, la réponse ne change plus.",
            "Once submitted, the answer cannot change.",
          )}
      </p>
    </>
  );
}

function TypedStatus({
  status,
  empty,
  recorded,
}: {
  status: "idle" | "sending" | "recorded" | "changed";
  empty: string;
  recorded?: string;
}) {
  const { t } = useLocale();
  const label = {
    idle: empty,
    sending: t("Enregistrement en cours", "Recording in progress"),
    recorded: t("Réponse enregistrée", "Answer recorded"),
    changed: t("Modification non envoyée", "Change not sent yet"),
  }[status];
  return (
    <div
      className="quiz-answer-status"
      data-state={
        status === "recorded"
          ? "confirmed"
          : status === "idle"
            ? "empty"
            : "sending"
      }
      role="status"
      aria-live="polite"
    >
      <strong className="quiz-answer-state-label">
        {label}
        {status === "recorded" && (
          <Check className="quiz-receipt-mark" aria-hidden="true" />
        )}
      </strong>
      {recorded && status !== "idle" && (
        <p>
          {t("Dernière réponse enregistrée", "Last recorded answer")} ·{" "}
          <bdi>{recorded}</bdi>
        </p>
      )}
    </div>
  );
}

/** Is this correction one of a question type? */
export function quizTypedCorrection(correction: QuizCorrection) {
  return Boolean(
    correction.correctOrder || correction.acceptedAnswers || correction.words,
  );
}

/**
 * The reveal of a question type, for the phone and the room screen: the right
 * order with the share of the room that placed each item, the accepted
 * answers, or the word cloud. With `answer`, the phone marks its own result.
 */
export function QuizTypedResults({
  correction,
  question,
  answered,
  answer,
  mediaScope,
}: {
  correction: QuizCorrection;
  question: QuizPublicQuestion | null;
  /** Participants who answered, for the shares; absent shares are not shown. */
  answered: number;
  answer?: QuizAnswer | null;
  /** Who reads the images: needed for a cloud drawn from an image. */
  mediaScope?: { sessionKey: string; actor: QuizActor };
}) {
  const { t, locale } = useLocale();
  const format = new Intl.NumberFormat(locale);
  const share = (n: number) =>
    `${answered ? Math.round((n / answered) * 100) : 0} %`;
  const own = answer && answer.questionId === question?.id ? answer : null;
  if (correction.words) {
    return correction.words.length ? (
      <QuizWordCloud
        words={correction.words}
        shape={correction.cloudShape}
        mask={correction.cloudMask}
        mediaScope={mediaScope}
        formatCount={(count) =>
          `${format.format(count)} ${count > 1 ? t("réponses", "answers") : t("réponse", "answer")}`
        }
      />
    ) : (
      <p>{t("Aucun mot à afficher.", "No words to show.")}</p>
    );
  }
  if (correction.acceptedAnswers) {
    const count = correction.acceptedCount ?? 0;
    return (
      <>
        <ul className="quiz-accepted">
          {correction.acceptedAnswers.map((a) => (
            <li key={a} className="quiz-correct-answer">
              <bdi>{a}</bdi>
            </li>
          ))}
        </ul>
        {correction.acceptedCount !== undefined && (
          <p className="quiz-poll-total">
            {answered
              ? `${format.format(count)} / ${format.format(answered)} ${t("réponses acceptées", "answers accepted")} · ${share(count)}`
              : t("Aucune réponse", "No answers")}
          </p>
        )}
      </>
    );
  }
  const key = correction.correctOrder ?? [];
  // Alone in rythme libre, the key comes without the shares of others.
  const counted = Boolean(correction.placedCounts);
  const shares = key.map((_, i) => share(correction.placedCounts?.[i] ?? 0));
  if (question?.questionType === "match") {
    const lefts = question.choices.map((c) => ({ id: c.id, text: c.text }));
    return (
      <>
        <QuizMatchBoard
          lefts={lefts}
          rights={question.pairs ?? []}
          links={key}
          notes={counted ? shares : undefined}
          marks={own ? key.map((id, i) => own.order?.[i] === id) : undefined}
        />
        {counted && (
          <p className="quiz-poll-total">
            {t(
              "Part des participants qui ont trouvé chaque paire",
              "Share of participants who found each pair",
            )}
          </p>
        )}
      </>
    );
  }
  const identity = new Map(question?.choices.map((c, i) => [c.id, i]) ?? []);
  const text = new Map(question?.choices.map((c) => [c.id, c.text]) ?? []);
  return (
    <>
      <ol className="quiz-arrange quiz-arrange-reveal">
        {key.map((id, i) => {
          const right = own ? own.order?.[i] === id : undefined;
          const placed = correction.placedCounts?.[i] ?? 0;
          const n = identity.get(id) ?? i;
          return (
            <li key={id} className="quiz-arrange-row">
              <span className="quiz-arrange-place" aria-hidden="true">
                {i + 1}
              </span>
              <div
                className="quiz-arrange-card quiz-tile"
                data-choice-index={n}
              >
                <strong className="quiz-choice-symbol" aria-hidden="true">
                  {letter(n)}
                </strong>
                <span className="quiz-match-text">
                  <bdi>{text.get(id)}</bdi>
                  {counted && (
                    <small>
                      {t("bien placé par", "placed right by")} {shares[i]}
                    </small>
                  )}
                </span>
                {right !== undefined && (
                  <span className="quiz-typed-mark" data-right={right}>
                    {right ? (
                      <Check aria-label={t("Bien placé", "In place")} />
                    ) : (
                      <X aria-label={t("Mal placé", "Out of place")} />
                    )}
                  </span>
                )}
                {counted && (
                  <span
                    className="quiz-tile-bar"
                    aria-hidden="true"
                    style={{
                      inlineSize: `${answered ? (placed / answered) * 100 : 0}%`,
                    }}
                  />
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </>
  );
}

/**
 * Lays a word cloud out around its centre: the most frequent words sit in
 * the middle and largest, the others mix around them. The
 * size follows the square root of the count, so one popular word does not
 * crush the others. Three tones alternate; the leading words take the accent.
 */
