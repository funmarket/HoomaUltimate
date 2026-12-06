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
          <a className="ride-back-link" href="/rides">
            <span aria-hidden="true">←</span> Drive
          </a>
        ) : null}
        <p className="eyebrow">{eyebrow}</p>
        <h1>{title}</h1>
        <p>{body}</p>
      </div>
      {actionHref && actionLabel ? (
        <a className="ride-button ride-button--primary" href={actionHref}>
          {actionLabel}
        </a>
      ) : null}
    </header>
  );
}
