import { useEffect, useRef, useState } from "react";
import { createCommunitiesApi } from "../communities/api";
import { useHoomaFrontend } from "../context";
import { createPitchApi } from "../pitch/api";

type Option = { id: string; label: string };

/** The HOOMA Pitches, or the Communities page by page, a tournament venue can be chosen from. */
export function useVenueOptions(kind: "PITCH" | "COMMUNITY") {
  const { transport } = useHoomaFrontend();
  const [options, setOptions] = useState<Option[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [requestPage, setRequestPage] = useState({ cursor: undefined as string | undefined });
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const requestRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    requestRef.current = controller;
    const describe = (item: { name: string; city: string | null }) =>
      [item.name, item.city].filter(Boolean).join(" · ");
    const pending =
      kind === "PITCH"
        ? createPitchApi(transport)
            .list(controller.signal)
            .then((pitches) => ({
              items: pitches.map(({ place }) => ({ id: place.id, label: describe(place) })),
              nextCursor: null,
            }))
        : createCommunitiesApi(transport)
            .publicList(requestPage.cursor, controller.signal)
            .then((page) => ({
              items: page.items.map((item) => ({ id: item.id, label: describe(item) })),
              nextCursor: page.nextCursor,
            }));
    void pending.then(
      ({ items, nextCursor }) => {
        if (controller.signal.aborted) return;
        setOptions((previous) =>
          requestPage.cursor
            ? [...previous, ...items.filter((item) => !previous.some((old) => old.id === item.id))]
            : items,
        );
        setCursor(nextCursor);
        setState("ready");
      },
      () => {
        if (!controller.signal.aborted) setState("error");
      },
    );
    return () => controller.abort();
  }, [kind, requestPage, transport]);

  function read(next?: string) {
    requestRef.current?.abort();
    setState("loading");
    setRequestPage({ cursor: next });
  }

  return {
    options,
    state,
    /** Loads the next page, when there is one. */
    more: cursor ? () => read(cursor) : null,
    retry: () => read(requestPage.cursor),
  };
}
