import { useEffect, useId, useRef } from "react";
import { Link } from "react-router-dom";
import { useDismissibleLayer } from "../navigation/dismissible-layers";

/** A small popup over the page: what stands in the way, and the one step that solves it. */
export function PromptDialog({
  title,
  message,
  action,
  closeLabel,
  onClose,
}: {
  readonly title: string;
  readonly message: string;
  readonly action?: { readonly label: string; readonly to: string };
  readonly closeLabel: string;
  readonly onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useDismissibleLayer(onClose);
  useEffect(() => {
    const element = dialog.current;
    if (!element || element.open) return;
    if (typeof element.showModal === "function") element.showModal();
    else element.open = true;
  }, []);
  return (
    <dialog
      ref={dialog}
      className="hooma-prompt"
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <h2 id={titleId}>{title}</h2>
      <p>{message}</p>
      <div className="hooma-prompt__actions">
        {action ? (
          <Link className="hooma-solid-action" to={action.to}>
            {action.label}
          </Link>
        ) : null}
        <button type="button" className="hooma-outline-control hooma-action" onClick={onClose}>
          {closeLabel}
        </button>
      </div>
    </dialog>
  );
}
