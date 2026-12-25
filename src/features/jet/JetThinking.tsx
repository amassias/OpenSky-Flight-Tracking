import icon from "./jet.svg?no-inline";

/** Jet circling its own ring while an answer is on its way. */
export function JetThinking({ label }: { label: string }) {
  return (
    <p className="jet-thinking">
      <span className="jet-orbit" aria-hidden="true">
        <svg viewBox="0 0 36 36"><circle cx="18" cy="18" r="16" /><path d="M18 2a16 16 0 0 1 16 16" /></svg>
        <img src={icon} alt="" width="22" height="19" />
      </span>
      {label}
      <span className="jet-dots" aria-hidden="true"><i /><i /><i /></span>
    </p>
  );
}
