import { X } from "lucide-react";
import { useEffect, useId, useRef, type ReactNode } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useDismissibleLayer } from "../navigation/dismissible-layers";

export function PlacesListingsSheet({
  title,
  note,
  placesLabel,
  listingsLabel,
  closeLabel,
  active,
  backTo,
  children,
}: {
  readonly title: string;
  readonly note: string;
  readonly placesLabel: string;
  readonly listingsLabel: string;
  readonly closeLabel: string;
  readonly active: "places" | "listings";
  readonly backTo: string;
  readonly children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useId();
  const navigate = useNavigate();
  const { state } = useLocation();
  function close() {
    // A history entry may be the editor that just closed. Return only to an explicit origin.
    const origin: unknown = state?.placesListingsReturnTo;
    const path = typeof origin === "string" ? (origin.split(/[?#]/, 1)[0] ?? "") : "";
    const safeOrigin =
      typeof origin === "string" &&
      path.startsWith("/") &&
      !path.startsWith("//") &&
      !path.includes("\\") &&
      !/^\/(?:places|athletes\/venues)\/(?:mine|new|[^/]+\/edit)(?:\/|$)/.test(path) &&
      !path.startsWith("/athletes/venues/places/") &&
      !path.startsWith("/athletes/venues/manage/");
    navigate(safeOrigin ? origin : backTo, { replace: true });
  }
  useDismissibleLayer(close);
  useEffect(() => {
    const node = dialog.current;
    node?.showModal();
    return () => node?.close();
  }, []);
  return (
    <div className="hooma-lane--content">
      <dialog
        ref={dialog}
        className="places-listings-sheet"
        aria-labelledby={heading}
        onCancel={(event) => {
          event.preventDefault();
          close();
        }}
      >
        <header>
          <h2 id={heading}>{title}</h2>
          <button type="button" aria-label={closeLabel} onClick={close}>
            <X size={21} />
          </button>
        </header>
        <div className="places-listings-sheet__body">
          <p>{note}</p>
          <div className="places-listings-sheet__tabs" role="group" aria-label={title}>
            <Link
              to="/places/mine"
              replace
              state={state}
              aria-current={active === "places" ? "page" : undefined}
            >
              {placesLabel}
            </Link>
            <Link
              to="/athletes/venues/mine"
              replace
              state={state}
              aria-current={active === "listings" ? "page" : undefined}
            >
              {listingsLabel}
            </Link>
          </div>
          {children}
        </div>
      </dialog>
    </div>
  );
}
