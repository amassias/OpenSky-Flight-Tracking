import { useId } from "react";

interface SwitchProps { label: string; hint?: string; checked: boolean; onChange: (checked: boolean) => void }

export function Switch({ label, hint, checked, onChange }: SwitchProps) {
  const hintId = useId();
  return (
    <label className="switch-row">
      <span><strong>{label}</strong>{hint && <small id={hintId}>{hint}</small>}</span>
      <input type="checkbox" role="switch" aria-label={label} aria-describedby={hint ? hintId : undefined} checked={checked} onChange={(event) => onChange(event.target.checked)} />
      <i aria-hidden="true" />
    </label>
  );
}
