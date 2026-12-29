/** Said while an answer is on its way. Jet itself, in the header, shows what it is doing. */
export function JetThinking({ label }: { label: string }) {
  return <p className="jet-thinking">{label}</p>;
}
