import { useEffect, useRef, type FormEvent, type ReactNode } from "react";
import { ChevronLeft, X } from "lucide-react";
import { useDismissibleLayer } from "../navigation/dismissible-layers";
import { useVenuesText } from "./use-venues-text";

/** One booking screen above the list: back, title, close, content and one footer action. */
export function VenueSheet({
  title,
  onClose,
  onSubmit,
  footer,
  back = true,
  onBack = onClose,
  children,
}: {
  readonly title: string;
  readonly onClose: () => void;
  readonly onSubmit?: () => void;
  readonly footer?: ReactNode;
  readonly back?: boolean;
  /** Where Back leads when that differs from closing. */
  readonly onBack?: () => void;
  readonly children: ReactNode;
}) {
  const { t } = useVenuesText();
  const Body = onSubmit ? "form" : "div";
  const dialog = useRef<HTMLDialogElement>(null);
  useDismissibleLayer(onClose);
  useEffect(() => {
    const node = dialog.current;
    node?.showModal();
    return () => node?.close();
  }, []);
  return (
    <dialog
      className="venues-detail-sheet"
      ref={dialog}
      aria-label={title}
      onCancel={(event) => {
        event.preventDefault();
        // A booking screen can sit above another; only the top one closes.
        event.stopPropagation();
        onClose();
      }}
    >
      <Body
        {...(onSubmit
          ? {
              onSubmit: (event: FormEvent) => {
                event.preventDefault();
                onSubmit();
              },
            }
          : {})}
      >
        <header className="venue-change-header">
          {back ? (
            <button
              type="button"
              className="venues-sheet-close"
              aria-label={t("back")}
              onClick={onBack}
            >
              <ChevronLeft size={22} />
            </button>
          ) : null}
          <h2>{title}</h2>
          <button
            type="button"
            className="venues-sheet-close"
            aria-label={t("closeFlow")}
            onClick={onClose}
          >
            <X size={21} />
          </button>
        </header>
        <div className="venues-detail-content">{children}</div>
        {footer ? <footer className="venue-detail-foot">{footer}</footer> : null}
      </Body>
    </dialog>
  );
}
