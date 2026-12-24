import type { Track } from "./track-geometry";
import { trackEnds } from "./track-geometry";
import "./track-drawing.css";

/** The shape of a track, north up, with no map library or tiles: it works without a signal. */
export function TrackDrawing({
  label,
  segments,
}: {
  readonly label: string;
  readonly segments: Track;
}) {
  const { points, start, finish } = trackEnds(segments);
  if (!start || !finish) return null;
  // Metres-like units around the start: a degree of longitude shrinks with latitude.
  const east = Math.cos((start.latitude * Math.PI) / 180) * 111_320;
  const project = (point: (typeof points)[number]): [number, number] => [
    Math.round((((point.longitude - start.longitude + 540) % 360) - 180) * east * 10) / 10,
    Math.round((start.latitude - point.latitude) * 111_320 * 10) / 10,
  ];
  const projected = points.map(project);
  const xs = projected.map(([x]) => x);
  const ys = projected.map(([, y]) => y);
  const [left, top] = [Math.min(...xs), Math.min(...ys)];
  const width = Math.max(...xs) - left;
  const height = Math.max(...ys) - top;
  const size = Math.max(width, height, 50);
  const pad = size * 0.08;
  const [endX, endY] = project(finish);

  return (
    <svg
      className="osm-track-drawing"
      role="img"
      aria-label={label}
      viewBox={`${left - pad - (size - width) / 2} ${top - pad - (size - height) / 2} ${size + pad * 2} ${size + pad * 2}`}
    >
      {segments.map((part, index) => (
        <polyline key={index} points={part.map((point) => project(point).join(",")).join(" ")} />
      ))}
      <circle className="osm-track-drawing__start" cx={0} cy={0} r={size * 0.025} />
      <circle className="osm-track-drawing__finish" cx={endX} cy={endY} r={size * 0.025} />
    </svg>
  );
}
