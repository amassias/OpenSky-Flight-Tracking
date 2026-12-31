import { useLanguage } from "../../shared/i18n";
import type { Thread } from "./history";
import { LineIcon } from "./lineIcons";
import { useJetText } from "./text";

interface Props {
  threads: readonly Thread[];
  resume: (id: string) => void;
  remove: (id: string) => void;
}

export function HistoryView({ threads, resume, remove }: Props) {
  const t = useJetText();
  const language = useLanguage();
  return (
    <div className="jet-history">
      {!threads.length && <p>{t("empty")}</p>}
      <ul>
        {threads.map(({ id, turns }) => (
          <li key={id}>
            <button type="button" className="jet-resume" onClick={() => resume(id)}>
              <span>{turns[0].question}</span>
              <small>{new Date(turns.at(-1)!.date).toLocaleDateString(language === "fr" ? "fr-FR" : "en-GB", { day: "numeric", month: "long" })}</small>
            </button>
            <button type="button" className="jet-tool" aria-label={t("remove")} title={t("remove")} onClick={() => remove(id)}>
              <LineIcon name="trash" size={18} />
            </button>
          </li>
        ))}
      </ul>
      <small>{t("stored")}</small>
    </div>
  );
}
