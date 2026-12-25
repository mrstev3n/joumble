import { ApiError } from "../../lib/client.ts";
import { useLocale } from "../../lib/i18n.tsx";
import { ErrorNotice } from "../../ui/components.tsx";
export function QuizError({
  error,
  retry,
  readOnly = false,
}: {
  error: unknown;
  retry?: () => void;
  readOnly?: boolean;
}) {
  const { t } = useLocale();
  const code =
    error instanceof ApiError
      ? error.code
      : error instanceof Error
        ? error.message
        : "";
  const messages: Record<string, [string, string]> = {
    conflict_revision: [
      "Une version plus récente existe sur le serveur. Vos saisies sont conservées ici. Rechargez la version enregistrée pour comparer avant de recommencer.",
      "A newer version exists on the server. Your edits are preserved here. Reload the saved version to compare before trying again.",
    ],
    invalid_content: [
      "La préparation est incomplète ou contient un média indisponible. Vérifiez les questions, choix, corrigés et images. Le lobby reste fermé.",
      "Preparation is incomplete or includes an unavailable image. Check questions, choices, corrections and images. The lobby remains closed.",
    ],
    live_unavailable: [
      "Le lancement d’un nuage de mots ou d’un sondage arrive dans une prochaine version. L’activité reste enregistrée et vous la retrouvez dans Activités.",
      "Starting a word cloud or a poll comes in a coming version. The activity stays saved, and you find it in Activities.",
    ],
    conflict_driver: [
      "La conduite de cette partie a changé. Rechargez son état avant de poursuivre.",
      "The game host changed. Refresh its state before continuing.",
    ],
    invalid_state: [
      "La partie a changé d’état. Le contenu ne peut plus être modifié après l’ouverture du lobby.",
      "The game changed phase. Content cannot be edited after opening the lobby.",
    ],
    forbidden: [
      "Votre compte ne dispose plus du droit nécessaire pour cette opération. Vos saisies restent visibles ; vérifiez vos droits dans l’espace.",
      "Your account no longer has permission for this action. Your edits remain visible; check your workspace permissions.",
    ],
    media_quota_exceeded: [
      "Le quota média de cet espace est atteint. Aucune image n’a été ajoutée.",
      "This workspace's media quota is full. No image was added.",
    ],
    invalid_media: [
      "Ce fichier n’est pas une image PNG, JPEG ou WebP valide dans les limites autorisées.",
      "This file is not a valid PNG, JPEG or WebP image within the allowed limits.",
    ],
  };
  if (
    !readOnly &&
    (!(error instanceof ApiError) ||
      error.status >= 500 ||
      [408, 429].includes(error.status)) &&
    !["invalid_media", "not_found"].includes(code)
  )
    return (
      <div className="notice error" role="alert">
        <p>
          {t(
            "Réception non confirmée. L’opération a peut-être été enregistrée. Réessayez la même action sans modifier les champs pour retrouver son reçu, ou actualisez la bibliothèque.",
            "Confirmation not received. The action may have been recorded. Retry the same action without changing the fields to recover its receipt, or refresh the library.",
          )}
        </p>
        {retry && (
          <button type="button" className="button secondary" onClick={retry}>
            {t("Réessayer", "Try again")}
          </button>
        )}
      </div>
    );
  return code in messages ? (
    <div className="notice error" role="alert">
      <p>{t(...messages[code])}</p>
      {retry && (
        <button className="button secondary" type="button" onClick={retry}>
          {t("Réessayer", "Try again")}
        </button>
      )}
    </div>
  ) : (
    <ErrorNotice error={error} retry={retry} />
  );
}
