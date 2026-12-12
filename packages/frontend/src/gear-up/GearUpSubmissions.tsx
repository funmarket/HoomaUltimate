import { useEffect, useMemo, useState } from "react";
import type { ManagedGearUpShop } from "@hooma/contracts/gear-up";
import type { PlaceModerationStatus } from "@hooma/contracts/places";
import { useHoomaFrontend } from "../context";
import { createGearUpApi } from "./api";

export const GEAR_UP_MODERATION_LABELS: Readonly<Record<PlaceModerationStatus, string>> = {
  PENDING: "Pending App Admin review",
  APPROVED: "Approved and live in Gear Up",
  REJECTED: "Not approved",
};

/** The signed-in applicant's own Store submissions and their moderation outcome. */
export function GearUpSubmissions() {
  const { transport } = useHoomaFrontend();
  const api = useMemo(() => createGearUpApi(transport), [transport]);
  const [shops, setShops] = useState<ManagedGearUpShop[]>([]);
  const [error, setError] = useState(false);

  useEffect(() => {
    let active = true;
    void api
      .listSubmittedShops()
      .then((list) => {
        if (active) setShops(list);
      })
      .catch(() => {
        if (active) setError(true);
      });
    return () => {
      active = false;
    };
  }, [api]);

  if (error) return <p className="muted">Your submissions are unavailable right now.</p>;
  if (!shops.length) return null;

  return (
    <section className="gear-up-submissions" aria-label="Your Store submissions">
      <p className="gear-up-hero__eyebrow">YOUR SUBMISSIONS</p>
      <ul>
        {shops.map((shop) => (
          <li key={shop.place.id}>
            <strong>{shop.place.name}</strong>
            <span>{GEAR_UP_MODERATION_LABELS[shop.moderationStatus]}</span>
            {shop.moderationStatus === "REJECTED" && shop.reviewNote ? (
              <small>{shop.reviewNote}</small>
            ) : null}
            {shop.moderationStatus === "APPROVED" ? (
              <a href={`/athletes/gear-up/shops/${shop.place.id}`}>View Store</a>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}
