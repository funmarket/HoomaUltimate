import { Link } from "react-router-dom";
import { HoomaBackIcon } from "@hooma/ui/shell";
export function RideSectionHeader({
  eyebrow,
  title,
  body,
  actionHref,
  actionLabel,
  showDriveBackLink = false,
}: {
  readonly eyebrow: string;
  readonly title: string;
  readonly body: string;
  readonly actionHref?: string;
  readonly actionLabel?: string;
  readonly showDriveBackLink?: boolean;
}) {
  return (
    <header className="ride-section-header">
      <div>
        {showDriveBackLink ? (
          <Link className="hooma-back-link" to="/rides">
            <HoomaBackIcon />
            Drive
          </Link>
        ) : null}
        <p className="eyebrow">{eyebrow}</p>
        <h1>{title}</h1>
        <p>{body}</p>
      </div>
      {actionHref && actionLabel ? (
        <Link className="ride-button ride-button--primary" to={actionHref}>
          {actionLabel}
        </Link>
      ) : null}
    </header>
  );
}
