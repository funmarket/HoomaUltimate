import { HOOMA_G_PRESETS, type HoomaGPreset } from "@hooma/contracts/whistle";
import { useHoomaTranslation } from "@hooma/ui/i18n";
import { useId, useLayoutEffect, useRef, useState, type FormEventHandler } from "react";
import { hoomaGBallSizing, hoomaGCaption, hoomaGImage } from "./hooma-g";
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
  onSelectPreset,
  pickerError,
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
  readonly onSelectPreset?: (preset: HoomaGPreset) => Promise<boolean>;
  readonly pickerError?: string;
  readonly variant?: "context" | "gamer" | "direct";
  readonly compact?: boolean;
  readonly text?: {
    readonly sending: string;
    readonly send: string;
    readonly count: (count: number, limit: number) => string;
    readonly remaining: (count: number) => string;
  };
}) {
  const { language } = useHoomaTranslation();
  const countId = useId();
  const labelId = useId();
  const pickerId = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const returnFocus = useRef(false);
  useLayoutEffect(() => {
    if (!pickerOpen && !sending && returnFocus.current) {
      returnFocus.current = false;
      trigger.current?.focus({ preventScroll: true });
    }
  }, [pickerOpen, sending]);
  const count = countWhistleGraphemes(value);
  const overLimit = count > MAX_WHISTLE_GRAPHEMES;
  const standardLayout = variant === "context" || (variant === "direct" && !!onSelectPreset);
  const remainingLabel = text?.remaining(remaining) ?? ` · ${remaining}/11 left today`;
  const sendLabel = sending ? (text?.sending ?? "Sending…") : (text?.send ?? "Whistle");
  const input = (
    <input
      id={labelId}
      ref={inputRef}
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
      label={sendLabel}
      aria-label={
        standardLayout ? `${sendLabel}, ${remainingLabel.replace(/^\s*·\s*/, "")}` : undefined
      }
      trailing={`${remaining}/11`}
      disabled={pickerOpen || !value.trim() || overLimit || sending || remaining <= 0}
    />
  );
  const quota = (
    <small id={countId} className={overLimit ? "is-over" : ""}>
      {variant !== "gamer"
        ? (text?.count(count, MAX_WHISTLE_GRAPHEMES) ??
          `${count}/${MAX_WHISTLE_GRAPHEMES} graphemes`)
        : `${count}/${MAX_WHISTLE_GRAPHEMES}`}
      {!standardLayout ? remainingLabel : ""}
    </small>
  );

  function closePicker() {
    returnFocus.current = document.activeElement !== inputRef.current;
    setPickerOpen(false);
  }
  const formHandlers = {
    onSubmit(event: Parameters<FormEventHandler<HTMLFormElement>>[0]) {
      if (pickerOpen) event.preventDefault();
      else onSubmit(event);
    },
    onKeyDown(event: React.KeyboardEvent<HTMLFormElement>) {
      if (event.key === "Escape" && pickerOpen) {
        event.stopPropagation();
        event.preventDefault();
        closePicker();
      }
    },
  };
  const controls = onSelectPreset ? (
    <div className="whistle-hooma-g-actions">
      <button
        ref={trigger}
        type="button"
        className="whistle-hooma-g-trigger"
        aria-expanded={pickerOpen}
        aria-controls={pickerId}
        aria-disabled={!pickerOpen && (sending || remaining <= 0)}
        onPointerDown={(event) => {
          if (document.activeElement === inputRef.current) event.preventDefault();
        }}
        onClick={() => {
          if (pickerOpen) closePicker();
          else if (!sending && remaining > 0) setPickerOpen(true);
        }}
      >
        HOOMA-G
      </button>
      {submit}
    </div>
  ) : (
    submit
  );
  const picker =
    onSelectPreset && pickerOpen ? (
      <section
        id={pickerId}
        className="whistle-hooma-g-picker"
        aria-label="HOOMA-G"
        aria-busy={sending}
      >
        <header>
          <strong>HOOMA-G</strong>
          <button
            type="button"
            aria-label={language === "ar" ? "سكّر" : "Close HOOMA-G"}
            onClick={closePicker}
          >
            ×
          </button>
        </header>
        <div className="whistle-hooma-g-picker__grid">
          {HOOMA_G_PRESETS.map((preset) => {
            const quote = hoomaGCaption(preset, language);
            return (
              <button
                key={preset}
                data-keeper={preset === "save" ? "" : undefined}
                type="button"
                aria-label={quote}
                title={quote}
                disabled={sending || remaining <= 0}
                onPointerDown={(event) => {
                  if (document.activeElement === inputRef.current) event.preventDefault();
                }}
                onClick={async () => {
                  if (await onSelectPreset?.(preset)) closePicker();
                }}
              >
                <img src={hoomaGImage(preset)} alt="" style={hoomaGBallSizing(preset)} />
              </button>
            );
          })}
        </div>
        {pickerError ? <p role="alert">{pickerError}</p> : null}
      </section>
    ) : null;

  if (variant === "direct" && !standardLayout) {
    return (
      <form
        className={`whistle-direct-form${compact ? " whistle-composer--compact" : ""}`}
        {...formHandlers}
      >
        <label htmlFor={labelId}>
          <span>{label}</span>
          {input}
        </label>
        {quota}
        {controls}
        {picker}
      </form>
    );
  }

  if (variant === "gamer") {
    return (
      <form
        className={`gamer-whistle-composer${onSelectPreset ? " whistle-has-hooma-g" : ""}`}
        {...formHandlers}
      >
        <div className="gamer-whistle-input-row">
          {input}
          {controls}
        </div>
        {quota}
        {picker}
      </form>
    );
  }

  return (
    <form
      className={`whistle-composer${compact ? " whistle-composer--compact" : ""}${onSelectPreset ? " whistle-has-hooma-g" : ""}`}
      {...formHandlers}
    >
      <label className="whistle-input-row" htmlFor={labelId}>
        <span>{label}</span>
        {input}
      </label>
      {quota}
      {controls}
      {picker}
    </form>
  );
}
