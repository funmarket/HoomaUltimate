import { useActiveDay } from "./use-active-day";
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
import {
  HoomaApiError,
  HoomaIdentityScope,
  keepOfflineOwner,
  readOfflineOwner,
  useHoomaFrontend,
  type ManagedTeam,
} from "@hooma/frontend/shell";

/** A signal too weak to say who is signed in within this time counts as none. */
const PATIENCE_MS = 5000;

type AccountState = {
  readonly me: MeResponse | null;
  /**
   * Whose training this phone may start while HOOMA cannot be reached. It is not a session: `me`
   * stays empty, and only Arena training reads this.
   */
  readonly offlineOwnerId: string | null;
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
  const [offlineOwnerId, setOfflineOwnerId] = useState<string | null>(null);
  const [managedTeams, setManagedTeams] = useState<ManagedTeam[]>([]);
  const [hasPlatformControlAccess, setHasPlatformControlAccess] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  useActiveDay(me?.id, api.identity.recordActiveDay);

  // Only the newest read may apply: a response that resolves after a newer read, a sign-out or an
  // unmount describes an account that is no longer current and must not restore it.
  const readSequence = useRef(0);
  // Whose authority (managed teams, platform access) the state currently holds.
  const authorityOwner = useRef<string | null>(null);
  const authorityInFlight = useRef<{ read: number; promise: Promise<void> } | null>(null);

  async function refresh(): Promise<boolean> {
    const read = ++readSequence.current;
    const isCurrent = () => read === readSequence.current;
    authorityInFlight.current = null;
    setLoading(true);
    setError("");
    const slow = setTimeout(() => {
      if (isCurrent()) setOfflineOwnerId(readOfflineOwner());
    }, PATIENCE_MS);
    try {
      const currentUser = await api.identity.meOptional();
      if (!isCurrent()) return true;
      keepOfflineOwner(currentUser?.id ?? null);
      setOfflineOwnerId(null);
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
      return true;
    } catch (reason) {
      if (!isCurrent()) return true;
      authorityOwner.current = null;
      setMe(null);
      // An answer from HOOMA, even a refusal, is not a missing signal.
      setOfflineOwnerId(reason instanceof HoomaApiError ? null : readOfflineOwner());
      setManagedTeams([]);
      setHasPlatformControlAccess(false);
      setError(reason instanceof Error ? reason.message : "Unable to load account state");
      return false;
    } finally {
      clearTimeout(slow);
      if (isCurrent()) setLoading(false);
    }
  }

  const loadAccountAuthority = useCallback(async (): Promise<void> => {
    const user = me;
    if (!user || authorityOwner.current !== user.id) return;
    const read = readSequence.current;
    if (authorityInFlight.current?.read === read) return authorityInFlight.current.promise;

    // Each menu opening rechecks authority so a role change or transient failure can recover.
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
        setError("");
      } catch (reason) {
        if (read !== readSequence.current || authorityOwner.current !== user.id) return;
        setManagedTeams([]);
        setHasPlatformControlAccess(user.platformRoles.includes("PLATFORM_ADMIN"));
        setError(reason instanceof Error ? reason.message : "Unable to load account authority");
      } finally {
        if (authorityInFlight.current?.read === read) authorityInFlight.current = null;
      }
    })();
    authorityInFlight.current = { read, promise };
    return promise;
  }, [api, me, transport]);

  function endSession() {
    readSequence.current++;
    authorityOwner.current = null;
    authorityInFlight.current = null;
    keepOfflineOwner(null);
    setOfflineOwnerId(null);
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

  // With the signal back, HOOMA says who is signed in before anything is sent.
  useEffect(() => {
    if (!offlineOwnerId) return;
    const again = () => void refresh();
    window.addEventListener("online", again);
    return () => window.removeEventListener("online", again);
  }, [offlineOwnerId, api]);

  const value = useMemo<AccountState>(
    () => ({
      me,
      offlineOwnerId,
      managedTeams,
      hasPlatformControlAccess,
      loading,
      error,
      refresh,
      loadAccountAuthority,
      endSession,
    }),
    [
      me,
      offlineOwnerId,
      managedTeams,
      hasPlatformControlAccess,
      loading,
      error,
      loadAccountAuthority,
    ],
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
