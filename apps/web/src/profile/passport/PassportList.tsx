import type { ReactNode } from "react";
import { UsersIcon } from "@hooma/frontend/profile";

/** One titled list of memberships. */
export function PassportList({
  title,
  empty,
  children,
}: {
  readonly title: string;
  /** Shown in place of the list when there is nothing to list. */
  readonly empty?: string | undefined;
  readonly children: ReactNode;
}) {
  return (
    <section className="profile-affiliation">
      <h3>
        <UsersIcon aria-hidden="true" />
        {title}
      </h3>
      {empty ? <p>{empty}</p> : <div className="profile-member-list">{children}</div>}
    </section>
  );
}
