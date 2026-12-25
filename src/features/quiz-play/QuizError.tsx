import { ApiError } from "../../lib/client.ts";
import { useLocale } from "../../lib/i18n.tsx";
import { Button } from "../../ui/components.tsx";
export function QuizError({
  error,
  retry,
}: {
  error: unknown;
  retry?: () => unknown;
}) {
  const { t } = useLocale();
  const messages: Record<string, readonly [string, string]> = {
    projection_popup_blocked: [
      "Le navigateur a bloqué la fenêtre de projection. Autorisez les fenêtres pour ce site, puis réessayez depuis la console.",
      "The browser blocked the projection window. Allow popups for this site, then retry from the console.",
    ],
    projection_pairing_timeout: [
      "La projection n’a pas terminé son appairage. Vérifiez que sa fenêtre s’ouvre, puis ouvrez à nouveau la projection désignée.",
      "The projection did not finish pairing. Check that its window opens, then open the designated projection again.",
    ],
    projection_window_closed: [
      "La fenêtre de projection a été fermée. Ouvrez à nouveau la projection désignée pour reprendre.",
      "The projection window was closed. Open the designated projection again to resume.",
    ],
    unauthenticated: [
      "Votre accès a expiré. Reconnectez-vous ou revenez à l’entrée de la partie.",
      "Your access has expired. Sign in again or return to the game entry.",
    ],
    forbidden: [
      "Vous n’avez plus les droits pour cette action. Actualisez les accès.",
      "You no longer have permission for this action. Refresh your access.",
    ],
    not_found: [
      "Partie introuvable ou accès indisponible. Vérifiez le code auprès de l’animateur.",
      "Game not found or access unavailable. Check the code with the host.",
    ],
    full: [
      "La partie a atteint sa capacité. Une participation déjà admise peut se reconnecter.",
      "The game is full. An already admitted participant can reconnect.",
    ],
    closed: [
      "Les changements sont fermés ou en pause. Relisez l’état et le choix retenu.",
      "Changes are closed or paused. Refresh the state and retained choice.",
    ],
    conflict_answer: [
      "Votre réponse a changé dans une autre fenêtre. Actualisez avant de choisir à nouveau.",
      "Your answer changed in another window. Refresh before choosing again.",
    ],
    conflict_participant_name: [
      "Ce pseudo est indisponible pour cette partie. Choisissez-en un autre.",
      "This name is unavailable in this game. Choose another one.",
    ],
    conflict_revision: [
      "La partie a changé depuis cette lecture. Actualisez avant une nouvelle commande.",
      "The game changed since this snapshot. Refresh before issuing another command.",
    ],
    conflict_driver: [
      "La conduite a changé. Actualisez pour vérifier qui anime.",
      "The conductor changed. Refresh to check who is in control.",
    ],
    conflict_projection: [
      "Ouvrez la projection désignée depuis la console et attendez sa connexion avant de démarrer ou reprendre.",
      "Open the designated projection from the console and wait for it to connect before starting or resuming.",
    ],
    invalid_avatar: [
      "Choisissez un avatar et une couleur proposés.",
      "Choose an available avatar and color.",
    ],
    invalid_content: [
      "Le quiz comporte encore des éléments incomplets. Revenez à sa préparation avant d’ouvrir le salon.",
      "The quiz still has incomplete content. Return to preparation before opening the lobby.",
    ],
    invalid_state: [
      "Cette action n’est plus disponible dans cette phase. Actualisez.",
      "This action is no longer available in this phase. Refresh.",
    ],
  };
  const message =
    error instanceof Error
      ? messages[error instanceof ApiError ? error.code : error.message]
      : undefined;
  return (
    <div className="notice error" role="alert">
      <p>
        {message
          ? t(...message)
          : t(
              "Action non confirmée. Vérifiez votre connexion et actualisez pour retrouver l’état enregistré.",
              "Action unconfirmed. Check your connection and refresh to recover the recorded state.",
            )}
      </p>
      {retry && (
        <Button className="quiz-primary" onClick={() => retry()}>
          {t("Relire l’état", "Refresh state")}
        </Button>
      )}
    </div>
  );
}
