import { useState, type ReactNode } from "react";

function AvatarImage({ src, fallback }: { src: string; fallback: ReactNode }) {
  const [failed, setFailed] = useState(false);
  return failed ? fallback : <img src={src} alt="" onError={() => setFailed(true)} />;
}

/** A decorative avatar beside an identity label. Callers resolve managed photo URLs first. */
export function UserAvatar({
  src,
  displayName,
  fallbackClassName,
}: {
  src: string | null;
  displayName: string;
  fallbackClassName?: string;
}) {
  const initials = displayName
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((name) => Array.from(name)[0])
    .join("")
    .toUpperCase();
  const fallback = (
    <span aria-hidden="true" className={fallbackClassName}>
      {initials || "?"}
    </span>
  );

  return src ? <AvatarImage key={src} src={src} fallback={fallback} /> : fallback;
}
