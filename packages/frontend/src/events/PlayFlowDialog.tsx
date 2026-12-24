import "./play-form.css";
import { useHoomaTranslation } from "@hooma/ui";
import { prepareInterfaceOverlay } from "@hooma/ui/i18n";
import { HoomaBackButton } from "@hooma/ui/shell";
import { useEffect, useRef, type ReactNode } from "react";
import { dismissTopDismissibleLayer } from "../navigation/dismissible-layers";
import { PlayCatalogPending } from "./PlayCatalogPending";
import "./play-steps.css";

/**
 * Holds a step flow over the page that opened it. Closing only hides it, so a half-filled form is
 * still there on return. The flow's text belongs to Play, so it is loaded when first opened.
 */
export function PlayFlowDialog({
  open,
  label,
  onClose,
  children,
}: {
  readonly open: boolean;
  readonly label: string;
  readonly onClose: () => void;
  readonly children: ReactNode;
}) {
  const { t, ready, language } = useHoomaTranslation("play");
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!open) return dialog.current?.close();
    if (!dialog.current?.open) dialog.current?.showModal();
    for (const namespace of ["play", "teams"] as const)
      void prepareInterfaceOverlay(namespace, language).catch(() => undefined);
  }, [open, language]);
  return (
    <dialog
      ref={dialog}
      className="play-flow-dialog play-form"
      aria-label={label}
      onCancel={(event) => {
        // Escape is a Back: one screen at a time, then out.
        event.preventDefault();
        if (!dismissTopDismissibleLayer()) onClose();
      }}
    >
      {ready ? (
        children
      ) : (
        <div className="play-flow-dialog__pending">
          <HoomaBackButton label={t("stepBack", { defaultValue: "Back" })} onClick={onClose} />
          <PlayCatalogPending />
        </div>
      )}
    </dialog>
  );
}
