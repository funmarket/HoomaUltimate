import { useLayoutEffect, useRef, type ReactNode } from "react";

/** Keep one Board subtree mounted while only its presentation changes. */
export function RefereeConsole({
  children,
  focused,
  onExit,
}: {
  children: ReactNode;
  focused: boolean;
  onExit: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const modal = useRef(false);

  useLayoutEffect(() => {
    const node = dialog.current;
    if (!node) return;
    if (!focused) {
      if (modal.current) {
        node.close();
        modal.current = false;
      }
      if (!node.open) node.setAttribute("open", "");
      return;
    }
    try {
      if (modal.current) return;
      if (node.open) node.close();
      node.showModal();
      modal.current = true;
      node.querySelector<HTMLButtonElement>("[data-console-exit]")?.focus();
    } catch {
      onExit();
    }
  }, [focused, onExit]);

  return (
    <dialog
      ref={dialog}
      className={focused ? "referee-console" : "referee-console-inline"}
      role={focused ? undefined : "presentation"}
      aria-label={focused ? "Pitch-side match console" : undefined}
      onCancel={(event) => {
        event.preventDefault();
        onExit();
      }}
    >
      {children}
    </dialog>
  );
}
