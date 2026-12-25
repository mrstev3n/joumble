import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router";
import { Copy, Plus, Trash2 } from "lucide-react";
import { api, command } from "../lib/client.ts";
import { useLocale } from "../lib/i18n.tsx";
import { Button, Field, ErrorNotice } from "../ui/components.tsx";
import {
  fetchActivityDraft,
  fetchDraft,
  useDraftRecord,
} from "./organizer-space/drafts.tsx";
import {
  challengeFromTemplate,
  templateById,
} from "./organizer-space/templates.ts";
import { refreshOrganizerData } from "./organizer-space/data.ts";
import {
  announceNext,
  NoticeProvider,
  useNotice,
} from "./organizer-space/Undo.tsx";
import { useDateFormat } from "./organizer-space/ui.tsx";
import type {
  ActivityConfig,
  Listing,
  Task,
  TaskProof,
} from "../../shared/contracts.ts";
import { createOperationScope } from "./organizer-flow/operation.ts";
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
import {
  activityFromSaved,
  SAVED_PREFIX,
} from "./organizer-space/saved-templates.ts";
import { ChallengeStage } from "./challenge-editor/ChallengeStage.tsx";
import { ChallengeImageField } from "./challenge-image/ChallengeImageField.tsx";
import {
  challengeIssueMessage,
  challengeIssues,
  duplicateTask,
  newTask,
  type ChallengeIssue,
} from "./challenge-editor/model.ts";
import "./challenge-editor/stage.css";

export default function ActivityEditor() {
  const { id } = useParams();
  const [search] = useSearchParams();
  const draft = search.get("brouillon") ?? undefined;
  const template = search.get("modele") ?? undefined;
  return (
    <NoticeProvider>
      <ActivityForm
        key={
          id
            ? `edit:${id}`
            : draft
              ? `draft:${draft}`
              : template
                ? `tpl:${template}`
                : "new"
        }
        id={id}
        draftParam={draft}
        templateParam={template}
      />
    </NoticeProvider>
  );
}

interface ChallengeDraft {
  description: string;
  config: ActivityConfig;
}
/** Everything the organizer edits: what undo restores and what saving compares. */
interface Snapshot {
  title: string;
  description: string;
  config: ActivityConfig;
}

