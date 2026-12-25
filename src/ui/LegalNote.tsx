import { Link } from "react-router";
import { useLocale } from "../lib/i18n.tsx";
import "./legal-note.css";

const terms = "/conditions";
const privacy = "/confidentialite";

/** Short notice shown where Joumble collects information, linking to the full
 * terms and privacy policy before the person commits. */
export function LegalNote({
  kind,
}: {
  kind: "request" | "sign-in" | "participant";
}) {
  const { t } = useLocale();
  const termsLink = (
    <Link to={terms} target="_blank" rel="noopener">
      {t("conditions d’utilisation", "terms of use")}
    </Link>
  );
  const privacyLink = (
    <Link to={privacy} target="_blank" rel="noopener">
      {t("politique de confidentialité", "privacy policy")}
    </Link>
  );
  if (kind === "participant")
    return (
      <p className="legal-note">
        {t(
          "Un pseudo suffit, inutile de donner votre nom. En entrant, vous acceptez les ",
          "A display name is enough, no need for your real name. By joining, you accept the ",
        )}
        {termsLink}
        {t(
          ". Vos réponses restent liées à la partie : ",
          ". Your answers stay with the game: ",
        )}
        {privacyLink}.
      </p>
    );
  if (kind === "request")
    return (
      <p className="legal-note">
        {t(
          "Vos informations servent à examiner la demande et à gérer votre accès (",
          "Your details are used to review the request and manage your access (",
        )}
        {privacyLink}
        {t(
          "). En l’envoyant, vous acceptez les ",
          "). By sending it, you accept the ",
        )}
        {termsLink}.
      </p>
    );
  return (
    <p className="legal-note">
      {t(
        "En vous connectant, vous acceptez les ",
        "By signing in, you accept the ",
      )}
      {termsLink}
      {t(" et la ", " and the ")}
      {privacyLink}.
    </p>
  );
}
