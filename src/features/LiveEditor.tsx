import { useEffect, useId, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router";
import { useLocale } from "../lib/i18n.tsx";
import { Select } from "../ui/components.tsx";
import { quizGet } from "../lib/quiz-client.ts";
import {
  createEditorCommands,
  listQuizSpaces,
} from "../lib/quiz-editor-client.ts";
import type { QuizSpace } from "../../shared/quiz-access.ts";
import {
  QUIZ_CLOUD_WORDS_MAX,
  QUIZ_CLOUD_WORDS_MIN,
  quizIsLive,
  type QuizActivity,
  type QuizLiveContent,
  type QuizQuestion,
} from "../../shared/quiz.ts";
import {
  announceNext,
  NoticeProvider,
  useNotice,
} from "./organizer-space/Undo.tsx";
import {
  knownQuizActivity,
  liveEditorUrl,
  liveKind,
  liveMode,
  refreshOrganizerData,
  type LiveKind,
} from "./organizer-space/data.ts";
import { createOperationScope } from "./organizer-flow/operation.ts";
import { EditorShell, type SaveState } from "./editor-shell/EditorShell.tsx";
import {
  LeaveDialog,
  useEditHistory,
  useEditorShortcuts,
  useRecoveryCopy,
  useUnloadWarning,
} from "./editor-shell/saving.tsx";
import { QuestionStage } from "./quiz-editor/QuestionStage.tsx";
import { QuizError } from "./quiz-editor/Feedback.tsx";
import { Fold } from "./quiz-editor/Fold.tsx";
import { MediaField } from "./quiz-editor/Media.tsx";
import { CloudShapeField } from "./quiz-editor/CloudShape.tsx";
import { liveDurations, newLiveContent } from "./live-editor/model.ts";
import "./quiz-play/quiz-theme.css";
import "./quiz-editor/editor.css";
import "./quiz-editor/stage.css";

/**
 * Editor of a word cloud or a poll: one question on the stage the room will
 * see, its few settings beside it. Built on the quiz editor's shell and stage.
 */
export default function LiveEditor({ kind }: { kind: LiveKind }) {
  const { id } = useParams();
  return (
    <NoticeProvider>
      <LiveForm key={kind + ":" + (id ?? "new")} kind={kind} activityId={id} />
    </NoticeProvider>
  );
}

const stateKey = (content: QuizLiveContent, workspaceId: string) =>
  JSON.stringify({ content, workspaceId });
interface LiveState {
  content: QuizLiveContent;
  workspaceId: string;
}

function LiveForm({
  kind,
  activityId,
}: {
  kind: LiveKind;
  activityId?: string;
}) {
  const { t } = useLocale();
  const navigate = useNavigate();
  const notify = useNotice();
  const fieldId = useId();
  const cloud = kind === "wordcloud";
  // A copy already in the organizer's lists opens at once; the server's follows.
  const known = activityId ? knownQuizActivity(activityId) : undefined;
  const seed =
    known && quizIsLive(known.content) && liveKind(known.content.mode) === kind
      ? { ...known, content: known.content }
      : undefined;
  const [content, setContent] = useState<QuizLiveContent>(
    () => seed?.content ?? newLiveContent(liveMode(kind)),
  );
  const [workspaceId, setWorkspaceId] = useState(seed?.workspaceId ?? "");
  const [spaces, setSpaces] = useState<QuizSpace[]>([]);
  // The rights notice waits for the workspace list.
  const [spacesKnown, setSpacesKnown] = useState(false);
  const [savedId, setSavedId] = useState(activityId);
  const [revision, setRevision] = useState(seed?.revision);
  const [loaded, setLoaded] = useState(Boolean(seed));
  const [busy, setBusy] = useState<string>();
  const [error, setError] = useState<unknown>();
  const [dirty, setDirty] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const [savedAt, setSavedAt] = useState<Date>();
  const [panelRequest, setPanelRequest] = useState(0);
  const [leaving, setLeaving] = useState<string>();
  const scope = useRef(createOperationScope());
  const send = useRef(createEditorCommands());
  const edits = useRef(0);
  const baseline = useRef(seed ? stateKey(seed.content, seed.workspaceId) : "");
  const undoStack = useEditHistory<LiveState>();
  const recovery = useRecoveryCopy<LiveState>(
    kind + ":" + (savedId ?? "new"),
    { content, workspaceId },
    dirty,
  );
  const [recovered, setRecovered] = useState<LiveState>();

  useEffect(() => {
    const current = createOperationScope();
    scope.current = current;
    void current.run(
      async () => {
        const available = await listQuizSpaces();
        if (!activityId) return { available };
        const activity = await quizGet<QuizActivity>(
          `/activities/${encodeURIComponent(activityId)}`,
        );
        return { available, activity };
      },
      {
        success: ({ available, activity }) => {
          setSpaces(available);
          setSpacesKnown(true);
          if (!activity) {
            setWorkspaceId(
              (value) =>
                value ||
                (available.find((s) => s.permissions.prepare)?.id ?? ""),
            );
            setLoaded(true);
            return;
          }
          // Another format behind this address: its own editor opens.
          if (
            !quizIsLive(activity.content) ||
            liveKind(activity.content.mode) !== kind
          ) {
            navigate(
              quizIsLive(activity.content)
                ? liveEditorUrl(liveKind(activity.content.mode), activity.id)
                : `/app/quiz/edit/${activity.id}`,
              { replace: true },
            );
            return;
          }
          setRevision(activity.revision);
          setWorkspaceId(activity.workspaceId);
          // Edits made on the copy from the lists are kept.
          if (edits.current === 0) {
            setContent(activity.content);
            baseline.current = stateKey(activity.content, activity.workspaceId);
            const copy = recovery.read();
            if (
              copy &&
              stateKey(copy.value.content, copy.value.workspaceId) !==
                baseline.current
            )
              setRecovered(copy.value);
            else recovery.clear();
          }
          setLoaded(true);
        },
        error: setError,
      },
    );
    return () => current.dispose();
    // The form is keyed on its kind and id.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const prepareSpaces = spaces.filter((s) => s.permissions.prepare);
  const canPrepare = prepareSpaces.some((s) => s.id === workspaceId);
  const locked = Boolean(busy) || !loaded || (spaces.length > 0 && !canPrepare);
  const question = content.questions[0];

  const update = (next: QuizLiveContent, group?: string) => {
    undoStack.record({ content, workspaceId }, group);
    edits.current += 1;
    setContent(next);
    setDirty(true);
    setSaveFailed(false);
  };
  const restore = (value: LiveState) => {
    edits.current += 1;
    setContent(value.content);
    setWorkspaceId(value.workspaceId);
    setDirty(stateKey(value.content, value.workspaceId) !== baseline.current);
  };
  const patch = (changes: Partial<QuizQuestion>) =>
    update(
      { ...content, questions: [{ ...question, ...changes }] },
      "question:" + Object.keys(changes).join(),
    );

  /** Writes the activity and returns its id. */
  const persist = async () => {
    const version = edits.current;
    const sent = stateKey(content, workspaceId);
    const result = await send.current("save_activity", {
      ...(savedId ? { id: savedId, expectedRevision: revision } : {}),
      workspaceId,
      content,
    });
    if (!scope.current.active) return undefined;
    if (!result.activityId) throw new Error("service_unavailable");
    setRevision(result.revision);
    recovery.clear();
    if (!savedId) {
      setSavedId(result.activityId);
      // A reload must reopen the saved activity.
      history.replaceState(
        history.state,
        "",
        liveEditorUrl(kind, result.activityId),
      );
    }
    void refreshOrganizerData();
    baseline.current = sent;
    if (version === edits.current) setDirty(false);
    setSavedAt(new Date());
    setSaveFailed(false);
    return result.activityId;
  };
  const savedText = cloud
    ? t("Nuage de mots enregistré.", "Word cloud saved.")
    : t("Sondage enregistré.", "Poll saved.");
  const saveThen = async (after?: () => void) => {
    setBusy("save");
    setError(undefined);
    try {
      await persist();
      if (!scope.current.active) return;
      const notice = { text: savedText, tone: "success" as const };
      if (after) {
        announceNext(notice);
        after();
      } else notify(notice);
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
    } finally {
      if (scope.current.active) setBusy(undefined);
    }
  };
  const save = () => {
    if (locked) return;
    if (!workspaceId) {
      notify({
        text: t(
          "Choisissez d’abord l’espace de l’activité.",
          "Choose the activity workspace first.",
        ),
        tone: "info",
      });
      return;
    }
    if (!dirty && savedId) {
      notify({
        text: t("Tout est déjà enregistré.", "Everything is already saved."),
        tone: "info",
        quiet: true,
      });
      return;
    }
    void saveThen();
  };
  /** The game itself comes in a later version: the activity is saved, and the organizer told so. */
  const prepare = async () => {
    if (locked || !workspaceId) return save();
    setBusy("create");
    setError(undefined);
    try {
      if (dirty || !savedId) await persist();
      if (!scope.current.active) return;
      notify({
        text: t(
          "Le lancement d’un nuage de mots ou d’un sondage arrive dans une prochaine version. L’activité est enregistrée et vous la retrouvez dans Activités.",
          "Starting a word cloud or a poll comes in a coming version. The activity is saved, and you find it in Activities.",
        ),
        tone: "info",
      });
    } catch (reason) {
      if (scope.current.active) {
        setError(reason);
        setSaveFailed(true);
      }
    } finally {
      if (scope.current.active) setBusy(undefined);
    }
  };
  const undo = () => {
    if (locked) return;
    const previous = undoStack.undo({ content, workspaceId });
    if (previous) restore(previous);
  };
  const redo = () => {
    if (locked) return;
    const next = undoStack.redo({ content, workspaceId });
    if (next) restore(next);
  };
  useEditorShortcuts({ save, undo, redo });
  useUnloadWarning(dirty);
  const guard = (to: string) => (event: { preventDefault: () => void }) => {
    if (!dirty) return;
    event.preventDefault();
    setLeaving(to);
  };

  const saveState: SaveState = busy
    ? { kind: "saving" }
    : dirty
      ? saveFailed
        ? { kind: "error" }
        : { kind: "dirty" }
      : savedId
        ? { kind: "saved", at: savedAt }
        : { kind: "idle" };

  const notices = (
    <>
      {Boolean(error) && <QuizError error={error} readOnly={!loaded} />}
      {loaded && recovered && (
        <div
          className="notice editor-recovery"
          role="region"
          aria-label={t("Version récupérée", "Recovered version")}
        >
          <p>
            {t(
              "La page s’est fermée avant que cette activité soit enregistrée. Une copie est restée sur cet appareil.",
              "The page closed before this activity was saved. A copy stayed on this device.",
            )}
          </p>
          <button
            type="button"
            className="button"
            onClick={() => {
              undoStack.record({ content, workspaceId });
              restore(recovered);
              setRecovered(undefined);
            }}
          >
            {t("Récupérer la copie", "Recover the copy")}
          </button>
          <button
            type="button"
            className="button secondary"
            onClick={() => {
              recovery.clear();
              setRecovered(undefined);
            }}
          >
            {t("Ignorer", "Dismiss")}
          </button>
        </div>
      )}
      {loaded && spacesKnown && !canPrepare && (
        <div className="notice" role="status">
          {t(
            "Vous avez besoin du droit de préparation dans un espace. Gérez vos espaces depuis la page Équipe quiz.",
            "You need preparation permission in a workspace. Manage your workspaces from the Quiz team page.",
          )}
        </div>
      )}
    </>
  );

  const stage = (
    <div className="quiz-editor quiz-editor-embed quiz-editor-stage">
      <div className="quiz-editor-notices">{notices}</div>
      {!loaded && !error ? (
        <p role="status">{t("Chargement…", "Loading…")}</p>
      ) : (
        question && (
          <fieldset
            className="quiz-form-lock"
            disabled={locked}
            aria-busy={Boolean(busy)}
          >
            <QuestionStage
              question={question}
              workspaceId={workspaceId}
              onChange={patch}
              onEditImages={() => setPanelRequest((n) => n + 1)}
              typeHelp={
                cloud
                  ? t(
                      `Chaque participant envoie jusqu’à ${content.cloud?.wordsPerParticipant ?? 1} mots ou courtes expressions. Les mots qui reviennent grossissent sur l’écran projeté pendant la collecte.`,
                      `Each participant sends up to ${content.cloud?.wordsPerParticipant ?? 1} words or short phrases. Words that come back grow on the projected screen during the collection.`,
                    )
                  : t(
                      "Sondage : aucune bonne réponse. Chaque participant vote depuis son téléphone et peut changer d’avis tant que le sondage est ouvert.",
                      "Poll: no correct answer. Each participant votes from their phone and can change their mind while the poll is open.",
                    )
              }
            />
          </fieldset>
        )
      )}
    </div>
  );

  const workspaceField = !savedId && prepareSpaces.length > 1 && (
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
        <option value="">{t("Choisir un espace", "Choose a workspace")}</option>
        {prepareSpaces.map((s) => (
          <option key={s.id} value={s.id}>
            {s.name}
          </option>
        ))}
      </Select>
    </label>
  );
  const description = (
    <label className="field">
      <span>{t("Description", "Description")}</span>
      <textarea
        maxLength={4000}
        value={content.description}
        placeholder={t(
          "Le moment de l’atelier et le public visé. Ce texte reste visible de votre équipe, pas des participants.",
          "The moment of the workshop and the audience. Your team sees this text, participants do not.",
        )}
        onChange={(e) =>
          update({ ...content, description: e.target.value }, "description")
        }
      />
    </label>
  );
  const minutes = (seconds: number) =>
    seconds < 60
      ? t(`${seconds} secondes`, `${seconds} seconds`)
      : seconds % 60
        ? t(
            `${Math.floor(seconds / 60)} min ${seconds % 60} s`,
            `${Math.floor(seconds / 60)} min ${seconds % 60} s`,
          )
        : t(`${seconds / 60} min`, `${seconds / 60} min`);
  const cloudSettings = content.cloud;
  const pollSettings = content.poll;
  const panel = question && (
    <fieldset
      className="quiz-editor quiz-editor-embed quiz-form-lock"
      disabled={locked}
    >
      {cloud && cloudSettings ? (
        <>
          <Fold
            id="live-collect"
            title={t("Collecte", "Collection")}
            className="quiz-panel-section"
          >
            <label className="field">
              {t("Mots par participant", "Words per participant")}
              <Select
                value={String(cloudSettings.wordsPerParticipant)}
                onChange={(e) =>
                  update({
                    ...content,
                    cloud: {
                      ...cloudSettings,
                      wordsPerParticipant: Number(e.target.value),
                    },
                  })
                }
              >
                {Array.from(
                  { length: QUIZ_CLOUD_WORDS_MAX - QUIZ_CLOUD_WORDS_MIN + 1 },
                  (_, i) => i + QUIZ_CLOUD_WORDS_MIN,
                ).map((n) => (
                  <option key={n} value={n}>
                    {n === 1
                      ? t("1 mot", "1 word")
                      : t(`${n} mots`, `${n} words`)}
                  </option>
                ))}
              </Select>
            </label>
            <label className="field">
              {t("Durée de la collecte", "Collection time")}
              <Select
                value={String(cloudSettings.durationSeconds ?? "")}
                onChange={(e) =>
                  update({
                    ...content,
                    cloud: {
                      ...cloudSettings,
                      durationSeconds: e.target.value
                        ? Number(e.target.value)
                        : null,
                    },
                  })
                }
              >
                {liveDurations.map((seconds) => (
                  <option key={seconds ?? "none"} value={seconds ?? ""}>
                    {seconds === null
                      ? t("Sans limite", "No limit")
                      : minutes(seconds)}
                  </option>
                ))}
              </Select>
              <small>
                {cloudSettings.durationSeconds === null
                  ? t(
                      "Sans limite, vous clôturez la collecte depuis la console.",
                      "With no limit, you close the collection from the console.",
                    )
                  : t(
                      "La collecte se clôt seule à la fin du temps ; vous pouvez l’arrêter plus tôt depuis la console.",
                      "The collection closes by itself when time is up; you can stop it earlier from the console.",
                    )}
              </small>
            </label>
          </Fold>
          <Fold
            id="cloud-shape"
            title={t("Forme du nuage", "Cloud shape")}
            className="quiz-panel-section"
          >
            <CloudShapeField
              question={question}
              workspaceId={workspaceId}
              onChange={patch}
            />
          </Fold>
          <Fold
            id="question-image"
            title={t("Image de la question", "Question image")}
            className="quiz-panel-section"
          >
            <MediaField
              label={t("Image de la question", "Question image")}
              hideLabel
              workspaceId={workspaceId}
              value={question.media}
              onChange={(media) => patch({ media: media.slice(-1) })}
              openRequest={panelRequest}
            />
          </Fold>
        </>
      ) : (
        pollSettings && (
          <>
            <Fold
              id="live-answers"
              title={t("Réponses", "Answers")}
              className="quiz-panel-section"
            >
              <div className="quiz-format-fields">
                <fieldset>
                  <legend>{t("Chaque participant", "Each participant")}</legend>
                  <label className="checkbox">
                    <input
                      type="radio"
                      name={fieldId + "-selection"}
                      checked={question.selectionMode !== "multiple"}
                      onChange={() => patch({ selectionMode: undefined })}
                    />
                    {t("Choisit une réponse", "Picks one answer")}
                  </label>
                  <label className="checkbox">
                    <input
                      type="radio"
                      name={fieldId + "-selection"}
                      checked={question.selectionMode === "multiple"}
                      onChange={() => patch({ selectionMode: "multiple" })}
                    />
                    {t("Peut en choisir plusieurs", "May pick several")}
                  </label>
                </fieldset>
              </div>
            </Fold>
            <Fold
              id="live-votes"
              title={t("Affichage des votes", "Showing the votes")}
              className="quiz-panel-section"
            >
              <div className="quiz-format-fields">
                <fieldset>
                  <legend>
                    {t("La salle voit les votes", "The room sees the votes")}
                  </legend>
                  <label className="checkbox">
                    <input
                      type="radio"
                      name={fieldId + "-votes"}
                      checked={pollSettings.votes === "live"}
                      onChange={() =>
                        update({ ...content, poll: { votes: "live" } })
                      }
                    />
                    {t("Pendant le vote", "While voting")}
                  </label>
                  <label className="checkbox">
                    <input
                      type="radio"
                      name={fieldId + "-votes"}
                      checked={pollSettings.votes === "close"}
                      onChange={() =>
                        update({ ...content, poll: { votes: "close" } })
                      }
                    />
                    {t("À la clôture seulement", "Only once closed")}
                  </label>
                </fieldset>
              </div>
            </Fold>
          </>
        )
      )}
      <Fold
        id="live-about"
        title={t("À propos", "About")}
        className="quiz-panel-section"
      >
        {workspaceField}
        {description}
      </Fold>
    </fieldset>
  );

  return (
    <>
      <EditorShell
        single
        back={{
          to: "/app/activites",
          label: t("Activités", "Activities"),
          onClick: guard("/app/activites"),
        }}
        title={content.title}
        titlePlaceholder={
          cloud
            ? t("Nuage de mots sans titre", "Untitled word cloud")
            : t("Sondage sans titre", "Untitled poll")
        }
        onTitleChange={(title) => update({ ...content, title }, "title")}
        locked={locked}
        kindLabel={
          cloud ? t("Nuage de mots", "Word cloud") : t("Sondage", "Poll")
        }
        saveState={saveState}
        save={{
          onClick: save,
          busy: busy === "save",
          disabled: !loaded || !prepareSpaces.length,
        }}
        history={{
          undo,
          redo,
          canUndo: undoStack.canUndo,
          canRedo: undoStack.canRedo,
        }}
        primary={{
          label:
            busy === "create"
              ? t("Préparation…", "Preparing…")
              : t("Préparer une partie", "Prepare a game"),
          onClick: () => void prepare(),
          busy: busy === "create",
          disabled: !loaded || !prepareSpaces.length,
        }}
        itemNoun={t("Question", "Question")}
        items={[]}
        selectedId={question?.id ?? null}
        onSelect={() => undefined}
        onMove={() => undefined}
        railActions={null}
        stage={stage}
        panelRequest={panelRequest}
        panelTitle={
          cloud
            ? t("Réglages du nuage", "Cloud settings")
            : t("Réglages du sondage", "Poll settings")
        }
        panel={panel}
      />
      <LeaveDialog
        open={Boolean(leaving)}
        busy={busy === "save"}
        saveLabel={
          workspaceId
            ? cloud
              ? t("Enregistrer le nuage", "Save the cloud")
              : t("Enregistrer le sondage", "Save the poll")
            : undefined
        }
        saveHint={t(
          "Choisissez l’espace de l’activité dans ses réglages pour pouvoir l’enregistrer.",
          "Choose the activity workspace in its settings to save it.",
        )}
        onSave={() => {
          const to = leaving;
          void saveThen(() => to && navigate(to));
        }}
        onDiscard={() => {
          const to = leaving;
          recovery.clear();
          setLeaving(undefined);
          if (to) navigate(to);
        }}
        onCancel={() => setLeaving(undefined)}
      />
    </>
  );
}
