import { useState } from "react";
import { useLocale } from "../../lib/i18n.tsx";
import { Button } from "../../ui/components.tsx";

export function CopyValue({ value, label }: { value: string; label: string }) {
  const { t } = useLocale();
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);
  return (
    <div className="quiz-actions">
      <Button
        className="secondary"
        onClick={() => {
          setCopied(false);
          setFailed(false);
          void Promise.resolve()
            .then(() => navigator.clipboard.writeText(value))
            .then(() => setCopied(true))
            .catch(() => setFailed(true));
        }}
      >
        {label}
      </Button>
      {copied && <span role="status">{t("Copié.", "Copied.")}</span>}
      {failed && (
        <span role="status">
          {t(
            "Copie indisponible. Sélectionnez et copiez le texte.",
            "Clipboard unavailable. Select and copy the text.",
          )}
        </span>
      )}
    </div>
  );
}
