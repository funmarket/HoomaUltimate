import type { ReactNode } from "react";

/** Shared portrait geometry, with the photographic source and all actions owned by the caller. */
export function SportingHudPortrait({
  panelClass,
  portraitClass,
  photoUrl,
  fallback,
  children,
}: {
  panelClass: string;
  portraitClass: string;
  photoUrl: string | null;
  fallback: string;
  children?: ReactNode;
}) {
  return (
    <div className={panelClass}>
      <div className={portraitClass} aria-hidden="true">
        {photoUrl ? <img src={photoUrl} alt="" /> : fallback}
      </div>
      {children}
    </div>
  );
}
