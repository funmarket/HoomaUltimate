import { squadErrorText } from "./use-athletes-text";
import type { AthletesPublicDetail } from "@hooma/contracts/athletes";
import { translate } from "@hooma/ui";
import { useCallback, useEffect, useRef, useState } from "react";
import { useHoomaFrontend } from "../context";

export function useAthletesDetail(id: string) {
  const { api, protectedError } = useHoomaFrontend();
  const [detail, setDetail] = useState<AthletesPublicDetail | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const version = useRef(0);
  const mounted = useRef(true);
  const actionPending = useRef(false);

  const refreshDetail = useCallback(async () => {
    const current = version.current;
    const next = await api.athletes.detail(id);
    if (mounted.current && current === version.current) setDetail(next);
  }, [api, id]);

  const reload = useCallback(async () => {
    const current = ++version.current;
    const active = () => mounted.current && current === version.current;
    setLoading(true);
    setError("");
    setDetail(null);
    try {
      const next = await api.athletes.detail(id);
      if (!active()) return;
      setDetail(next);
    } catch (reason) {
      if (active()) {
        const fallback = translate("athletes", "loadCommunityError");
        setError(squadErrorText(reason, fallback, protectedError));
      }
    } finally {
      if (active()) setLoading(false);
    }
  }, [api, id, protectedError]);

  useEffect(() => {
    mounted.current = true;
    void reload();
    return () => {
      mounted.current = false;
      version.current += 1;
    };
  }, [reload]);

  async function act(
    operation: () => Promise<unknown>,
    success: string,
    after?: () => Promise<void> | void,
  ) {
    if (actionPending.current) return;
    actionPending.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await operation();
      if (!mounted.current) return;
      setNotice(success);
      if (after) await after();
      else await reload();
    } catch (reason) {
      if (mounted.current)
        setError(squadErrorText(reason, "Unable to complete this action", protectedError));
    } finally {
      actionPending.current = false;
      if (mounted.current) setBusy(false);
    }
  }

  return {
    detail,
    error,
    notice,
    loading,
    busy,
    reload,
    refreshDetail,
    act,
  };
}
