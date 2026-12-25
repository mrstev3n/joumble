import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type ReactNode,
} from "react";
import { Link } from "react-router";
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  PanelRight,
  Redo2,
  Save,
  Settings2,
  Undo2,
  X,
} from "lucide-react";
import { useLocale } from "../../lib/i18n.tsx";
import { useFoldSound } from "../../lib/sound.ts";
import { Button } from "../../ui/components.tsx";
import { HelpLink, type HelpTarget } from "../help/HelpLink.tsx";
import { Guide } from "../help/Guide.tsx";
import type { GuideId } from "../help/guides.ts";
import {
  listKeyAction,
  previewKeyAction,
  readColumns,
  readWidths,
  writeWidths,
  clampWidth,
  defaultWidths,
  widthLimits,
  type ColumnWidths,
  saveStateLabel,
  writeColumns,
  type Columns,
  type SaveState,
} from "./model.ts";
import { modKey } from "./saving.tsx";
import "./editor-shell.css";

export type { SaveState } from "./model.ts";

/** One question or one challenge, as its thumbnail in the list shows it. */
export interface EditorItem {
  id: string;
  /** Written type, e.g. "Choix unique" or "Défi · 10 points". */
  typeLabel: string;
  /** Start of the text; an empty item says so itself. */
  text: string;
  /** What is missing before the game can open, written out. */
  issue?: string;
  /** Small drawing of the item, such as the answer key. Decorative. */
  sketch?: ReactNode;
}

