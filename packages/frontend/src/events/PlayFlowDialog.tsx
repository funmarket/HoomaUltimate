import { useHoomaTranslation } from "@hooma/ui";
import { prepareInterfaceOverlay } from "@hooma/ui/i18n";
import { useEffect, useRef, type ReactNode } from "react";
import { dismissTopDismissibleLayer } from "../navigation/dismissible-layers";
import { PlayFlowOpening } from "./PlayFlowOpening";
import "./play-steps.css";

/**
 * Holds a step flow over the page that opened it. Closing only hides it, so a half-filled form is
 * still there on return. It is not a browser modal: the app's top bar above it stays usable. The flow's text belongs to Play, so it is loaded when first opened.
 */
export function PlayFlowDialog({
  open,
  label,
  onClose,
  tone,
  children,
}: {
  readonly open: boolean;
  readonly label: string;
  readonly onClose: () => void;
  /** Set by a page whose screens wear its colours; play-theme.css holds them. */
  readonly tone?: "passport";
  readonly children: ReactNode;
}) {
  const { ready, unavailable, language } = useHoomaTranslation("play");
  const dialog = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (open) dialog.current?.focus({ preventScroll: true });
  }, [open]);
  useEffect(() => {
    if (!open) return;
    for (const namespace of ["play", "teams"] as const)
      void prepareInterfaceOverlay(namespace, language).catch(() => undefined);
  }, [open, language]);
  return (
    <div
      ref={dialog}
      className="play-flow-dialog play-form"
      data-tone={tone}
      role="dialog"
      aria-label={label}
      tabIndex={-1}
      hidden={!open}
      onKeyDown={(event) => {
        // Escape is a Back: one screen at a time, then out.
        if (event.key !== "Escape" || event.defaultPrevented) return;
        event.preventDefault();
        if (!dismissTopDismissibleLayer()) onClose();
      }}
    >
      {ready ? (
        children
      ) : open ? (
        <PlayFlowOpening onExit={onClose} overlay failed={unavailable} />
      ) : null}
    </div>
  );
}
