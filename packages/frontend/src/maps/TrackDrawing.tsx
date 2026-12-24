import type { Track } from "./track-geometry";
import { kilometrePoints, trackEnds } from "./track-geometry";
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
      {kilometrePoints(segments).map((point, index) => {
        const [x, y] = project(point);
        return (
          <g key={index} className="osm-track-drawing__km">
            <circle cx={x} cy={y} r={size * 0.03} />
            <text x={x} y={y} fontSize={size * 0.036}>
              {index + 1}
            </text>
          </g>
        );
      })}
      {/* Start is round and finish square, so colour is not the only difference. */}
      <circle className="osm-track-drawing__start" cx={0} cy={0} r={size * 0.03} />
      <rect
        className="osm-track-drawing__finish"
        x={endX - size * 0.022}
        y={endY - size * 0.022}
        width={size * 0.044}
        height={size * 0.044}
      />
    </svg>
  );
}
