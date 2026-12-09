import React, { createContext, useContext, type ReactNode } from "react";

/**
 * The canonical signed-in account the shared frontend currently serves: the account id, `null` when
 * signed out, `undefined` when no application shell resolves identity (isolated component use).
 * The application that owns authentication provides it, so account-private client state in this
 * package can be keyed to the account and discarded the moment it changes.
 */
const IdentityScopeContext = createContext<string | null | undefined>(undefined);

export function HoomaIdentityScope({
  accountId,
  children,
}: {
  readonly accountId: string | null;
  readonly children: ReactNode;
}) {
  return React.createElement(IdentityScopeContext.Provider, { value: accountId }, children);
}

export function useIdentityScope(): string | null | undefined {
  return useContext(IdentityScopeContext);
}
