import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { MeResponse } from "@hooma/contracts";
import {
  createPlatformAdminApi,
  HoomaIdentityScope,
  useHoomaFrontend,
  type ManagedTeam,
} from "@hooma/frontend";

type AccountState = {
  readonly me: MeResponse | null;
  readonly managedTeams: readonly ManagedTeam[];
  readonly hasPlatformControlAccess: boolean;
  readonly loading: boolean;
  readonly error: string;
  readonly refresh: () => Promise<boolean>;
  /** The server ended the session: drop the account at once instead of waiting for the next read. */
  readonly endSession: () => void;
};

const AccountContext = createContext<AccountState | null>(null);

export function AccountProvider({ children }: { readonly children: ReactNode }) {
  const { api, transport } = useHoomaFrontend();
  const platformAdmin = useMemo(() => createPlatformAdminApi(transport), [transport]);
  const [me, setMe] = useState<MeResponse | null>(null);
  const [managedTeams, setManagedTeams] = useState<ManagedTeam[]>([]);
  const [hasPlatformControlAccess, setHasPlatformControlAccess] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  async function refresh(): Promise<boolean> {
    setLoading(true);
    setError("");
    try {
      const currentUser = await api.identity.meOptional();
      setMe(currentUser);
      if (!currentUser) {
        setManagedTeams([]);
        setHasPlatformControlAccess(false);
        return true;
      }
      try {
        const [teams, platformAccess] = await Promise.all([
          api.teams.managed(),
          platformAdmin.access(),
        ]);
        setManagedTeams(teams);
        setHasPlatformControlAccess(
          platformAccess.isPlatformOwner || platformAccess.managerCapabilities.length > 0,
        );
      } catch (reason) {
        setManagedTeams([]);
        setHasPlatformControlAccess(currentUser.platformRoles.includes("PLATFORM_ADMIN"));
        setError(reason instanceof Error ? reason.message : "Unable to load account authority");
      }
      return true;
    } catch (reason) {
      setMe(null);
      setManagedTeams([]);
      setHasPlatformControlAccess(false);
      setError(reason instanceof Error ? reason.message : "Unable to load account state");
      return false;
    } finally {
      setLoading(false);
    }
  }

  function endSession() {
    setMe(null);
    setManagedTeams([]);
    setHasPlatformControlAccess(false);
  }

  useEffect(() => {
    void refresh();
  }, [api, platformAdmin]);

  const value = useMemo<AccountState>(
    () => ({ me, managedTeams, hasPlatformControlAccess, loading, error, refresh, endSession }),
    [me, managedTeams, hasPlatformControlAccess, loading, error],
  );

  return (
    <AccountContext.Provider value={value}>
      <HoomaIdentityScope accountId={me?.id ?? null}>{children}</HoomaIdentityScope>
    </AccountContext.Provider>
  );
}

export function useAccount(): AccountState {
  const value = useContext(AccountContext);
  if (!value) throw new Error("useAccount must be used inside AccountProvider");
  return value;
}
