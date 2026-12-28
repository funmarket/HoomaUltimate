import { useEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { useDismissibleLayer } from "../navigation/dismissible-layers";
import "./arena-sheet.css";

/** A sheet that rises over the page. Back, Escape, the page behind it and its own button close it. */
export function ArenaSheet({
  title,
  onClose,
  children,
}: {
  readonly title: string;
  readonly onClose: () => void;
  readonly children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useDismissibleLayer(onClose);
  useEffect(() => {
    const element = dialog.current;
    if (!element || element.open) return;
    if (typeof element.showModal === "function") element.showModal();
    else element.open = true;
  }, []);
  // Outside the page it opens from, whose own words and buttons would otherwise reach into it.
  return createPortal(
    <dialog
      ref={dialog}
      className="arena-sheet"
      aria-label={title}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="arena-sheet__panel">
        <header className="arena-sheet__head">
          <h2 dir="auto">{title}</h2>
          <button type="button" aria-label="Close" onClick={onClose}>
            <X aria-hidden="true" size={20} />
          </button>
        </header>
        {children}
      </div>
    </dialog>,
    document.body,
  );
}