export interface EditorShellProps {
  back: {
    to: string;
    label: string;
    /** Lets the editor ask before leaving; preventDefault keeps the page. */
    onClick?: (event: { preventDefault: () => void }) => void;
  };
  title: string;
  titlePlaceholder: string;
  onTitleChange: (value: string) => void;
  /** While a save or a launch is running, or without the right to prepare. */
  locked?: boolean;
  /** "Quiz" or "Défis". */
  kindLabel: string;
  saveState: SaveState;
  /** The save button, also reached with ⌘S or Ctrl+S. */
  save: {
    onClick: () => void;
    busy?: boolean;
    disabled?: boolean;
  };
  /** Undo and redo of the changes made since the page opened. */
  history: {
    undo: () => void;
    redo: () => void;
    canUndo: boolean;
    canRedo: boolean;
  };
  /** Opens the activity settings; without it, the button is not shown. */
  onSettings?: () => void;
  /**
   * An activity of one question: no item list and no preview, the stage and
   * its settings only.
   */
  single?: boolean;
  /**
   * The selected item as it will be played, shown by the preview. Without it,
   * the preview shows the stage itself, without the side columns.
   */
  preview?: ReactNode;
  primary: {
    label: string;
    onClick: () => void;
    busy?: boolean;
    disabled?: boolean;
  };
  /** "Question" or "Défi": names each thumbnail for screen readers. */
  itemNoun: string;
  items: EditorItem[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onMove: (from: number, to: number) => void;
  /** Add, bank, import: under the list, or in the bottom bar on a small screen. */
  railActions: ReactNode;
  stageHead?: ReactNode;
  stage: ReactNode;
  /** Raised by the stage (for instance "add an image"): opens the settings column. */
  panelRequest?: number;
  panelTitle: string;
  panel: ReactNode;
  panelFooter?: ReactNode;
  /** Article explaining this editor, opened in the help panel. */
  help?: HelpTarget;
  /** First-use guide shown once the editor has loaded. */
  guide?: { id: GuideId; active: boolean };
}

const compactQuery = "(max-width: 999px)";
function useCompact() {
  return useSyncExternalStore(
    (listener) => {
      const media = window.matchMedia(compactQuery);
      media.addEventListener("change", listener);
      return () => media.removeEventListener("change", listener);
    },
    () => window.matchMedia(compactQuery).matches,
    () => false,
  );
}

/**
 * Full-page editor: top bar, item list on the left, the item as the room will
 * see it in the middle, its settings on the right. Shared by both game modes;
 * a mode supplies the content, never another layout.
 */
export function EditorShell(props: EditorShellProps) {
  const { t, locale } = useLocale();
  const compact = useCompact();
  const [columns, setColumns] = useState<Columns>(() =>
    readColumns(typeof localStorage === "undefined" ? undefined : localStorage),
  );
  const [widths, setWidths] = useState<ColumnWidths>(() =>
    readWidths(typeof localStorage === "undefined" ? undefined : localStorage),
  );
  const resize = (side: keyof ColumnWidths, value: number) =>
    setWidths((current) => {
      const next = { ...current, [side]: clampWidth(side, value) };
      writeWidths(localStorage, next);
      return next;
    });
  const [sheet, setSheet] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const update = (next: Columns) => {
    setColumns(next);
    writeColumns(localStorage, next);
  };
  const lastRequest = useRef(props.panelRequest);
  useEffect(() => {
    if (props.panelRequest === lastRequest.current) return;
    lastRequest.current = props.panelRequest;
    if (compact) setSheet(true);
    else if (!columns.panel) update({ ...columns, panel: true });
    // update writes the latest columns of this render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.panelRequest, compact]);
  const selectedIndex = props.items.findIndex(
    (item) => item.id === props.selectedId,
  );
  const step = (by: number) => {
    const item = props.items[selectedIndex + by];
    if (item) props.onSelect(item.id);
  };
  useEffect(() => {
    if (!previewing) return;
    const key = (event: KeyboardEvent) => {
      const action = previewKeyAction({
        key: event.key,
        altKey: event.altKey,
        ctrlKey: event.ctrlKey,
        metaKey: event.metaKey,
        target: event.target as HTMLElement | null,
      });
      // An open dialog keeps Escape for itself.
      if (!action || document.querySelector("dialog[open]")) return;
      event.preventDefault();
      if (action === "exit") setPreviewing(false);
      else step(action === "next" ? 1 : -1);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  const position =
    selectedIndex >= 0
      ? t(
          `${props.itemNoun} ${selectedIndex + 1} sur ${props.items.length}`,
          `${props.itemNoun} ${selectedIndex + 1} of ${props.items.length}`,
        )
      : "";
  const railOpen = !compact && !previewing && columns.rail;
  const panelOpen = !compact && !previewing && columns.panel;
  return (
    <div
      className="editor-shell"
      data-compact={compact || undefined}
      style={
        {
          "--editor-rail": `${widths.rail}px`,
          "--editor-panel": `${widths.panel}px`,
        } as CSSProperties
      }
    >
      <header className="editor-bar">
        <Link
          className="button text-button editor-back"
          to={props.back.to}
          onClick={props.back.onClick}
        >
          <ArrowLeft size={18} aria-hidden="true" />
          <span className="editor-back-label">{props.back.label}</span>
        </Link>
        <div className="editor-title">
          <input
            className="editor-title-input"
            value={props.title}
            placeholder={props.titlePlaceholder}
            disabled={props.locked}
            maxLength={200}
            aria-label={t("Titre de l’activité", "Activity title")}
            onChange={(event) => props.onTitleChange(event.target.value)}
          />
          <span className="editor-kind">{props.kindLabel}</span>
        </div>
        <p
          className="editor-save"
          data-state={props.saveState.kind}
          role="status"
        >
          <span className="editor-save-dot" aria-hidden="true" />
          {saveStateLabel(props.saveState, locale)}
        </p>
        <div className="editor-bar-actions">
          <div
            className="editor-history"
            role="group"
            aria-label={t("Historique des modifications", "Edit history")}
          >
            <Button
              className="text-button icon-button"
              aria-label={t("Annuler", "Undo")}
              title={t("Annuler", "Undo") + ` (${modKey()}Z)`}
              disabled={props.locked || !props.history.canUndo}
              onClick={props.history.undo}
            >
              <Undo2 size={18} aria-hidden="true" />
            </Button>
            <Button
              className="text-button icon-button"
              aria-label={t("Rétablir", "Redo")}
              title={t("Rétablir", "Redo") + ` (⇧${modKey()}Z)`}
              disabled={props.locked || !props.history.canRedo}
              onClick={props.history.redo}
            >
              <Redo2 size={18} aria-hidden="true" />
            </Button>
          </div>
          <Button
            className="secondary"
            title={t("Enregistrer", "Save") + ` (${modKey()}S)`}
            onClick={props.save.onClick}
            disabled={props.save.disabled || props.save.busy}
            aria-busy={props.save.busy || undefined}
          >
            <Save size={18} aria-hidden="true" />
            <span className="editor-label">{t("Enregistrer", "Save")}</span>
          </Button>
          {props.help && !compact && (
            <HelpLink
              {...props.help}
              label={t("préparer cette activité", "preparing this activity")}
            />
          )}
          {props.onSettings && (
            <Button
              className="secondary"
              data-guide="editor-settings"
              title={t("Réglages", "Settings")}
              onClick={props.onSettings}
            >
              <Settings2 size={18} aria-hidden="true" />
              <span className="editor-label">{t("Réglages", "Settings")}</span>
            </Button>
          )}
          {!props.single && (
            <Button
              className="secondary"
              aria-pressed={previewing}
              title={
                previewing
                  ? t("Revenir à l’édition (Échap)", "Back to editing (Esc)")
                  : t(
                      "Voir les questions comme en jeu, avec les flèches du clavier",
                      "See the questions as played, with the arrow keys",
                    )
              }
              onClick={() => setPreviewing((value) => !value)}
            >
              {previewing ? (
                <EyeOff size={18} aria-hidden="true" />
              ) : (
                <Eye size={18} aria-hidden="true" />
              )}
              <span className="editor-label">
                {previewing
                  ? t("Quitter l’aperçu", "Leave preview")
                  : t("Aperçu", "Preview")}
              </span>
            </Button>
          )}
          <Button
            className="editor-primary"
            data-guide="editor-primary"
            onClick={props.primary.onClick}
            disabled={props.primary.disabled || props.primary.busy}
            aria-busy={props.primary.busy || undefined}
          >
            {props.primary.label}
          </Button>
        </div>
      </header>

      <div
        className="editor-body"
        data-preview={previewing || undefined}
        data-single={props.single || undefined}
        data-rail={
          props.single
            ? undefined
            : railOpen
              ? "open"
              : compact || previewing
                ? "none"
                : "folded"
        }
        data-panel={
          panelOpen ? "open" : compact || previewing ? "none" : "folded"
        }
      >
        {previewing || props.single ? null : compact ? (
          <ItemStrip {...props} />
        ) : (
          <aside
            className="editor-rail"
            data-guide="editor-list"
            aria-label={t("Liste", "List")}
          >
            {railOpen ? (
              <>
                <ItemList {...props} />
                <div className="editor-rail-actions">{props.railActions}</div>
                <ColumnResizer
                  side="rail"
                  width={widths.rail}
                  label={t("Largeur de la liste", "List width")}
                  onResize={(value) => resize("rail", value)}
                />
              </>
            ) : (
              <ItemStrip
                {...props}
                vertical
                onOpen={() => update({ ...columns, rail: true })}
              />
            )}
          </aside>
        )}

        <main
          className="editor-stage"
          data-guide="editor-stage"
          aria-label={position || undefined}
        >
          {previewing ? (
            <div className="editor-preview-head">
              <Button
                className="secondary icon-button"
                aria-label={t("Précédente", "Previous")}
                disabled={selectedIndex <= 0}
                onClick={() => step(-1)}
              >
                <ChevronLeft size={18} aria-hidden="true" />
              </Button>
              <ItemStrip {...props} />
              <Button
                className="secondary icon-button"
                aria-label={t("Suivante", "Next")}
                disabled={selectedIndex >= props.items.length - 1}
                onClick={() => step(1)}
              >
                <ChevronRight size={18} aria-hidden="true" />
              </Button>
            </div>
          ) : (
            (props.stageHead ||
              (position && !props.single) ||
              (compact && props.help)) && (
              <div className="editor-stage-head">
                <span>{props.single ? null : position}</span>
                {props.stageHead}
                {compact && props.help && (
                  <HelpLink
                    {...props.help}
                    label={t(
                      "préparer cette activité",
                      "preparing this activity",
                    )}
                  >
                    {t("Aide", "Help")}
                  </HelpLink>
                )}
              </div>
            )
          )}
          <div className="editor-stage-body">
            {/* On a small screen the guide joins the page flow: the bottom bar stays free. */}
            {compact && !previewing && props.guide && (
              <Guide
                id={props.guide.id}
                active={props.guide.active}
                placement="inline"
              />
            )}
            {previewing ? (props.preview ?? props.stage) : props.stage}
          </div>
        </main>

        {!compact && !previewing && (
          <aside
            className="editor-panel"
            data-guide="editor-panel"
            aria-label={props.panelTitle}
          >
            {panelOpen ? (
              <>
                <div className="editor-panel-head">
                  <h2>{props.panelTitle}</h2>
                  <Button
                    className="text-button icon-button"
                    aria-label={t("Replier les réglages", "Fold the settings")}
                    onClick={() => update({ ...columns, panel: false })}
                  >
                    <PanelRight size={18} aria-hidden="true" />
                  </Button>
                </div>
                <div className="editor-panel-body">{props.panel}</div>
                {props.panelFooter && (
                  <div className="editor-panel-foot">{props.panelFooter}</div>
                )}
                <ColumnResizer
                  side="panel"
                  width={widths.panel}
                  label={t("Largeur des réglages", "Settings width")}
                  onResize={(value) => resize("panel", value)}
                />
              </>
            ) : (
              <Button
                className="secondary icon-button"
                aria-label={
                  t("Ouvrir les réglages : ", "Open the settings: ") +
                  props.panelTitle
                }
                onClick={() => update({ ...columns, panel: true })}
              >
                <Settings2 size={18} aria-hidden="true" />
              </Button>
            )}
          </aside>
        )}
      </div>

      {compact && !previewing && (
        <div className="editor-compact-bar">
          {!props.single && (
            <div className="editor-compact-actions">{props.railActions}</div>
          )}
          <Button
            className="secondary editor-compact-panel"
            data-guide="editor-panel"
            onClick={() => setSheet(true)}
          >
            <PanelRight size={18} aria-hidden="true" />
            {props.panelTitle}
          </Button>
        </div>
      )}
      {compact && (
        <EditorSheet
          open={sheet}
          onClose={() => setSheet(false)}
          title={props.panelTitle}
        >
          {props.panel}
          {props.panelFooter && (
            <div className="editor-panel-foot">{props.panelFooter}</div>
          )}
        </EditorSheet>
      )}
      {props.guide && !compact && !previewing && (
        <Guide id={props.guide.id} active={props.guide.active} />
      )}
    </div>
  );
}

/** Numbered thumbnails with their type. Arrows select, Alt + arrows and drag move. */
function ItemList({
  items,
  selectedId,
  onSelect,
  onMove,
  itemNoun,
}: EditorShellProps) {
  const { t } = useLocale();
  const refs = useRef(new Map<string, HTMLButtonElement>());
  const [dragging, setDragging] = useState<number | null>(null);
  const [announce, setAnnounce] = useState("");
  const focusAt = (index: number) => {
    const item = items[index];
    if (!item) return;
    onSelect(item.id);
    requestAnimationFrame(() => refs.current.get(item.id)?.focus());
  };
  const move = (from: number, to: number) => {
    onMove(from, to);
    setAnnounce(
      t(
        `${itemNoun} ${from + 1} déplacée en position ${to + 1}`,
        `${itemNoun} ${from + 1} moved to position ${to + 1}`,
      ),
    );
  };
  if (!items.length)
    return (
      <p className="editor-list-empty">
        {t("Aucun élément pour l’instant.", "Nothing here yet.")}
      </p>
    );
  return (
    <>
      <ol className="editor-list">
        {items.map((item, index) => {
          const selected = item.id === selectedId;
          return (
            <li
              key={item.id}
              className="editor-item"
              data-selected={selected || undefined}
              data-dragging={dragging === index || undefined}
              draggable
              onDragStart={(event) => {
                setDragging(index);
                event.dataTransfer.effectAllowed = "move";
              }}
              onDragEnd={() => setDragging(null)}
              onDragOver={(event) => {
                if (dragging !== null) event.preventDefault();
              }}
              onDrop={(event) => {
                event.preventDefault();
                if (dragging !== null && dragging !== index)
                  move(dragging, index);
                setDragging(null);
              }}
            >
              <span className="editor-item-number" aria-hidden="true">
                {index + 1}
              </span>
              <button
                type="button"
                className="editor-item-card"
                ref={(node) => {
                  if (node) refs.current.set(item.id, node);
                  else refs.current.delete(item.id);
                }}
                aria-current={selected || undefined}
                tabIndex={selected || (!selectedId && index === 0) ? 0 : -1}
                onClick={() => onSelect(item.id)}
                onKeyDown={(event) => {
                  const action = listKeyAction(
                    event.key,
                    event.altKey,
                    index,
                    items.length,
                  );
                  if (!action) return;
                  event.preventDefault();
                  if (action.kind === "move") {
                    move(index, action.to);
                    requestAnimationFrame(() =>
                      refs.current.get(item.id)?.focus(),
                    );
                  } else focusAt(action.to);
                }}
              >
                <span className="editor-sr">
                  {itemNoun} {index + 1},{" "}
                </span>
                <span className="editor-item-type">{item.typeLabel}</span>
                <span className="editor-item-text">
                  {item.text || t("Sans texte", "No text yet")}
                </span>
                {item.sketch && (
                  <span className="editor-item-sketch" aria-hidden="true">
                    {item.sketch}
                  </span>
                )}
                {item.issue && (
                  <span className="editor-item-issue">{item.issue}</span>
                )}
              </button>
            </li>
          );
        })}
      </ol>
      <p className="editor-sr" aria-live="polite">
        {announce}
      </p>
      <p className="editor-list-hint">
        {t(
          "Glissez une vignette, ou Alt et une flèche, pour changer l’ordre.",
          "Drag a thumbnail, or press Alt and an arrow, to reorder.",
        )}
      </p>
    </>
  );
}

/** Numbers only: the folded rail, and the strip at the top of a small screen. */
function ItemStrip({
  items,
  selectedId,
  onSelect,
  itemNoun,
  vertical = false,
  onOpen,
}: EditorShellProps & { vertical?: boolean; onOpen?: () => void }) {
  const { t } = useLocale();
  return (
    <nav
      className="editor-strip"
      data-vertical={vertical || undefined}
      data-guide={vertical ? undefined : "editor-list"}
      aria-label={t("Aller à", "Go to")}
    >
      {onOpen && (
        <Button
          className="text-button icon-button"
          aria-label={t("Déplier la liste", "Unfold the list")}
          onClick={onOpen}
        >
          <PanelRight size={18} aria-hidden="true" className="editor-flip" />
        </Button>
      )}
      <ol>
        {items.map((item, index) => (
          <li key={item.id}>
            <button
              type="button"
              className="editor-strip-item"
              aria-current={item.id === selectedId || undefined}
              aria-label={`${itemNoun} ${index + 1}${item.issue ? ", " + item.issue : ""}`}
              data-issue={item.issue ? true : undefined}
              onClick={() => onSelect(item.id)}
            >
              {index + 1}
            </button>
          </li>
        ))}
      </ol>
    </nav>
  );
}

/**
 * Side sheet for the activity settings and, on a small screen, the item
 * settings. Native dialog: focus trap, Escape and backdrop come with it.
 */
export function EditorSheet({
  open,
  onClose,
  title,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
}) {
  const { t } = useLocale();
  const dialog = useRef<HTMLDialogElement>(null);
  useFoldSound(open);
  useEffect(() => {
    const node = dialog.current;
    if (!node) return;
    if (open && !node.open) node.showModal();
    if (!open && node.open) node.close();
  }, [open]);
  return (
    <dialog
      ref={dialog}
      className="editor-sheet"
      aria-label={title}
      onClose={onClose}
      onClick={(event) => {
        if (event.target === dialog.current) onClose();
      }}
    >
      <div className="editor-sheet-head">
        <h2>{title}</h2>
        <Button
          className="text-button icon-button"
          aria-label={t("Fermer", "Close")}
          onClick={onClose}
        >
          <X size={20} aria-hidden="true" />
        </Button>
      </div>
      <div className="editor-sheet-body">{children}</div>
    </dialog>
  );
}

/**
 * The inner edge of a side column: dragged, or moved with the arrow keys, it
 * widens the column; a double click restores the usual width.
 */
function ColumnResizer({
  side,
  width,
  label,
  onResize,
}: {
  side: keyof ColumnWidths;
  width: number;
  label: string;
  onResize: (width: number) => void;
}) {
  const [min, max] = widthLimits[side];
  // The list grows to the right, the settings to the left.
  const direction = side === "rail" ? 1 : -1;
  return (
    <div
      className="editor-resizer"
      data-side={side}
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={width}
      tabIndex={0}
      onDoubleClick={() => onResize(defaultWidths[side])}
      onKeyDown={(e) => {
        const by =
          e.key === "ArrowRight" ? 16 : e.key === "ArrowLeft" ? -16 : 0;
        if (!by) return;
        e.preventDefault();
        onResize(width + by * direction);
      }}
      onPointerDown={(e) => {
        e.preventDefault();
        const start = e.clientX;
        const target = e.currentTarget;
        target.setPointerCapture(e.pointerId);
        const move = (event: PointerEvent) =>
          onResize(width + (event.clientX - start) * direction);
        const end = () => {
          target.removeEventListener("pointermove", move);
          target.removeEventListener("pointerup", end);
          target.removeEventListener("pointercancel", end);
        };
        target.addEventListener("pointermove", move);
        target.addEventListener("pointerup", end);
        target.addEventListener("pointercancel", end);
      }}
    />
  );
}
