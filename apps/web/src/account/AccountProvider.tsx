import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { MeResponse } from "@hooma/contracts";
import { HoomaIdentityScope, useHoomaFrontend, type ManagedTeam } from "@hooma/frontend/shell";

type AccountState = {
  readonly me: MeResponse | null;
  readonly managedTeams: readonly ManagedTeam[];
  readonly hasPlatformControlAccess: boolean;
  readonly loading: boolean;
  readonly error: string;
  readonly refresh: () => Promise<boolean>;
  readonly loadAccountAuthority: () => Promise<void>;
  /** The server ended the session: drop the account at once instead of waiting for the next read. */
  readonly endSession: () => void;
};

const AccountContext = createContext<AccountState | null>(null);

export function AccountProvider({ children }: { readonly children: ReactNode }) {
  const { api, transport } = useHoomaFrontend();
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
  const authorityLoadedOwner = useRef<string | null>(null);
  const authorityInFlight = useRef<{ owner: string; promise: Promise<void> } | null>(null);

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
        authorityLoadedOwner.current = null;
        authorityInFlight.current = null;
        setManagedTeams([]);
        setHasPlatformControlAccess(false);
      }
      setMe(currentUser);
      if (!currentUser) {
        setManagedTeams([]);
        setHasPlatformControlAccess(false);
        return true;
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

  const loadAccountAuthority = useCallback(async (): Promise<void> => {
    const user = me;
    if (!user || authorityOwner.current !== user.id) return;
    if (authorityLoadedOwner.current === user.id) return;
    if (authorityInFlight.current?.owner === user.id) return authorityInFlight.current.promise;
    const read = readSequence.current;
    const promise = (async () => {
      try {
        const [teams, platformAccess] = await Promise.all([
          api.teams.managed(),
          import("@hooma/frontend/platform-admin").then((module) =>
            module.createPlatformAdminApi(transport).access(),
          ),
        ]);
        if (read !== readSequence.current || authorityOwner.current !== user.id) return;
        setManagedTeams(teams);
        setHasPlatformControlAccess(
          platformAccess.isPlatformOwner || platformAccess.managerCapabilities.length > 0,
        );
        authorityLoadedOwner.current = user.id;
      } catch (reason) {
        if (read !== readSequence.current || authorityOwner.current !== user.id) return;
        setManagedTeams([]);
        setHasPlatformControlAccess(user.platformRoles.includes("PLATFORM_ADMIN"));
        setError(reason instanceof Error ? reason.message : "Unable to load account authority");
        authorityLoadedOwner.current = user.id;
      } finally {
        if (authorityInFlight.current?.owner === user.id) authorityInFlight.current = null;
      }
    })();
    authorityInFlight.current = { owner: user.id, promise };
    return promise;
  }, [api, me, transport]);

  function endSession() {
    readSequence.current++;
    authorityOwner.current = null;
    authorityLoadedOwner.current = null;
    authorityInFlight.current = null;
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
  }, [api]);

  const value = useMemo<AccountState>(
    () => ({
      me,
      managedTeams,
      hasPlatformControlAccess,
      loading,
      error,
      refresh,
      loadAccountAuthority,
      endSession,
    }),
    [me, managedTeams, hasPlatformControlAccess, loading, error, loadAccountAuthority],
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
