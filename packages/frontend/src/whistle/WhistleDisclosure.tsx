import { useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useHoomaTranslation } from "@hooma/ui/i18n";
import { WhistleAction } from "./WhistleAction";

export function useWhistleDisclosure(scope = "") {
  const id = useId();
  const [openedScope, setOpenedScope] = useState<string>();
  const open = openedScope === scope;
  const trigger = useRef<HTMLButtonElement>(null);
  const restoreFocus = useRef(false);
  const previousScope = useRef(scope);
  useLayoutEffect(() => {
    if (previousScope.current === scope) return;
    previousScope.current = scope;
    restoreFocus.current = false;
    setOpenedScope(undefined);
  }, [scope]);
  useLayoutEffect(() => {
    if (!open && restoreFocus.current) {
      restoreFocus.current = false;
      trigger.current?.focus({ preventScroll: true });
    }
  }, [open]);

  function close() {
    restoreFocus.current = true;
    setOpenedScope(undefined);
  }

  function toggle(canOpen?: () => boolean) {
    if (open) close();
    else if (!canOpen || canOpen()) setOpenedScope(scope);
  }

  return { open, id, trigger, toggle, close };
}

export function WhistleDisclosure({
  label,
  triggerClassName,
  children,
}: {
  readonly label: string;
  readonly triggerClassName?: string | undefined;
  readonly children: (controls: { id: string; close: () => void }) => ReactNode;
}) {
  const { open, id, trigger, toggle, close } = useWhistleDisclosure();

  return (
    <>
      <WhistleAction
        ref={trigger}
        type="button"
        className={triggerClassName ?? "whistle-action--card-trigger"}
        label={label}
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => toggle()}
      />
      {open ? children({ id, close }) : null}
    </>
  );
}

export function WhistleClose({ onClose }: { readonly onClose: () => void }) {
  const { language } = useHoomaTranslation();
  return (
    <button
      className="whistle-close"
      type="button"
      aria-label={language === "ar" ? "سكّر الويسل" : "Close Whistle"}
      onClick={onClose}
    >
      ×
    </button>
  );
}

/** Expiry hides protected content, but does not dismiss the user's open panel. */
export function useWhistleExpiry(expiresAt: string) {
  const deadline = Date.parse(expiresAt);
  const [expiredDeadline, setExpiredDeadline] = useState<number>();
  useLayoutEffect(() => {
    if (!Number.isFinite(deadline)) return;
    const timer = window.setTimeout(
      () => setExpiredDeadline(deadline),
      Math.max(0, deadline - Date.now()),
    );
    return () => window.clearTimeout(timer);
  }, [deadline]);
  return !Number.isFinite(deadline) || expiredDeadline === deadline || Date.now() >= deadline;
}
