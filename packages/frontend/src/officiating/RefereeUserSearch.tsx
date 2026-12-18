import { useEffect, useState } from "react";
import { playRefereeUserSearchTextSchema } from "@hooma/contracts/events";
import type { RefereeAppointmentSearchResult } from "@hooma/contracts/profile";
import { useHoomaTranslation } from "@hooma/ui/i18n";

export type SearchRefereeUsers = (
  query: string,
  signal: AbortSignal,
) => Promise<RefereeAppointmentSearchResult>;

type Lookup = {
  search: SearchRefereeUsers;
  query: string;
  result: RefereeAppointmentSearchResult | null;
};

/** Searching only selects a username. The owning appointment form still decides when to send. */
export function RefereeUserSearch({
  search,
  selectedUsername,
  onSelect,
  disabled,
}: {
  search: SearchRefereeUsers;
  selectedUsername: string;
  onSelect: (username: string) => void;
  disabled: boolean;
}) {
  const { t, language } = useHoomaTranslation("play");
  const [input, setInput] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [lookup, setLookup] = useState<Lookup>();
  const query = playRefereeUserSearchTextSchema.safeParse(input).data;

  useEffect(() => {
    if (query === undefined || disabled) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      void search(query, controller.signal).then(
        (result) => {
          if (!controller.signal.aborted) setLookup({ search, query, result });
        },
        () => {
          if (!controller.signal.aborted) setLookup({ search, query, result: null });
        },
      );
    }, 300);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [search, query, disabled, attempt]);

  const current =
    query !== undefined && lookup?.query === query && lookup.search === search ? lookup : undefined;
  const items = current?.result?.items ?? [];
  const selected = selectedUsername.trim().replace(/^@/, "").toLowerCase();

  return (
    <div className="referee-user-search" dir={language === "ar" ? "rtl" : undefined}>
      <label className="hooma-field">
        <span>{t("refereeSearchUsers")}</span>
        <input
          type="search"
          autoComplete="off"
          maxLength={65}
          placeholder={t("refereeSearchInput")}
          value={input}
          onChange={(event) => {
            const next = event.target.value;
            if (playRefereeUserSearchTextSchema.safeParse(next).data !== query)
              setLookup(undefined);
            setInput(next);
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter") event.preventDefault();
          }}
          disabled={disabled}
        />
      </label>
      {query !== undefined && !disabled && !current ? (
        <small role="status" className="muted">
          {t("refereeSearchBusy")}
        </small>
      ) : null}
      {current && items.length === 0 ? (
        <small role={current.result ? "status" : "alert"} className="muted">
          {t(current.result ? "refereeSearchEmpty" : "refereeSearchError")}
        </small>
      ) : null}
      {current?.result === null ? (
        <button
          type="button"
          className="play-action play-action--secondary"
          disabled={disabled}
          onClick={() => {
            setLookup(undefined);
            setAttempt((value) => value + 1);
          }}
        >
          {t("retryReferees")}
        </button>
      ) : null}
      {items.length ? (
        <label className="hooma-field">
          <span>{t("refereeSearchResults")}</span>
          <select
            disabled={disabled}
            value={items.some((item) => item.username === selected) ? selected : ""}
            onChange={(event) => {
              if (event.target.value) onSelect(event.target.value);
            }}
          >
            <option value="" disabled>
              {t("refereeSearchChoose")}
            </option>
            {items.map((item) => (
              <option key={item.username} value={item.username}>
                {item.displayName} (@{item.username})
              </option>
            ))}
          </select>
        </label>
      ) : null}
    </div>
  );
}
