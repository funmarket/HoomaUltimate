import { useEffect, useState } from "react";

type Read<T> = { value: T; error?: never } | { value?: never; error: unknown };

export function useVenueRead<T>(read: ((signal: AbortSignal) => Promise<T>) | null) {
  const [result, setResult] = useState<{
    read: typeof read;
    attempt: number;
    data: Read<T>;
  }>();
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!read) return;
    const controller = new AbortController();
    void read(controller.signal).then(
      (value) => {
        if (!controller.signal.aborted) setResult({ read, attempt, data: { value } });
      },
      (error: unknown) => {
        if (!controller.signal.aborted) setResult({ read, attempt, data: { error } });
      },
    );
    return () => controller.abort();
  }, [read, attempt]);

  const data = result?.read === read && result.attempt === attempt ? result.data : undefined;
  return {
    value: data?.value,
    error: data?.error,
    loading: Boolean(read && !data),
    retry: () => setAttempt((value) => value + 1),
  };
}
