/** The one Drive back link used by Ride sub-pages. Always returns to the Drive landing. */
export function RideDriveBackLink() {
  return (
    <a className="ride-back-link" href="/rides">
      <span aria-hidden="true">←</span> Drive
    </a>
  );
}
