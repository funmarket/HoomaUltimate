import { useEffect, useId, useRef, type ReactNode } from "react";
import { X } from "lucide-react";
import { usePitchText } from "./use-pitch-text";

/**
 * Bottom sheet for one Pitch feature. The open section lives in the URL, so the HOOMA back
 * controls already close it; Escape and the backdrop call the same return.
 */
export function PitchSheet({
  title,
  onClose,
  closeLabel,
  busy = false,
  children,
}: {
  readonly title: string;
  readonly onClose: () => void;
  readonly closeLabel?: string;
  readonly busy?: boolean;
  readonly children: ReactNode;
}) {
  const { t } = usePitchText();
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const element = dialog.current;
    if (!element || element.open) return;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (typeof element.showModal === "function") element.showModal();
    else element.open = true;
    element.focus();
    return () => {
      if (typeof element.showModal === "function" && element.open) element.close();
      if (opener?.isConnected) opener.focus();
    };
  }, []);
  return (
    <dialog
      ref={dialog}
      className="pitch-sheet"
      tabIndex={-1}
      aria-labelledby={titleId}
      onCancel={(event) => {
        // A nested editor's own Escape must not close the section behind it.
        if (event.target !== event.currentTarget) return;
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="pitch-sheet__body">
        <span className="pitch-sheet__handle" aria-hidden="true" />
        <header className="pitch-sheet__header">
          <h2 id={titleId}>{title}</h2>
          <button
            type="button"
            className="pitch-sheet__close"
            onClick={onClose}
            disabled={busy}
            aria-label={closeLabel ?? t("closeSheet")}
          >
            <X size={20} />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  );
}
