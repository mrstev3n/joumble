import { useEffect, useRef, useState } from "react";
import {
  Link,
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router";
import { Copy, Plus, Trash2 } from "lucide-react";
import { useLocale } from "../lib/i18n.tsx";
import { Button, Select } from "../ui/components.tsx";
import { quizGet } from "../lib/quiz-client.ts";
import {
  listQuizSpaces,
  getQuizPreparation,
  createEditorCommands,
  createQuizAccessCommands,
  quizImagePayload,
} from "../lib/quiz-editor-client.ts";
import type { QuizMedia, QuizSpace } from "../../shared/quiz-access.ts";
import {
  fetchActivityDraft,
  fetchDraft,
  useDraftRecord,
} from "./organizer-space/drafts.tsx";
import {
  announceNext,
  NoticeProvider,
  useNotice,
} from "./organizer-space/Undo.tsx";
import { useDateFormat } from "./organizer-space/ui.tsx";
import {
  pictureFile,
  quizFromTemplate,
  templateById,
} from "./organizer-space/templates.ts";
import {
  knownQuizActivity,
  liveEditorUrl,
  liveKind,
  refreshOrganizerData,
} from "./organizer-space/data.ts";
import type {
  QuizActivity,
  QuizContent,
  QuizQuestion,
  QuizSnapshot,
} from "../../shared/quiz.ts";
import { quizIsLive, quizIsQuiz, quizIsSelfPaced } from "../../shared/quiz.ts";
import { createOperationScope } from "./organizer-flow/operation.ts";
import {
  duplicateQuestion,
  newQuestion,
  newQuiz,
  questionHasImages,
  quizReadiness,
  withConsistentMedia,
} from "./quiz-editor/model.ts";
import { TimingSettings } from "./quiz-editor/Timing.tsx";
import { JokerSettings } from "./quiz-editor/Jokers.tsx";
import { LivePreview } from "./quiz-editor/LivePreview.tsx";
import { GameSummary } from "./quiz-editor/GameSummary.tsx";
import { QuestionSources } from "./quiz-editor/QuestionSources.tsx";
import { QuestionStage } from "./quiz-editor/QuestionStage.tsx";
import { QuestionPanel } from "./quiz-editor/QuestionPanel.tsx";
import { SessionPreparationRoute } from "./quiz-editor/SessionSetup.tsx";
import { QuizError } from "./quiz-editor/Feedback.tsx";
import {
  EditorSheet,
  EditorShell,
  type EditorItem,
  type SaveState,
} from "./editor-shell/EditorShell.tsx";
import { moveItem } from "./editor-shell/model.ts";
import {
  LeaveDialog,
  useEditHistory,
  useEditorShortcuts,
  useRecoveryCopy,
  useUnloadWarning,
} from "./editor-shell/saving.tsx";
import { activityFromSaved } from "./organizer-space/saved-templates.ts";
import { takeGeneratedQuiz } from "./organizer-space/GenerateQuiz.tsx";
import "./quiz-play/quiz-theme.css";
import "./quiz-editor/editor.css";
import "./quiz-editor/stage.css";
export default function QuizEditor() {
  const { id } = useParams();
  const [search] = useSearchParams();
  const draft = search.get("brouillon") ?? undefined;
  const template = search.get("modele") ?? undefined;
  const generated = search.get("genere") ?? undefined;
  return (
    <NoticeProvider>
      <QuizForm
        key={
          id ??
          (draft
            ? "draft:" + draft
            : template
              ? "tpl:" + template
              : generated
                ? "gen:" + generated
                : "new")
        }
        activityId={id}
        draftParam={draft}
        templateParam={template}
        generatedParam={generated}
      />
    </NoticeProvider>
  );
}
interface QuizDraftPayload {
  workspaceId: string;
  content: QuizContent;
}
/** What undo restores and what saving compares. */
interface QuizState {
  content: QuizContent;
  workspaceId: string;
}
const stateKey = (content: QuizContent, workspaceId: string) =>
  JSON.stringify({ content, workspaceId });
/**
 * Builds a quiz from a template. Drawn pictures are made here and uploaded to
 * the space; photos are fetched from the image bank by the Worker, three at a
 * time. A photo that cannot be fetched leaves its question without an image,
 * for the organizer to complete.
 */
async function contentFromTemplate(
  id: string,
  locale: "fr" | "en",
  workspaceId: string,
) {
  const tpl = templateById(id);
  if (tpl?.kind !== "quiz") return undefined;
  const images = new Map<
    number,
    { id: string; version: number; credit?: string }
  >();
  if (tpl.media === "images" && workspaceId) {
    const upload = createQuizAccessCommands();
    const photos: [number, { image: string; credit: string }][] = [];
    for (const [index, q] of tpl.questions.entries()) {
      if (q.photo) photos.push([index, q.photo]);
      if (!q.picture) continue;
      const file = await pictureFile(q.picture, `${tpl.id}-${index + 1}.png`);
      const image = await upload<QuizMedia>(
        "/media/import",
        await quizImagePayload(file, workspaceId),
      );
      images.set(index, { id: image.id, version: image.version });
    }
    // One command per photo: a command keeps a single pending request.
    const fetchPhoto = (image: string) =>
      createQuizAccessCommands()<QuizMedia>("/image-bank/import", {
        workspaceId,
        imageId: image,
      }).catch(() => undefined);
    const missing: typeof photos = [];
    for (let i = 0; i < photos.length; i += 3)
      await Promise.all(
        photos.slice(i, i + 3).map(async ([index, photo]) => {
          const image = await fetchPhoto(photo.image);
          if (image)
            images.set(index, {
              id: image.id,
              version: image.version,
              credit: photo.credit,
            });
          else missing.push([index, photo]);
        }),
      );
    // A refused photo is asked once more, alone, after a short pause.
    for (const [index, photo] of missing) {
      await new Promise((resolve) => setTimeout(resolve, 1500));
      const image = await fetchPhoto(photo.image);
      if (image)
        images.set(index, {
          id: image.id,
          version: image.version,
          credit: photo.credit,
        });
    }
  }
  return quizFromTemplate(tpl, locale, images);
}
export function QuizPreparation() {
  const { key } = useParams();
  return (
    <SessionPreparationRoute
      key={`prepare:${key}`}
      sessionId={key}
      renderEditor={(id) => (
        <NoticeProvider>
          <QuizForm key={`content:${id}`} sessionId={id} />
        </NoticeProvider>
      )}
    />
  );
}

/** What a readiness issue asks for; the question number is given apart. */
function issueMessage(issue: string, t: (fr: string, en: string) => string) {
  if (issue === "title") return t("Renseigner le titre.", "Add a title.");
  if (issue === "questions")
    return t("Ajouter une question.", "Add a question.");
  const [, , field, choice] = issue.split(".");
  switch (field) {
    case "incorrectChoice":
      return t(
        "Laisser au moins une réponse incorrecte décochée.",
        "Leave at least one incorrect answer unchecked.",
      );
    case "correctChoiceIds":
      return t(
        "Cocher au moins deux bonnes réponses.",
        "Select at least two correct answers.",
      );
    case "correctChoiceId":
      return t("Choisir la bonne réponse.", "Choose the correct answer.");
    case "acceptedAnswers":
      return t(
        "Écrire au moins une réponse acceptée.",
        "Write at least one accepted answer.",
      );
    case "questionType":
      return t(
        "Changer de type : le nuage de mots demande de jouer ensemble.",
        "Change the type: a word cloud needs everyone playing together.",
      );
    case "pairs":
      return `${t("Compléter la paire", "Complete pair")} ${Number(choice) + 1}.`;
    case "choices":
      return choice === undefined
        ? t("Renseigner au moins deux choix.", "Complete at least two choices.")
        : `${t("Compléter le choix", "Complete choice")} ${String.fromCharCode(65 + Number(choice))}.`;
    default:
      return t("Ajouter un texte ou une image.", "Add text or an image.");
  }
}
const issueIndex = (issue: string) =>
  issue.startsWith("questions.") ? Number(issue.split(".")[1]) : -1;

function QuizForm({
  activityId,
  sessionId,
  draftParam,
  templateParam,
  generatedParam,
}: {
  activityId?: string;
  sessionId?: string;
  draftParam?: string;
  templateParam?: string;
  generatedParam?: string;
}) {
  const { t, locale } = useLocale();
  const navigate = useNavigate();
  const route = useLocation();
  const notify = useNotice();
  const date = useDateFormat();
  // A quiz already in the organizer's lists opens on that copy at once; the
  // server's copy follows behind.
  const known = activityId ? knownQuizActivity(activityId) : undefined;
  const seed =
    known && quizIsQuiz(known.content)
      ? { ...known, content: known.content }
      : undefined;
  // The order of these first states is relied on by the editor tests.
  const [content, setContent] = useState<QuizContent>(() =>
    seed ? withConsistentMedia(seed.content) : newQuiz(),
  );
  const [spaces, setSpaces] = useState<QuizSpace[]>([]);
  const [workspaceId, setWorkspaceId] = useState(seed?.workspaceId ?? "");
  const [savedId, setSavedId] = useState(activityId);
  const [revision, setRevision] = useState<number | undefined>(seed?.revision);
  const [snapshot, setSnapshot] = useState<QuizSnapshot>();
  const [loaded, setLoaded] = useState(Boolean(seed));
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState<string>();
  const [error, setError] = useState<unknown>();
  const [dirty, setDirty] = useState(false);
  const [savedAt, setSavedAt] = useState<Date>();
  const [restorable, setRestorable] = useState<{
    draftId: string;
    payload: QuizDraftPayload;
  }>();
  const [restoredDraft, setRestoredDraft] = useState<string>();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [sheet, setSheet] = useState<"settings" | "add" | "issues">();
  const [panelRequest, setPanelRequest] = useState(0);
  const [draftAt, setDraftAt] = useState<Date>();
  const [saveFailed, setSaveFailed] = useState(false);
  const [recovered, setRecovered] = useState<{
    at: string;
    value: QuizState;
  }>();
  /** Where the organizer was going when asked to save first. */
  const [leaving, setLeaving] = useState<string>();
  // A prepared game opens as a summary; editing it is a deliberate step,
  // kept in the address so a reload or the back button returns to it.
  const [params, setParams] = useSearchParams();
  const editing = params.has("modifier");
  const setEditing = () => setParams({ modifier: "1" });
  const scope = useRef(createOperationScope());
  const send = useRef(createEditorCommands());
  /** Counts edits, so a save that finishes after a new keystroke leaves the page dirty. */
  const edits = useRef(0);
  const seeded = useRef(Boolean(seed));
  /** The content as last saved or loaded: undo back to it leaves nothing to save. */
  const baseline = useRef(
    seed ? stateKey(withConsistentMedia(seed.content), seed.workspaceId) : "",
  );
  const undoStack = useEditHistory<QuizState>();
  const draft = useDraftRecord<QuizDraftPayload>({
    kind: "quiz",
    activityId: savedId,
    initialDraftId: draftParam,
  });
  const recovery = useRecoveryCopy<QuizState>(
    "quiz:" +
      (sessionId
        ? "session:" + sessionId
        : (savedId ??
          (draft.draftId
            ? "draft:" + draft.draftId
            : generatedParam
              ? "gen:" + generatedParam
              : "new:" + (templateParam ?? "")))),
    { content, workspaceId },
    Boolean(dirty),
  );
  /** The spaces come with the server's answer; before it, no right is missing. */
  const spacesKnown = useRef(false);
  useEffect(() => {
    const current = createOperationScope();
    scope.current = current;
    setError(undefined);
    void current.run(
      async () => {
        const available = await listQuizSpaces();
        if (sessionId) {
          const preparation = await getQuizPreparation(sessionId);
          const snap = await quizGet<QuizSnapshot>(
            `/sessions/${encodeURIComponent(sessionId)}`,
          );
          return {
            available,
            content: preparation.content,
            workspaceId: preparation.workspaceId,
            revision: preparation.revision,
            snap,
          };
        }
        if (activityId) {
          const activity = await quizGet<QuizActivity>(
            `/activities/${encodeURIComponent(activityId)}`,
          );
          // A word cloud or a poll reached by a quiz address opens in its own editor.
          if (quizIsLive(activity.content)) {
            navigate(
              liveEditorUrl(liveKind(activity.content.mode), activityId),
              { replace: true },
            );
            return undefined;
          }
          return {
            available,
            content: activity.content,
            workspaceId: activity.workspaceId,
            revision: activity.revision,
          };
        }
        const defaultSpace =
          available.find((s) => s.permissions.prepare)?.id ?? "";
        if (draftParam) {
          const d = await fetchDraft<QuizDraftPayload>(draftParam);
          return {
            available,
            content: d.payload.content ?? newQuiz(),
            workspaceId: d.payload.workspaceId || defaultSpace,
            revision: undefined,
            draftId: d.id,
          };
        }
        const generated = generatedParam && takeGeneratedQuiz(generatedParam);
        if (generated)
          return {
            available,
            content: generated,
            workspaceId: defaultSpace,
            revision: undefined,
          };
        const saved = templateParam && (await activityFromSaved(templateParam));
        if (saved && saved.kind === "quiz") {
          // Its images belong to the space it was saved from.
          const own = available.some(
            (s) => s.id === saved.workspaceId && s.permissions.prepare,
          );
          return {
            available,
            content: saved.content,
            workspaceId: own ? saved.workspaceId : defaultSpace,
            revision: undefined,
          };
        }
        return {
          available,
          content:
            (templateParam &&
              (await contentFromTemplate(
                templateParam,
                locale,
                defaultSpace,
              ))) ||
            newQuiz(),
          workspaceId: defaultSpace,
          revision: undefined,
        };
      },
      {
        success: (value) => {
          if (!value) return;
          spacesKnown.current = true;
          setSpaces(value.available);
          // Edits made on the copy from the lists are kept; a newer server
          // version then surfaces as a conflict on save.
          if (seeded.current && edits.current > 0) {
            setLoaded(true);
            return;
          }
          const loadedContent = withConsistentMedia(value.content);
          setContent(loadedContent);
          setWorkspaceId(value.workspaceId);
          baseline.current = stateKey(loadedContent, value.workspaceId);
          // A copy left by a page that closed before saving is offered back.
          const copy = recovery.read();
          if (
            copy &&
            stateKey(copy.value.content, copy.value.workspaceId) !==
              baseline.current
          )
            setRecovered(copy);
          else recovery.clear();
          setRevision(value.revision);
          setSnapshot("snap" in value ? value.snap : undefined);
          if ("draftId" in value && value.draftId)
            setRestoredDraft(value.draftId);
          setLoaded(true);
          setDirty(false);
          if (activityId)
            void fetchActivityDraft<QuizDraftPayload>(activityId).then((d) => {
              if (d && current.active)
                setRestorable({ draftId: d.id, payload: d.payload });
            });
        },
        error: setError,
      },
    );
    return () => current.dispose();
    // locale and the URL parameters are fixed for this form (it is keyed on them).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activityId, sessionId, attempt]);
  useEffect(() => {
    if (restoredDraft) draft.setDraftId(restoredDraft);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [restoredDraft]);
  const canPrepare = spaces.some(
    (s) => s.id === workspaceId && s.permissions.prepare,
  );
  const canAnimate = spaces.some(
    (s) => s.id === workspaceId && s.permissions.animate,
  );
  /** Writes the quiz itself (or this game's copy) and returns its activity id. */
  const persist = async (value: QuizContent = content) => {
    const version = edits.current;
    const sent = stateKey(value, workspaceId);
    const result = await send.current(
      sessionId ? "save_session" : "save_activity",
      sessionId
        ? { sessionId, expectedRevision: revision, content: value }
        : {
            ...(savedId ? { id: savedId, expectedRevision: revision } : {}),
            workspaceId,
            content: value,
          },
    );
    if (!scope.current.active) return undefined;
    setRevision(result.revision);
    recovery.clear();
    if (!sessionId) {
      if (!result.activityId) throw new Error("service_unavailable");
      if (!savedId) {
        setSavedId(result.activityId);
        // A reload must reopen the quiz, not the draft deleted below.
        history.replaceState(
          history.state,
          "",
          `/app/quiz/edit/${result.activityId}`,
        );
        await draft.discard();
      }
      void refreshOrganizerData();
    }
    baseline.current = sent;
    if (version === edits.current) setDirty(false);
    setSavedAt(new Date());
    setDraftAt(undefined);
    setSaveFailed(false);
    return result.activityId ?? savedId;
  };
  /** Keeps a quiz that does not exist yet as a draft. */
  const keepDraft = async () => {
    const version = edits.current;
    const sent = stateKey(content, workspaceId);
    await draft.save(content.title, { workspaceId, content });
    if (!scope.current.active) return;
    recovery.clear();
    baseline.current = sent;
    if (version === edits.current) setDirty(false);
    setDraftAt(new Date());
    setSaveFailed(false);
  };
  useUnloadWarning(Boolean(dirty));
  const update = (next: QuizContent, group?: string) => {
    undoStack.record({ content, workspaceId }, group);
    edits.current += 1;
    setContent(next);
    setDirty(true);
    setSaveFailed(false);
  };
  const restore = (value: QuizState) => {
    edits.current += 1;
    setContent(value.content);
    setWorkspaceId(value.workspaceId);
    setDirty(stateKey(value.content, value.workspaceId) !== baseline.current);
  };
  const questions = content.questions;
  const selectedIndex = Math.max(
    0,
    questions.findIndex((q) => q.id === selectedId),
  );
  const selected = questions[selectedIndex] as QuizQuestion | undefined;
  const patch = (index: number, value: Partial<QuizQuestion>) =>
    update(
      {
        ...content,
        questions: questions.map((q, i) =>
          i === index ? { ...q, ...value } : q,
        ),
      },
      `question:${questions[index]?.id}:${Object.keys(value).join()}`,
    );
  const reload = () => {
    if (
      !dirty ||
      window.confirm(
        t(
          "Recharger remplacera vos saisies non enregistrées. Continuer ?",
          "Reloading replaces your unsaved edits. Continue?",
        ),
      )
    ) {
      setSheet(undefined);
      setLoaded(false);
      undoStack.clear();
      recovery.clear();
      setAttempt((a) => a + 1);
    }
  };
  const run = (label: string, operation: () => Promise<void>) =>
    scope.current.run(
      async () => {
        setBusy(label);
        setError(undefined);
        await operation();
      },
      { error: setError, settled: () => setBusy(undefined) },
    );
  /** The primary action of a quiz: save it, then create a game to prepare. */
  const prepare = () =>
    run("create", async () => {
      const id = await persist();
      if (!id || !scope.current.active) return;
      const result = await send.current("create_session", { activityId: id });
      if (!result.sessionId) throw new Error("service_unavailable");
      if (scope.current.active)
        navigate(`/app/quiz/prepare/${result.sessionId}`);
    });
  /** The primary action of a game copy: save it, then open the lobby. */
  const open = () =>
    run("open", async () => {
      if (!sessionId || !snapshot) return;
      // Rythme libre opens from the console, once its end date is chosen.
      if (quizIsSelfPaced(content.settings)) {
        if (dirty) await persist();
        if (scope.current.active) navigate(`/app/quiz/session/${sessionId}`);
        return;
      }
      if (
        !window.confirm(
          t(
            "Ouvrir le salon fige les questions, corrigés, images, ordre et règles de cette partie. Continuer ?",
            "Opening the lobby freezes this game's questions, corrections, images, order and rules. Continue?",
          ),
        )
      )
        return;
      if (dirty) await persist();
      let current = await quizGet<QuizSnapshot>(
        `/sessions/${encodeURIComponent(sessionId)}`,
      );
      if (current.session.phase !== "draft") {
        if (scope.current.active) navigate(`/app/quiz/session/${sessionId}`);
        return;
      }
      if (!current.control?.canDrive) {
        const claimed = await send.current("claim_driver", {
          sessionId,
          phaseRevision: current.session.phaseRevision,
          driverEpoch: current.session.driverEpoch,
          questionId: null,
        });
        current =
          claimed.snapshot ??
          (await quizGet<QuizSnapshot>(
            `/sessions/${encodeURIComponent(sessionId)}`,
          ));
      }
      await send.current("open", {
        sessionId,
        phaseRevision: current.session.phaseRevision,
        driverEpoch: current.session.driverEpoch,
        questionId: null,
      });
      if (scope.current.active) navigate(`/app/quiz/session/${sessionId}`);
    });
  const issues = quizReadiness(content);
  const locked = Boolean(busy) || !loaded || !canPrepare;
  const saveState: SaveState = busy
    ? { kind: "saving" }
    : dirty
      ? saveFailed
        ? { kind: "error" }
        : { kind: "dirty" }
      : draftAt
        ? { kind: "draft", at: draftAt }
        : sessionId || savedId
          ? { kind: "saved", at: savedAt }
          : draft.draftId
            ? { kind: "draft" }
            : { kind: "idle" };
  const saveWith = async (
    kind: "activity" | "draft",
    after?: () => void,
    value?: QuizContent,
  ): Promise<boolean> => {
    setBusy("save");
    setError(undefined);
    try {
      if (kind === "activity") await persist(value);
      else await keepDraft();
      if (!scope.current.active) return false;
      const notice: Parameters<typeof notify>[0] = {
        text:
          kind === "draft"
            ? t("Brouillon enregistré.", "Draft saved.")
            : sessionId
              ? t("Partie enregistrée.", "Game saved.")
              : t("Quiz enregistré.", "Quiz saved."),
        tone: "success",
      };
      // Leaving: the next page shows the notice.
      if (after) {
        announceNext(notice);
        after();
      } else notify(notice);
      return true;
    } catch (reason) {
      if (scope.current.active) {
        setError(reason);
        setSaveFailed(true);
        notify({
          text: t(
            "L’enregistrement n’a pas abouti. Votre saisie reste dans cette page.",
            "Saving failed. Your work stays on this page.",
          ),
          tone: "error",
        });
      }
      return false;
    } finally {
      if (scope.current.active) setBusy(undefined);
    }
  };
  // A launch choice changed while another save was running is saved after it,
  // with the revision that save returned.
  const [launchPending, setLaunchPending] = useState(false);
  useEffect(() => {
    if (busy || !launchPending) return;
    setLaunchPending(false);
    void saveWith("activity");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [busy, launchPending]);
  /** The save button and ⌘S: the quiz itself, complete or not, or this game's copy. */
  const save = () => {
    if (busy || !loaded || !canPrepare) return;
    if (!sessionId && !workspaceId) {
      setSheet("settings");
      notify({
        text: t(
          "Choisissez d’abord l’espace du quiz.",
          "Choose the quiz workspace first.",
        ),
        tone: "info",
      });
      return;
    }
    if (!dirty && (sessionId || savedId)) {
      notify({
        text: t("Tout est déjà enregistré.", "Everything is already saved."),
        tone: "info",
        quiet: true,
      });
      return;
    }
    void saveWith("activity");
  };
  const undo = () => {
    if (locked) return;
    const previous = undoStack.undo({ content, workspaceId });
    if (!previous) return;
    restore(previous);
    notify({
      text: t("Modification annulée.", "Change undone."),
      tone: "info",
      quiet: true,
    });
  };
  const redo = () => {
    if (locked) return;
    const next = undoStack.redo({ content, workspaceId });
    if (!next) return;
    restore(next);
    notify({
      text: t("Modification rétablie.", "Change redone."),
      tone: "info",
      quiet: true,
    });
  };
  useEditorShortcuts({ save, undo, redo });
  /** Leaving with unsaved work asks first, in a dialog that can save. */
  const guard = (to: string) => (event: { preventDefault: () => void }) => {
    if (!dirty) return;
    event.preventDefault();
    setLeaving(to);
  };
  const items: EditorItem[] = questions.map((q, i) => {
    const issue = issues.find((x) => issueIndex(x) === i);
    const multiple = q.selectionMode === "multiple";
    const images = q.mediaMode === "images" || questionHasImages(q);
    return {
      id: q.id,
      typeLabel:
        (q.questionType === "poll"
          ? t("Sondage", "Poll")
          : q.questionType === "order"
            ? t("Remise en ordre", "Put in order")
            : q.questionType === "match"
              ? t("Association de paires", "Match pairs")
              : q.questionType === "short"
                ? t("Réponse courte", "Short answer")
                : q.questionType === "wordcloud"
                  ? t("Nuage de mots", "Word cloud")
                  : q.questionType === "truefalse"
                    ? t("Vrai ou faux", "True or false")
                    : multiple
                      ? t("Choix multiples", "Multiple choice")
                      : t("Choix unique", "Single choice")) +
        (images ? t(" · images", " · images") : ""),
      text: q.text || q.internalTitle,
      issue: issue ? issueMessage(issue, t) : undefined,
    };
  });
  const addQuestion = (format: Parameters<typeof newQuestion>[0]) => {
    const q = newQuestion(format, [t("Vrai", "True"), t("Faux", "False")]);
    update({ ...content, questions: [...questions, q] });
    setSelectedId(q.id);
    setSheet(undefined);
  };
  const addQuestions = (added: QuizQuestion[]) => {
    if (!added.length || questions.length + added.length > 100) return;
    update({ ...content, questions: [...questions, ...added] });
    setSelectedId(added[0].id);
    setSheet(undefined);
  };
  // No question first: the notice offers to bring the question back.
  const removeSelected = () => {
    if (!selected) return;
    const removed = selected;
    const at = selectedIndex;
    const next = questions.filter((q) => q.id !== removed.id);
    update({ ...content, questions: next });
    setSelectedId(next[Math.min(at, next.length - 1)]?.id ?? null);
    notify({
      text: t(`Question ${at + 1} supprimée.`, `Question ${at + 1} deleted.`),
      tone: "info",
      undo: async () => {
        setContent((current) =>
          current.questions.some((q) => q.id === removed.id)
            ? current
            : {
                ...current,
                questions: [
                  ...current.questions.slice(0, at),
                  removed,
                  ...current.questions.slice(at),
                ],
              },
        );
        edits.current += 1;
        setDirty(true);
        setSelectedId(removed.id);
      },
    });
  };
  const duplicateSelected = () => {
    if (!selected || questions.length >= 100) return;
    const copy = duplicateQuestion(selected);
    update({
      ...content,
      questions: [
        ...questions.slice(0, selectedIndex + 1),
        copy,
        ...questions.slice(selectedIndex + 1),
      ],
    });
    setSelectedId(copy.id);
  };
  /** Opens the image window of the selected question. */
  const showImages = () => setPanelRequest((n) => n + 1);
  const notices = (
    <>
      {route.state?.duplicated && (
        <p className="notice" role="status">
          {t(
            "Questionnaire dupliqué. Vous modifiez une copie indépendante qui conserve les versions des images.",
            "Questionnaire duplicated. You are editing an independent copy with the same image versions.",
          )}
        </p>
      )}
      {Boolean(error) && (
        <QuizError
          error={error}
          retry={!loaded ? reload : undefined}
          readOnly={!loaded}
        />
      )}
      {loaded && recovered && (
        <div
          className="notice editor-recovery"
          role="region"
          aria-label={t("Version récupérée", "Recovered version")}
        >
          <p>
            {t(
              `La page s’est fermée le ${date(recovered.at, true)} avant que ce quiz soit enregistré. Une copie est restée sur cet appareil.`,
              `The page closed on ${date(recovered.at, true)} before this quiz was saved. A copy stayed on this device.`,
            )}
          </p>
          <Button
            onClick={() => {
              undoStack.record({ content, workspaceId });
              restore(recovered.value);
              setRecovered(undefined);
              notify({
                text: t(
                  "Copie récupérée. Enregistrez pour la garder.",
                  "Copy recovered. Save to keep it.",
                ),
                tone: "info",
              });
            }}
          >
            {t("Récupérer la copie", "Recover the copy")}
          </Button>
          <Button
            className="secondary"
            onClick={() => {
              recovery.clear();
              setRecovered(undefined);
            }}
          >
            {t("Ignorer", "Dismiss")}
          </Button>
        </div>
      )}
      {loaded && restorable && !recovered && (
        <div
          className="notice org-restore"
          role="region"
          aria-label={t("Modifications non enregistrées", "Unsaved changes")}
        >
          <p>
            {t(
              "Des modifications de ce quiz n’ont pas été enregistrées lors de votre dernière visite. Voulez-vous les reprendre ?",
              "Changes to this quiz were not saved during your last visit. Do you want to pick them up?",
            )}
          </p>
          <div className="org-page-actions">
            <Button
              onClick={() => {
                update(restorable.payload.content);
                void draft.discard(restorable.draftId);
                setRestorable(undefined);
              }}
            >
              {t("Reprendre mes modifications", "Pick up my changes")}
            </Button>
            <Button
              className="secondary"
              onClick={() => {
                void draft.discard(restorable.draftId);
                setRestorable(undefined);
              }}
            >
              {t("Garder la version enregistrée", "Keep the saved version")}
            </Button>
          </div>
        </div>
      )}
      {loaded && spacesKnown.current && !canPrepare && (
        <div className="notice" role="status">
          {t(
            "Vous avez besoin du droit de préparation dans un espace. Gérez vos espaces depuis la page Équipe quiz.",
            "You need preparation permission in a workspace. Manage your workspaces from the Quiz team page.",
          )}{" "}
          <Link to="/app/equipe">{t("Équipe quiz", "Quiz team")}</Link>
        </div>
      )}
      {loaded && canPrepare && !canAnimate && sessionId && (
        <p className="notice">
          {t(
            "L’ouverture du salon demande le droit d’animation. Vos modifications restent enregistrées.",
            "Opening the lobby requires hosting permission. Your changes are still saved.",
          )}
        </p>
      )}
    </>
  );
  const stage = !loaded ? (
    <div className="quiz-editor quiz-editor-embed quiz-editor-notices">
      {notices}
      {!error && (
        <p role="status">
          {t(
            "Chargement de la préparation et des droits…",
            "Loading preparation and permissions…",
          )}
        </p>
      )}
    </div>
  ) : (
    <div className="quiz-editor quiz-editor-embed quiz-editor-stage">
      <div className="quiz-editor-notices">{notices}</div>
      <fieldset
        className="quiz-form-lock"
        disabled={locked}
        aria-busy={Boolean(busy)}
      >
        {selected ? (
          <QuestionStage
            key={selected.id}
            question={selected}
            workspaceId={workspaceId}
            onChange={(changes) => patch(selectedIndex, changes)}
            onEditImages={showImages}
          />
        ) : (
          <div className="quiz-stage-empty">
            <h2>{t("Première question", "First question")}</h2>
            <p>
              {t(
                "Écrivez-la, reprenez des questions de vos autres quiz ou importez-les depuis un tableur.",
                "Write it, reuse questions from your other quizzes or import them from a spreadsheet.",
              )}
            </p>
            <QuestionSources
              onAdd={addQuestion}
              onAddMany={addQuestions}
              workspaceId={workspaceId}
              excludeActivityId={savedId}
              room={100 - questions.length}
            />
          </div>
        )}
      </fieldset>
    </div>
  );
  return (
    <>
      {sessionId && !editing && loaded ? (
        <GameSummary
          content={content}
          code={snapshot?.session.code}
          issues={issues.length}
          canOpen={canAnimate}
          opening={busy === "open"}
          onOpen={() => (issues.length ? setEditing() : void open())}
          onEdit={setEditing}
          onSettings={() => setSheet("settings")}
          launchBusy={busy === "save" || launchPending}
          onLaunch={
            canPrepare
              ? (settings) => {
                  // The launch choice is saved at once: the summary has no save
                  // button. A change made during a save waits for it to end.
                  const next = { ...content, settings };
                  update(next, "launch");
                  if (busy) setLaunchPending(true);
                  else void saveWith("activity", undefined, next);
                }
              : undefined
          }
        />
      ) : (
        <EditorShell
          back={{
            to: sessionId ? "/app/parties" : "/app/activites",
            label: sessionId
              ? t("Parties", "Games")
              : t("Activités", "Activities"),
            onClick: guard(sessionId ? "/app/parties" : "/app/activites"),
          }}
          title={content.title}
          titlePlaceholder={t("Quiz sans titre", "Untitled quiz")}
          onTitleChange={(title) => update({ ...content, title }, "title")}
          locked={locked}
          kindLabel={sessionId ? t("Partie", "Game") : t("Quiz", "Quiz")}
          saveState={saveState}
          save={{
            onClick: save,
            busy: busy === "save",
            disabled: !loaded || !canPrepare,
          }}
          history={{
            undo,
            redo,
            canUndo: undoStack.canUndo,
            canRedo: undoStack.canRedo,
          }}
          onSettings={() => setSheet("settings")}
          preview={<LivePreview content={content} index={selectedIndex} />}
          primary={
            sessionId
              ? {
                  label:
                    busy === "open"
                      ? t("Ouverture…", "Opening…")
                      : quizIsSelfPaced(content.settings)
                        ? t("Choisir la date de fin", "Choose the end date")
                        : t("Ouvrir le salon", "Open lobby"),
                  onClick: () =>
                    issues.length ? setSheet("issues") : void open(),
                  busy: busy === "open",
                  disabled: !loaded || !canAnimate,
                }
              : {
                  label:
                    busy === "create"
                      ? t("Préparation…", "Preparing…")
                      : t("Préparer une partie", "Prepare a game"),
                  onClick: () => void prepare(),
                  busy: busy === "create",
                  disabled: !loaded || !canPrepare || !workspaceId,
                }
          }
          help={{ article: "preparer-un-quiz" }}
          guide={{ id: "quiz-editor", active: loaded }}
          itemNoun={t("Question", "Question")}
          items={items}
          selectedId={selected?.id ?? null}
          onSelect={setSelectedId}
          onMove={(from, to) =>
            update({ ...content, questions: moveItem(questions, from, to) })
          }
          railActions={
            <Button
              disabled={locked || questions.length >= 100}
              onClick={() => setSheet("add")}
            >
              <Plus size={18} aria-hidden="true" />
              {t("Ajouter une question", "Add a question")}
            </Button>
          }
          stageHead={
            sessionId ? (
              <Link
                className="button text-button"
                to={`/app/quiz/session/${sessionId}`}
                onClick={guard(`/app/quiz/session/${sessionId}`)}
              >
                {t("Ouvrir la console d’animation", "Open hosting console")}
              </Link>
            ) : undefined
          }
          stage={stage}
          panelRequest={panelRequest}
          panelTitle={
            selected
              ? `${t("Question", "Question")} ${selectedIndex + 1}`
              : t("Question", "Question")
          }
          panel={
            selected ? (
              <fieldset
                className="quiz-editor quiz-editor-embed quiz-form-lock"
                disabled={locked}
              >
                <QuestionPanel
                  key={selected.id}
                  content={content}
                  question={selected}
                  workspaceId={workspaceId}
                  onChange={(changes) => patch(selectedIndex, changes)}
                  imageRequest={panelRequest}
                />
              </fieldset>
            ) : (
              <p className="help">
                {t(
                  "Les réglages de la question apparaîtront ici.",
                  "The question settings will appear here.",
                )}
              </p>
            )
          }
          panelFooter={
            selected ? (
              <>
                <Button
                  className="text-button danger"
                  disabled={locked}
                  onClick={removeSelected}
                >
                  <Trash2 size={16} aria-hidden="true" />
                  {t("Supprimer", "Delete")}
                </Button>
                <Button
                  className="secondary"
                  disabled={locked || questions.length >= 100}
                  onClick={duplicateSelected}
                >
                  <Copy size={16} aria-hidden="true" />
                  {t("Dupliquer", "Duplicate")}
                </Button>
              </>
            ) : undefined
          }
        />
      )}
      <EditorSheet
        open={sheet === "settings"}
        onClose={() => setSheet(undefined)}
        title={
          sessionId
            ? t("Réglages de la partie", "Game settings")
            : t("Réglages du quiz", "Quiz settings")
        }
      >
        <fieldset
          className="quiz-editor quiz-editor-embed quiz-form-lock quiz-settings"
          disabled={locked}
        >
          {/* The workspace decides who may edit, host or read the results.
              It is chosen once, before the first save, then stays. */}
          {!savedId && !sessionId && (
            <label className="field">
              <span>{t("Espace de gestion", "Workspace")}</span>
              <Select
                required
                value={workspaceId}
                onChange={(e) => {
                  undoStack.record({ content, workspaceId });
                  edits.current += 1;
                  setWorkspaceId(e.target.value);
                  setDirty(true);
                }}
              >
                <option value="">
                  {t("Choisir un espace", "Choose a workspace")}
                </option>
                {spaces
                  .filter((s) => s.permissions.prepare)
                  .map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
              </Select>
            </label>
          )}
          <label className="field">
            <span>{t("Description", "Description")}</span>
            <textarea
              maxLength={4000}
              value={content.description}
              placeholder={t(
                "Le thème et le public visé, en une ou deux phrases. Ce texte reste visible de votre équipe, pas des joueurs.",
                "The theme and audience, in one or two sentences. Your team sees this text, players do not.",
              )}
              onChange={(e) =>
                update(
                  { ...content, description: e.target.value },
                  "description",
                )
              }
            />
          </label>
          <TimingSettings
            content={content}
            onChange={(settings) => update({ ...content, settings }, "timing")}
          />
          {/* Rythme libre has no jokers: the server turns them off. */}
          {!quizIsSelfPaced(content.settings) && (
            <JokerSettings
              settings={content.settings}
              onChange={(settings) => update({ ...content, settings })}
            />
          )}
          <details className="quiz-score-rules">
            <summary>{t("Règles du classement", "Ranking rules")}</summary>
            <p className="help">
              {quizIsSelfPaced(content.settings)
                ? t(
                    "Une bonne réponse rapporte les points de sa question, 1 par défaut et jusqu’à 6. Un sondage ne rapporte rien. En choix multiple, il faut cocher toutes les bonnes réponses et uniquement celles-ci. Chaque réponse se valide une seule fois. Avec un chrono, le temps cumulé des bonnes réponses départage les égalités ; sans chrono, les participants à égalité partagent le même rang.",
                    "A correct answer earns its question’s points, 1 by default and up to 6. A poll earns nothing. For multiple answers, select all and only the correct options. Each answer is submitted once. With a clock, total time on correct answers breaks ties; without one, tied participants share a rank.",
                  )
                : t(
                    "Une bonne réponse rapporte les points de sa question, 1 par défaut et jusqu’à 6. Un sondage ne rapporte rien. En choix multiple, il faut cocher toutes les bonnes réponses et uniquement celles-ci. La dernière sélection enregistrée avant la fermeture compte. À égalité, le temps cumulé des bonnes réponses départage les participants. Une égalité complète donne le même rang.",
                    "A correct answer earns its question’s points, 1 by default and up to 6. A poll earns nothing. For multiple answers, select all and only the correct options. The last selection recorded before the question closes counts. Ties are broken by total active time on correct answers. Participants who are still tied share a rank.",
                  )}
            </p>
          </details>
        </fieldset>
      </EditorSheet>
      <LeaveDialog
        open={Boolean(leaving)}
        busy={busy === "save"}
        saveLabel={
          sessionId
            ? t("Enregistrer la partie", "Save the game")
            : workspaceId
              ? t("Enregistrer le quiz", "Save the quiz")
              : undefined
        }
        saveHint={t(
          "Choisissez l’espace du quiz dans ses réglages pour pouvoir l’enregistrer.",
          "Choose the quiz workspace in its settings to save it.",
        )}
        onSave={() => {
          const to = leaving;
          void saveWith("activity", () => to && navigate(to));
        }}
        onDraft={
          sessionId || savedId
            ? undefined
            : () => {
                const to = leaving;
                void saveWith("draft", () => to && navigate(to));
              }
        }
        onDiscard={() => {
          const to = leaving;
          recovery.clear();
          setLeaving(undefined);
          if (to) navigate(to);
        }}
        onCancel={() => setLeaving(undefined)}
      />
      <EditorSheet
        open={sheet === "add"}
        onClose={() => setSheet(undefined)}
        title={t("Nouvelle question", "New question")}
      >
        {sheet === "add" && (
          <div className="quiz-editor quiz-editor-embed">
            <QuestionSources
              onAdd={addQuestion}
              onAddMany={addQuestions}
              onCancel={() => setSheet(undefined)}
              workspaceId={workspaceId}
              excludeActivityId={savedId}
              room={100 - questions.length}
            />
          </div>
        )}
      </EditorSheet>
      <EditorSheet
        open={sheet === "issues"}
        onClose={() => setSheet(undefined)}
        title={t("À compléter avant le salon", "To complete before opening")}
      >
        <ul className="quiz-issues">
          {issues.map((issue) => {
            const index = issueIndex(issue);
            return (
              <li key={issue}>
                <Button
                  className="secondary"
                  onClick={() => {
                    if (index >= 0) setSelectedId(questions[index]?.id ?? null);
                    setSheet(undefined);
                  }}
                >
                  {index >= 0 && `${t("Question", "Question")} ${index + 1} · `}
                  {issueMessage(issue, t)}
                </Button>
              </li>
            );
          })}
        </ul>
      </EditorSheet>
    </>
  );
}
