import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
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

  // Only the newest read may apply: a response that resolves after a newer read, a sign-out or an
  // unmount describes an account that is no longer current and must not restore it.
  const readSequence = useRef(0);
  // Whose authority (managed teams, platform access) the state currently holds.
  const authorityOwner = useRef<string | null>(null);

  async function refresh(): Promise<boolean> {
    const read = ++readSequence.current;
    const isCurrent = () => read === readSequence.current;
    setLoading(true);
    setError("");
    try {
      const currentUser = await api.identity.meOptional();
      if (!isCurrent()) return true;
      // Authority belongs to one account: a different identity starts without the previous one's
      // teams or platform access until its own reads settle.
      if (authorityOwner.current !== (currentUser?.id ?? null)) {
        authorityOwner.current = currentUser?.id ?? null;
        setManagedTeams([]);
        setHasPlatformControlAccess(false);
      }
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
        if (!isCurrent()) return true;
        setManagedTeams(teams);
        setHasPlatformControlAccess(
          platformAccess.isPlatformOwner || platformAccess.managerCapabilities.length > 0,
        );
      } catch (reason) {
        if (!isCurrent()) return true;
        setManagedTeams([]);
        setHasPlatformControlAccess(currentUser.platformRoles.includes("PLATFORM_ADMIN"));
        setError(reason instanceof Error ? reason.message : "Unable to load account authority");
      }
      return true;
    } catch (reason) {
      if (!isCurrent()) return true;
      setMe(null);
      setManagedTeams([]);
      setHasPlatformControlAccess(false);
      setError(reason instanceof Error ? reason.message : "Unable to load account state");
      return false;
    } finally {
      if (isCurrent()) setLoading(false);
    }
  }

  function endSession() {
    readSequence.current++;
    authorityOwner.current = null;
    setLoading(false);
    setMe(null);
    setManagedTeams([]);
    setHasPlatformControlAccess(false);
  }

  useEffect(() => {
    void refresh();
    return () => {
      readSequence.current++;
    };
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
