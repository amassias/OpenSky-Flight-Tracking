interface SegmentedProps<T extends string> { label: string; options: readonly { value: T; label: string }[]; value: T; onChange: (value: T) => void; /** Buttons per line; all on one line when omitted. */ columns?: number }

/** One choice among a few, all visible. */
export function Segmented<T extends string>({ label, options, value, onChange, columns = options.length }: SegmentedProps<T>) {
  return (
    <div className="popover-field">
      <span>{label}</span>
      <div className="segmented" role="group" aria-label={label} style={{ gridTemplateColumns: `repeat(${columns}, 1fr)` }}>
        {options.map((option) => (
          <button key={option.value} type="button" className={value === option.value ? "active" : ""} aria-pressed={value === option.value} onClick={() => onChange(option.value)}>{option.label}</button>
        ))}
      </div>
    </div>
  );
}
