import { useEffect, useRef, type ReactNode } from "react";

export function PitchSetupEditorPanel({
  label,
  saving = false,
  readOnly = false,
  onClose,
  children,
}: {
  readonly label: string;
  readonly saving?: boolean;
  readonly readOnly?: boolean;
  readonly onClose: () => void;
  readonly children: ReactNode;
}) {
  const panel = useRef<HTMLElement>(null);
  useEffect(() => panel.current?.focus(), []);
  return (
    <section
      ref={panel}
      tabIndex={-1}
      role="region"
      aria-label={label}
      className="panel pitch-setup-editor"
    >
      <div className="pitch-setup-editor__bar">
        <button
          className="hooma-outline-control hooma-action"
          type="button"
          disabled={saving}
          onClick={onClose}
        >
          {readOnly ? "Close" : "Discard and close"}
        </button>
      </div>
      {children}
    </section>
  );
}
