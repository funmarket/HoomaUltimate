/** The credit OpenStreetMap asks for, shown under a map box instead of over the map. */
export function OsmCredit() {
  return (
    <p className="osm-credit">
      ©{" "}
      <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">
        OpenStreetMap contributors
      </a>
    </p>
  );
}
