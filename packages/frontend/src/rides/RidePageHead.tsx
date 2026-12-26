import type { ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { HoomaBackButton } from "@hooma/ui/shell";
import { useHoomaTranslation } from "@hooma/ui/i18n";
import { canPopAppHistory } from "../navigation/back-history";

/** The head of every Ride page: one step back, what the page is, and at most one action beside it. */
export function RidePageHead({
  title,
  body,
  backTo,
  children,
}: {
  readonly title: string;
  readonly body?: string;
  /** Where Back leads when the page was opened directly. Left out where the app bar has the arrow. */
  readonly backTo?: string;
  /** The one action, a link with the `ride-head__action` style. */
  readonly children?: ReactNode;
}) {
  const { t } = useHoomaTranslation();
  const navigate = useNavigate();
  return (
    <header className="ride-head">
      {backTo ? (
        <HoomaBackButton
          label={t("goBack")}
          onClick={() =>
            canPopAppHistory(window.history.state?.idx) ? navigate(-1) : navigate(backTo)
          }
        />
      ) : null}
      <h1 dir="auto">{title}</h1>
      {children}
      {body ? <p>{body}</p> : null}
    </header>
  );
}
