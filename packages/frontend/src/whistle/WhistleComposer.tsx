import { useId, type FormEventHandler } from "react";
import { WhistleAction } from "./WhistleAction";

export const MAX_WHISTLE_GRAPHEMES = 33;

const segmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });

export function countWhistleGraphemes(value: string): number {
  return Array.from(segmenter.segment(value)).length;
}

export function WhistleComposer({
  label,
  placeholder,
  value,
  onChange,
  onSubmit,
  sending,
  remaining,
  variant = "context",
  compact = false,
  text,
}: {
  readonly label: string;
  readonly placeholder: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly onSubmit: FormEventHandler<HTMLFormElement>;
  readonly sending: boolean;
  readonly remaining: number;
  readonly variant?: "context" | "gamer" | "direct";
  readonly compact?: boolean;
  readonly text?: {
    readonly sending: string;
    readonly send: string;
    readonly count: (count: number, limit: number) => string;
    readonly remaining: (count: number) => string;
  };
}) {
  const countId = useId();
  const labelId = useId();
  const count = countWhistleGraphemes(value);
  const overLimit = count > MAX_WHISTLE_GRAPHEMES;
  const input = (
    <input
      id={labelId}
      type="text"
      inputMode="text"
      enterKeyHint="send"
      autoComplete="off"
      value={value}
      onChange={(event) => onChange(event.target.value)}
      placeholder={placeholder}
      aria-label={variant === "gamer" ? label : undefined}
      aria-describedby={countId}
    />
  );
  const submit = (
    <WhistleAction
      type="submit"
      label={sending ? (text?.sending ?? "Sending…") : (text?.send ?? "Whistle")}
      trailing={`${remaining}/11`}
      disabled={!value.trim() || overLimit || sending || remaining <= 0}
    />
  );
  const quota = (
    <small id={countId} className={overLimit ? "is-over" : ""}>
      {variant !== "gamer"
        ? (text?.count(count, MAX_WHISTLE_GRAPHEMES) ??
          `${count}/${MAX_WHISTLE_GRAPHEMES} graphemes`)
        : `${count}/${MAX_WHISTLE_GRAPHEMES}`}
      {variant !== "context" ? (text?.remaining(remaining) ?? ` · ${remaining}/11 left today`) : ""}
    </small>
  );

  if (variant === "direct") {
    return (
      <form className={compact ? "whistle-composer--compact" : undefined} onSubmit={onSubmit}>
        <label htmlFor={labelId}>
          <span>{label}</span>
          {input}
        </label>
        {quota}
        {submit}
      </form>
    );
  }

  if (variant === "gamer") {
    return (
      <form className="gamer-whistle-composer" onSubmit={onSubmit}>
        <div className="gamer-whistle-input-row">
          {input}
          {submit}
        </div>
        {quota}
      </form>
    );
  }

  return (
    <form className="whistle-composer" onSubmit={onSubmit}>
      <label htmlFor={labelId}>
        <span>{label}</span>
        <div className="whistle-input-row">
          {input}
          {submit}
        </div>
      </label>
      {quota}
    </form>
  );
}