function ActivityForm({
  id,
  draftParam,
  templateParam,
}: {
  id: string | undefined;
  draftParam?: string;
  templateParam?: string;
}) {
  const { t, locale } = useLocale();
  const navigate = useNavigate();
  const notify = useNotice();
  const date = useDateFormat();
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [duration, setDuration] = useState(30);
  const [capacity, setCapacity] = useState(100);
  const [bonus, setBonus] = useState(false);
  const [tasks, setTasks] = useState<Task[]>(() => [newTask()]);
  const [savedId, setSavedId] = useState(id);
  const [busy, setBusy] = useState<string>();
  const [error, setError] = useState<unknown>();
  const [loaded, setLoaded] = useState(!id && !draftParam && !templateParam);
  const [restorable, setRestorable] = useState<{
    draftId: string;
    title: string;
    payload: ChallengeDraft;
  }>();
  const [attempt, setAttempt] = useState(0);
  /** The content as last saved or loaded: the page is dirty when it differs. */
  const [baseline, setBaseline] = useState<string>();
  const [savedAt, setSavedAt] = useState<Date>();
  const [draftAt, setDraftAt] = useState<Date>();
  const [saveFailed, setSaveFailed] = useState(false);
  const [recovered, setRecovered] = useState<{ at: string; value: Snapshot }>();
  const [leaving, setLeaving] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [sheet, setSheet] = useState<"settings" | "issues">();
  const scope = useRef(createOperationScope());
  const undoStack = useEditHistory<Snapshot>();
  const draft = useDraftRecord<ChallengeDraft>({
    kind: "challenge",
    activityId: savedId,
    initialDraftId: draftParam,
  });

  const apply = (
    nextTitle: string,
    nextDescription: string,
    config: ActivityConfig,
  ) => {
    setTitle(nextTitle);
    setDescription(nextDescription);
    setDuration(config.durationMinutes);
    setCapacity(config.capacity);
    setBonus(config.speedBonus);
    setTasks(config.tasks);
  };
  useEffect(() => {
    const current = createOperationScope();
    scope.current = current;
    setError(undefined);
    if (!id && draftParam)
      void current.run(() => fetchDraft<ChallengeDraft>(draftParam), {
        success: (d) => {
          apply(d.title, d.payload.description ?? "", d.payload.config);
          setLoaded(true);
        },
        error: setError,
      });
    if (!id && !draftParam && templateParam) {
      const tpl = templateById(templateParam);
      if (tpl) {
        if (tpl.kind === "challenge") {
          const made = challengeFromTemplate(tpl, locale);
          apply(made.title, made.description, made.config);
        }
        setLoaded(true);
      } else
        void current.run(() => activityFromSaved(templateParam), {
          success: (made) => {
            if (made?.kind === "challenge")
              apply(made.title, made.description, made.config);
            setLoaded(true);
          },
          error: setError,
        });
    }
    if (id)
      void current.run(
        async () => {
          const l = await api<Listing>("/activities");
          const a = l.activities.find((a) => a.id === id && !a.archivedAt);
          if (!a) throw new Error("not_found");
          return a;
        },
        {
          success: (a) => {
            apply(a.title, a.description, a.config);
            setLoaded(true);
            void fetchActivityDraft<ChallengeDraft>(a.id).then((d) => {
              if (d && current.active)
                setRestorable({
                  draftId: d.id,
                  title: d.title,
                  payload: d.payload,
                });
            });
          },
          error: setError,
        },
      );
    return () => current.dispose();
    // apply only sets state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, attempt]);

  const config: ActivityConfig = {
    mode: "reviewed-tasks",
    version: 1,
    durationMinutes: duration,
    capacity,
    speedBonus: bonus,
    tasks,
  };
  const snapshot: Snapshot = { title, description, config };
  const serialized = JSON.stringify(snapshot);
  const dirty = loaded && baseline !== undefined && serialized !== baseline;
  const issues = challengeIssues(title, config);
  const recovery = useRecoveryCopy<Snapshot>(
    "challenge:" +
      (savedId ??
        (draft.draftId
          ? "draft:" + draft.draftId
          : "new:" + (templateParam ?? ""))),
    snapshot,
    dirty,
  );
  // Once loaded, the content is the starting point; a copy left by a page
  // that closed before saving is offered back.
  useEffect(() => {
    if (!loaded || baseline !== undefined) return;
    setBaseline(serialized);
    const copy = recovery.read();
    if (copy && JSON.stringify(copy.value) !== serialized) setRecovered(copy);
    else recovery.clear();
    // Runs once per load; recovery reads the key of this render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded, baseline]);

  const restore = (value: Snapshot) =>
    apply(value.title, value.description, value.config);
  /** Every change goes through here, so undo can bring the page back. */
  const edit =
    <T,>(set: (value: T) => void, group?: string) =>
    (value: T) => {
      undoStack.record(snapshot, group);
      setSaveFailed(false);
      set(value);
    };
  const changeTitle = edit(setTitle, "title");
  const changeDescription = edit(setDescription, "description");
  const changeDuration = edit(setDuration, "duration");
  const changeCapacity = edit(setCapacity, "capacity");
  const changeBonus = edit(setBonus);
  const changeTasks = edit(setTasks);
  const patchTask = (taskId: string, changes: Partial<Task>) =>
    edit(
      setTasks,
      `task:${taskId}:${Object.keys(changes).join()}`,
    )(
      tasks.map((task) =>
        task.id === taskId ? { ...task, ...changes } : task,
      ),
    );
  const undo = () => {
    if (busy || !loaded) return;
    const previous = undoStack.undo(snapshot);
    if (!previous) return;
    restore(previous);
    notify({
      text: t("Modification annulée.", "Change undone."),
      tone: "info",
      quiet: true,
    });
  };
  const redo = () => {
    if (busy || !loaded) return;
    const next = undoStack.redo(snapshot);
    if (!next) return;
    restore(next);
    notify({
      text: t("Modification rétablie.", "Change redone."),
      tone: "info",
      quiet: true,
    });
  };

  const remaining =
    issues.length === 1
      ? t("1 élément à compléter", "1 item to complete")
      : t(
          `${issues.length} éléments à compléter`,
          `${issues.length} items to complete`,
        );

  /** Writes the activity and returns its id. */
  const persist = async () => {
    const sent = serialized;
    const result = await command("save_activity", {
      ...(savedId ? { id: savedId } : {}),
      title,
      description,
      config,
    });
    if (!scope.current.active) return undefined;
    const activityId = result.activityId ?? savedId;
    if (!activityId) throw new Error("service_unavailable");
    recovery.clear();
    if (!savedId) {
      setSavedId(activityId);
      // A reload must reopen the activity, not the draft deleted below.
      history.replaceState(history.state, "", `/app/edit/${activityId}`);
    }
    await draft.discard();
    void refreshOrganizerData();
    setBaseline(sent);
    setSavedAt(new Date());
    setDraftAt(undefined);
    setSaveFailed(false);
    return activityId;
  };
  /** Keeps the work as a draft: a new activity for later, or changes not ready yet. */
  const keepDraft = async () => {
    const sent = serialized;
    await draft.save(title, { description, config });
    if (!scope.current.active) return;
    recovery.clear();
    setBaseline(sent);
    setDraftAt(new Date());
    setSaveFailed(false);
  };
  const run = async (
    kind: "activity" | "draft",
    after?: () => void,
  ): Promise<boolean> => {
    setBusy("save");
    setError(undefined);
    try {
      if (kind === "activity") await persist();
      else await keepDraft();
      if (!scope.current.active) return false;
      const notice: Parameters<typeof notify>[0] =
        kind === "activity"
          ? {
              text: t("Activité enregistrée.", "Activity saved."),
              tone: "success",
            }
          : {
              text: issues.length
                ? t(
                    `Brouillon enregistré. Encore ${remaining} avant d’enregistrer l’activité.`,
                    `Draft saved. ${remaining} left before saving the activity.`,
                  )
                : t("Brouillon enregistré.", "Draft saved."),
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
          text:
            kind === "activity"
              ? t(
                  "L’activité n’a pas pu être enregistrée. Votre saisie reste dans cette page.",
                  "The activity could not be saved. Your work stays on this page.",
                )
              : t(
                  "Le brouillon n’a pas pu être enregistré. Votre saisie reste dans cette page.",
                  "The draft could not be saved. Your work stays on this page.",
                ),
          tone: "error",
        });
      }
      return false;
    } finally {
      if (scope.current.active) setBusy(undefined);
    }
  };
  /** The save button and ⌘S: the activity once complete, a draft until then. */
  const save = () => {
    if (busy || !loaded) return;
    if (!dirty && (savedId || draft.draftId)) {
      notify({
        text: t("Tout est déjà enregistré.", "Everything is already saved."),
        tone: "info",
        quiet: true,
      });
      return;
    }
    void run(issues.length ? "draft" : "activity");
  };
  useEditorShortcuts({ save, undo, redo });
  useUnloadWarning(dirty);
  const leave = () => navigate("/app/activites");
  const guard = (event: { preventDefault: () => void }) => {
    if (!dirty) return;
    event.preventDefault();
    setLeaving(true);
  };

  /** The primary action: save, then create a game and open its control room. */
  const prepare = () => {
    if (issues.length) {
      setSheet("issues");
      return;
    }
    void scope.current.run(
      async () => {
        setBusy("create");
        setError(undefined);
        const activityId = dirty || !savedId ? await persist() : savedId;
        if (!activityId || !scope.current.active) return undefined;
        return command("create_session", { activityId });
      },
      {
        success: (s) => {
          if (!s) return;
          void refreshOrganizerData();
          navigate("/app/session/" + s.sessionId);
        },
        error: setError,
        settled: () => setBusy(undefined),
      },
    );
  };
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
      setBaseline(undefined);
      undoStack.clear();
      recovery.clear();
      setAttempt((a) => a + 1);
    }
  };

  const selectedIndex = Math.max(
    0,
    tasks.findIndex((task) => task.id === selectedId),
  );
  const selected = tasks[selectedIndex] as Task | undefined;
  const locked = Boolean(busy) || !loaded;
  const total = tasks.reduce((sum, task) => sum + (task.points || 0), 0);
  const saveState: SaveState = busy
    ? { kind: "saving" }
    : dirty
      ? saveFailed
        ? { kind: "error" }
        : { kind: "dirty" }
      : draftAt
        ? { kind: "draft", at: draftAt }
        : savedId
          ? { kind: "saved", at: savedAt }
          : draft.draftId
            ? { kind: "draft" }
            : { kind: "idle" };
  const items: EditorItem[] = tasks.map((task, i) => {
    const issue = issues.find((x) => x.index === i);
    return {
      id: task.id,
      typeLabel: t(
        `Défi · ${task.points || 0} points`,
        `Challenge · ${task.points || 0} points`,
      ),
      text: task.title,
      issue: issue ? challengeIssueMessage(issue, t) : undefined,
    };
  });
  const addTask = () => {
    if (tasks.length >= 100) return;
    const task = newTask();
    changeTasks([
      ...tasks.slice(0, selectedIndex + 1),
      task,
      ...tasks.slice(selectedIndex + 1),
    ]);
    setSelectedId(task.id);
  };
  // No question first: the notice offers to bring the challenge back.
  const removeSelected = () => {
    if (!selected || tasks.length <= 1) return;
    const removed = selected;
    const at = selectedIndex;
    const next = tasks.filter((task) => task.id !== removed.id);
    changeTasks(next);
    setSelectedId(next[Math.min(at, next.length - 1)]?.id ?? null);
    notify({
      text: t(`Défi ${at + 1} supprimé.`, `Challenge ${at + 1} deleted.`),
      tone: "info",
      undo: async () => {
        setTasks((current) =>
          current.some((task) => task.id === removed.id)
            ? current
            : [...current.slice(0, at), removed, ...current.slice(at)],
        );
        setSelectedId(removed.id);
      },
    });
  };
  const duplicateSelected = () => {
    if (!selected || tasks.length >= 100) return;
    const copy = duplicateTask(selected);
    changeTasks([
      ...tasks.slice(0, selectedIndex + 1),
      copy,
      ...tasks.slice(selectedIndex + 1),
    ]);
    setSelectedId(copy.id);
  };
  const goTo = (issue: ChallengeIssue) => {
    if (issue.index >= 0) {
      setSelectedId(tasks[issue.index]?.id ?? null);
      setSheet(undefined);
    } else setSheet(issue.index === -2 ? "settings" : undefined);
  };

  const notices = (
    <>
      {Boolean(error) &&
        (!loaded && error instanceof Error && error.message === "not_found" ? (
          <div className="notice error" role="alert">
            <p>
              {t(
                "Impossible de charger cette activité. Elle est peut-être archivée ou inaccessible. Réessayez ou revenez à vos activités.",
                "Unable to load this activity. It may be archived or unavailable. Try again or return to your activities.",
              )}
            </p>
            <Button
              className="secondary"
              onClick={() => setAttempt((value) => value + 1)}
            >
              {t("Réessayer", "Try again")}
            </Button>
          </div>
        ) : (
          <ErrorNotice
            error={error}
            retry={!loaded ? () => setAttempt((value) => value + 1) : undefined}
          />
        ))}
      {loaded && recovered && (
        <div
          className="notice editor-recovery"
          role="region"
          aria-label={t("Version récupérée", "Recovered version")}
        >
          <p>
            {t(
              `La page s’est fermée le ${date(recovered.at, true)} avant que ces défis soient enregistrés. Une copie est restée sur cet appareil.`,
              `The page closed on ${date(recovered.at, true)} before these challenges were saved. A copy stayed on this device.`,
            )}
          </p>
          <Button
            onClick={() => {
              undoStack.record(snapshot);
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
          aria-label={t("Brouillon de modifications", "Draft of changes")}
        >
          <p>
            {t(
              "Des modifications de cette activité sont gardées en brouillon. Voulez-vous les reprendre ?",
              "Changes to this activity are kept as a draft. Do you want to pick them up?",
            )}
          </p>
          <div className="org-page-actions">
            <Button
              onClick={() => {
                const d = restorable;
                undoStack.record(snapshot);
                apply(
                  d.title || title,
                  d.payload.description ?? "",
                  d.payload.config,
                );
                draft.setDraftId(d.draftId);
                setRestorable(undefined);
              }}
            >
              {t("Reprendre le brouillon", "Pick up the draft")}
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
    </>
  );
  const stage = (
    <div className="challenge-editor-stage">
      <div className="challenge-notices">{notices}</div>
      {!loaded ? (
        !error && (
          <p className="challenge-stage-status" role="status">
            {t("Chargement de l’activité…", "Loading activity…")}
          </p>
        )
      ) : (
        <fieldset
          className="challenge-lock"
          disabled={locked}
          aria-busy={Boolean(busy)}
        >
          <ChallengeStage
            activityTitle={title}
            durationMinutes={duration}
            tasks={tasks}
            selectedId={selected?.id ?? null}
            onSelect={setSelectedId}
            onChange={patchTask}
          />
        </fieldset>
      )}
    </div>
  );

  return (
    <>
      <EditorShell
        back={{
          to: "/app/activites",
          label: t("Activités", "Activities"),
          onClick: guard,
        }}
        title={title}
        titlePlaceholder={t("Défis sans titre", "Untitled challenges")}
        onTitleChange={changeTitle}
        locked={locked}
        kindLabel={t("Défis", "Challenges")}
        saveState={saveState}
        save={{ onClick: save, busy: busy === "save", disabled: !loaded }}
        history={{
          undo,
          redo,
          canUndo: undoStack.canUndo,
          canRedo: undoStack.canRedo,
        }}
        onSettings={() => setSheet("settings")}
        primary={{
          label:
            busy === "create"
              ? t("Préparation…", "Preparing…")
              : t("Préparer une partie", "Prepare a game"),
          onClick: prepare,
          busy: busy === "create",
          disabled: !loaded,
        }}
        help={{ article: "preparer-des-defis" }}
        guide={{ id: "challenge-editor", active: loaded }}
        itemNoun={t("Défi", "Challenge")}
        items={loaded ? items : []}
        selectedId={loaded ? (selected?.id ?? null) : null}
        onSelect={setSelectedId}
        onMove={(from, to) => changeTasks(moveItem(tasks, from, to))}
        railActions={
          <Button disabled={locked || tasks.length >= 100} onClick={addTask}>
            <Plus size={18} aria-hidden="true" />
            {t("Ajouter un défi", "Add a challenge")}
          </Button>
        }
        stageHead={
          loaded ? (
            <span>
              {t(
                `Tel que le participant le verra · ${total} points hors bonus`,
                `As the participant will see it · ${total} points before bonus`,
              )}
            </span>
          ) : undefined
        }
        stage={stage}
        panelTitle={
          selected && loaded
            ? `${t("Défi", "Challenge")} ${selectedIndex + 1}`
            : t("Défi", "Challenge")
        }
        panel={
          selected && loaded ? (
            <fieldset className="challenge-settings" disabled={locked}>
              <section className="challenge-panel-section">
                <h3>{t("Points", "Points")}</h3>
                <Field
                  label={t("Points maximum", "Maximum points")}
                  type="number"
                  min={1}
                  max={10000}
                  step={1}
                  required
                  value={selected.points || ""}
                  hint={t(
                    "Vous attribuez tout ou partie de ces points en validant l’envoi.",
                    "You award all or part of these points when you review the submission.",
                  )}
                  onChange={(e) =>
                    patchTask(selected.id, { points: Number(e.target.value) })
                  }
                />
              </section>
              <section className="challenge-panel-section">
                <h3>{t("Image", "Image")}</h3>
                <ChallengeImageField
                  image={selected.image}
                  disabled={locked}
                  onChange={(image) => patchTask(selected.id, { image })}
                />
              </section>
              <fieldset className="challenge-panel-section challenge-proof">
                <legend>{t("Preuve demandée", "Proof required")}</legend>
                {(
                  [
                    [
                      "onsite",
                      t("Sur place", "On site"),
                      t(
                        "Le participant appuie sur « C’est fait », puis vous vérifiez sur place.",
                        "The participant taps “Done”, then you check on site.",
                      ),
                    ],
                    [
                      "photo",
                      t("Une photo", "A photo"),
                      t(
                        "Le participant prend ou choisit une photo, que vous voyez en validant.",
                        "The participant takes or picks a photo, which you see when reviewing.",
                      ),
                    ],
                    [
                      "text",
                      t("Un texte", "A text"),
                      t(
                        "Le participant écrit sa réponse, 1 000 caractères au plus.",
                        "The participant writes an answer, 1,000 characters at most.",
                      ),
                    ],
                  ] as [TaskProof, string, string][]
                ).map(([value, label, help]) => (
                  <label className="checkbox" key={value}>
                    <input
                      type="radio"
                      name={"proof-" + selected.id}
                      checked={(selected.proof ?? "onsite") === value}
                      onChange={() =>
                        patchTask(selected.id, {
                          proof: value === "onsite" ? undefined : value,
                        })
                      }
                    />
                    <span>
                      {label}
                      <small>{help}</small>
                    </span>
                  </label>
                ))}
                {selected.proof && selected.proof !== "onsite" && (
                  <p className="help">
                    {t(
                      "Les photos et textes envoyés sont effacés 30 jours après la partie.",
                      "Photos and texts sent are erased 30 days after the game.",
                    )}
                  </p>
                )}
              </fieldset>
            </fieldset>
          ) : (
            <p className="help">
              {t(
                "Les réglages du défi apparaîtront ici.",
                "The challenge settings will appear here.",
              )}
            </p>
          )
        }
        panelFooter={
          selected && loaded ? (
            <>
              <Button
                className="text-button danger"
                disabled={locked || tasks.length <= 1}
                onClick={removeSelected}
              >
                <Trash2 size={16} aria-hidden="true" />
                {t("Supprimer", "Delete")}
              </Button>
              <Button
                className="secondary"
                disabled={locked || tasks.length >= 100}
                onClick={duplicateSelected}
              >
                <Copy size={16} aria-hidden="true" />
                {t("Dupliquer", "Duplicate")}
              </Button>
            </>
          ) : undefined
        }
      />
      <EditorSheet
        open={sheet === "settings"}
        onClose={() => setSheet(undefined)}
        title={t("Réglages de l’activité", "Activity settings")}
      >
        <fieldset className="challenge-settings" disabled={locked}>
          <label className="field">
            <span>{t("Description", "Description")}</span>
            <textarea
              maxLength={2000}
              value={description}
              onChange={(e) => changeDescription(e.target.value)}
              placeholder={t(
                "En deux phrases : le but de la partie et ce que les équipes vont produire. Ce texte apparaît sur l’écran d’accueil des participants.",
                "In two sentences: the goal of the game and what teams will produce. This text appears on the participants’ welcome screen.",
              )}
            />
          </label>
          <div className="form-grid">
            <Field
              label={t("Durée en minutes", "Duration in minutes")}
              type="number"
              min={1}
              max={1440}
              step={1}
              required
              value={duration || ""}
              onChange={(e) => changeDuration(Number(e.target.value))}
            />
            <Field
              label={t("Nombre de places", "Participant limit")}
              type="number"
              min={1}
              max={100}
              step={1}
              required
              value={capacity || ""}
              onChange={(e) => changeCapacity(Number(e.target.value))}
            />
          </div>
          <div className="challenge-panel-section">
            <label className="checkbox">
              <input
                type="checkbox"
                checked={bonus}
                onChange={(e) => changeBonus(e.target.checked)}
              />
              <span>
                {t("Activer le bonus de rapidité", "Enable the speed bonus")}
              </span>
            </label>
            <p className="help">
              {t(
                "+3, +2 et +1 aux trois premières soumissions ensuite validées à tous les points.",
                "+3, +2 and +1 for the earliest submissions later awarded full points.",
              )}
            </p>
          </div>
          <p className="help">
            {t(
              "Les parties déjà créées conservent leur propre copie des règles.",
              "Existing games keep their own copy of the rules.",
            )}
          </p>
        </fieldset>
        {savedId && (
          <Button
            className="secondary"
            disabled={Boolean(busy)}
            onClick={reload}
          >
            {t("Recharger la version enregistrée", "Reload saved version")}
          </Button>
        )}
      </EditorSheet>
      <LeaveDialog
        open={leaving}
        busy={busy === "save"}
        saveLabel={
          issues.length
            ? undefined
            : t("Enregistrer l’activité", "Save the activity")
        }
        saveHint={
          issues.length
            ? t(
                `L’activité ne peut pas encore être enregistrée, il reste ${remaining}. Gardez-la en brouillon pour la reprendre plus tard.`,
                `The activity cannot be saved yet, ${remaining} left. Keep it as a draft to pick it up later.`,
              )
            : undefined
        }
        onSave={() => void run("activity", leave)}
        onDraft={() => void run("draft", leave)}
        onDiscard={() => {
          recovery.clear();
          setLeaving(false);
          leave();
        }}
        onCancel={() => setLeaving(false)}
      />
      <EditorSheet
        open={sheet === "issues"}
        onClose={() => setSheet(undefined)}
        title={t("À compléter avant la partie", "To complete before the game")}
      >
        <ul className="challenge-issues">
          {issues.map((issue) => (
            <li key={`${issue.index}:${issue.code}`}>
              <Button className="secondary" onClick={() => goTo(issue)}>
                {issue.index >= 0 &&
                  `${t("Défi", "Challenge")} ${issue.index + 1} · `}
                {challengeIssueMessage(issue, t)}
              </Button>
            </li>
          ))}
        </ul>
      </EditorSheet>
    </>
  );
}
