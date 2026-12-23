import {
  createContext,
  useContext,
  useId,
  useState,
  type Dispatch,
  type SetStateAction,
  type ReactNode,
} from "react";
import { useHoomaTranslation } from "../i18n-entry.js";
import { badgeArtwork, type BadgeId } from "./registry.js";

type Selection = { key: string; mode: "preview" | "pinned" } | null;
const BadgeScope = createContext<{
  selection: Selection;
  select: Dispatch<SetStateAction<Selection>>;
} | null>(null);

export function BadgeDisclosureScope({ children }: { readonly children: ReactNode }) {
  const [selection, select] = useState<Selection>(null);
  return <BadgeScope.Provider value={{ selection, select }}>{children}</BadgeScope.Provider>;
}

function Badge({ id }: { readonly id: BadgeId }) {
  const scope = useContext(BadgeScope);
  const key = useId();
  const { t } = useHoomaTranslation();
  const { pin, expanded, labelKey } = badgeArtwork(id);
  const label = t(labelKey);
  const open = scope?.selection?.key === key;
  return (
    <button
      type="button"
      className="hooma-badge"
      aria-label={label}
      title={label}
      aria-expanded={open}
      aria-controls={key}
      onClick={() =>
        scope?.select((current) =>
          current?.key === key && current.mode === "pinned" ? null : { key, mode: "pinned" },
        )
      }
      onPointerEnter={(event) => {
        if (event.pointerType === "mouse" && window.matchMedia("(hover: hover)").matches) {
          scope?.select((current) =>
            current?.mode === "pinned" ? current : { key, mode: "preview" },
          );
        }
      }}
      onPointerLeave={() =>
        scope?.select((current) =>
          current?.key === key && current.mode === "preview" ? null : current,
        )
      }
      onKeyDown={(event) => {
        if (event.key === "Escape" && open) {
          event.preventDefault();
          scope?.select(null);
        }
      }}
    >
      {!open ? <img className="hooma-badge__pin" src={pin} alt="" /> : null}
      <span id={key} hidden={!open} className="hooma-badge__expanded">
        {open ? <img src={expanded} alt="" /> : null}
      </span>
    </button>
  );
}

export function BadgeHeading({
  id,
  className,
  children,
}: {
  readonly id: BadgeId;
  readonly className: string;
  readonly children: ReactNode;
}) {
  const scope = useContext(BadgeScope);
  const heading = (
    <div className={`hooma-badge-heading ${className}`}>
      <Badge id={id} />
      {children}
    </div>
  );
  return scope ? heading : <BadgeDisclosureScope>{heading}</BadgeDisclosureScope>;
}
