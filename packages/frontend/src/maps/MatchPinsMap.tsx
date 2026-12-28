import { useEffect, useRef, useState, type ReactNode } from "react";
import { Map as MapLibreMap, Marker, NavigationControl } from "maplibre-gl";
import type { GeographicCoordinates } from "@hooma/contracts/geolocation/coordinates";
import { pointsToShow } from "../events/play-map-pins";
import { CrosshairIcon } from "../ui/HoomaIcons";
import "maplibre-gl/dist/maplibre-gl.css";
import "./osm-raster-map.css";
import { observeOsmMapFailure } from "./observe-osm-map-failure";
import { osmMapOptions, osmRasterStyle } from "./osm-raster-style";
import { OsmCredit } from "./OsmCredit";

export type MapPin = {
  readonly key: string;
  readonly latitude: number;
  readonly longitude: number;
  readonly approximate: boolean;
  readonly count: number;
  readonly label: string;
};

/** Several tappable pins on one map; a pin with more than one item carries its count. */
export function MatchPinsMap({
  pins,
  selected,
  label,
  onSelect,
  onFail,
  you,
  youLabel,
  locateLabel,
  recentre,
  onLocate,
  children,
}: {
  readonly pins: readonly MapPin[];
  readonly selected: string;
  readonly label: string;
  readonly onSelect: (key: string) => void;
  readonly onFail: () => void;
  /** The person's own position, once known. */
  readonly you: GeographicCoordinates | null;
  readonly youLabel: string;
  readonly locateLabel: string;
  /** Raised by each tap on the locate button, to bring the view back. */
  readonly recentre: number;
  readonly onLocate: () => void;
  /** Drawn over the map's lower edge. */
  readonly children?: ReactNode;
}) {
  const container = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<MapLibreMap | null>(null);
  const latest = useRef({ onSelect, onFail });
  latest.current = { onSelect, onFail };
  // A reload of the same spots must not move a map the person has moved.
  const spots = pins.map((pin) => pin.key).join("|");

  useEffect(() => {
    if (!container.current || !pins[0]) return;
    let created: MapLibreMap;
    try {
      created = new MapLibreMap({
        container: container.current,
        ...osmMapOptions,
        style: osmRasterStyle,
        center: [pins[0].longitude, pins[0].latitude],
        zoom: 13,
        maxZoom: 19,
        dragRotate: false,
        pitchWithRotate: false,
        touchPitch: false,
      });
      created.addControl(new NavigationControl({ showCompass: false }), "top-right");
    } catch {
      latest.current.onFail();
      return;
    }
    created.keyboard.disableRotation();
    created.touchZoomRotate.disableRotation();
    observeOsmMapFailure(created, () => latest.current.onFail());
    setMap(created);
    return () => {
      setMap(null);
      created.remove();
    };
  }, []);

  // A location arriving late must not pull an opened pin from under its games.
  const open = useRef(selected);
  open.current = selected;
  const here = you ? `${you.latitude},${you.longitude}` : "";

  useEffect(() => {
    if (!map || !pins.length || open.current) return;
    const points = pointsToShow(pins, you);
    const longitudes = points.map((point) => point.longitude);
    const latitudes = points.map((point) => point.latitude);
    map.fitBounds(
      [
        [Math.min(...longitudes), Math.min(...latitudes)],
        [Math.max(...longitudes), Math.max(...latitudes)],
      ],
      // Room above a point for the enlarged pin and its count.
      { padding: { top: 80, right: 60, bottom: 30, left: 45 }, maxZoom: 14, duration: 0 },
    );
  }, [map, spots, here, recentre]);

  useEffect(() => {
    if (!map || !you) return;
    const element = document.createElement("div");
    element.className = "osm-map-marker--you";
    element.setAttribute("role", "img");
    element.setAttribute("aria-label", youLabel);
    const marker = new Marker({ element }).setLngLat([you.longitude, you.latitude]).addTo(map);
    return () => {
      marker.remove();
    };
  }, [map, here, youLabel]);

  useEffect(() => {
    if (!map) return;
    const markers = pins.map((pin) => {
      const element = document.createElement("button");
      element.type = "button";
      element.className = "osm-map-marker osm-map-marker--pin osm-map-marker--match";
      element.classList.toggle("is-selected", pin.key === selected);
      element.classList.toggle("is-approximate", pin.approximate);
      element.setAttribute("aria-label", pin.label);
      element.setAttribute("aria-pressed", String(pin.key === selected));
      const image = document.createElement("img");
      image.src = "/brand/map-pin-play-venue.svg";
      image.alt = "";
      image.draggable = false;
      element.append(image);
      if (pin.count > 1) {
        const count = document.createElement("b");
        count.textContent = String(pin.count);
        element.append(count);
      }
      element.addEventListener("click", () => latest.current.onSelect(pin.key));
      return new Marker({ element, anchor: "bottom" })
        .setLngLat([pin.longitude, pin.latitude])
        .addTo(map);
    });
    return () => markers.forEach((marker) => marker.remove());
  }, [map, pins, selected]);

  // Bring a tapped pin into the upper part of the map, clear of what opens over it.
  useEffect(() => {
    const pin = pins.find((item) => item.key === selected);
    if (map && pin) map.easeTo({ center: [pin.longitude, pin.latitude], offset: [0, -70] });
  }, [map, selected]);

  return (
    <div>
      <div className="osm-map-canvas-wrap">
        <div
          className="osm-map-canvas osm-map-canvas--matches"
          ref={container}
          role="region"
          aria-label={label}
        />
        <button
          type="button"
          className="osm-map-locate"
          aria-label={locateLabel}
          onClick={onLocate}
        >
          <CrosshairIcon size={22} />
        </button>
        {children}
      </div>
      <OsmCredit />
    </div>
  );
}
