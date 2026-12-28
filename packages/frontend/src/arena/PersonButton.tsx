import type { ReactNode } from "react";
import type { ArenaAthlete } from "@hooma/contracts/arena";
import { useArena, type Person } from "./arena-context";
import { athleteName } from "./athlete-name";
import "./arena-parts.css";

/** A person's face or name: a tap opens their Gladiator card, when they show one. */
export function PersonButton({
  person,
  className = "",
  children,
}: {
  readonly person: (Person & { readonly cardOpen?: boolean | undefined }) | ArenaAthlete;
  readonly className?: string;
  readonly children: ReactNode;
}) {
  const { openCard } = useArena();
  if (!person.cardOpen) return <span className={`person ${className}`}>{children}</span>;
  return (
    <button
      type="button"
      className={`person ${className}`}
      aria-label={`Open ${athleteName(person)}'s card`}
      onClick={() => openCard(person)}
    >
      {children}
    </button>
  );
}
