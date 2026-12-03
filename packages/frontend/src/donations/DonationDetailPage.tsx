import { useEffect, useMemo, useState, type FormEvent } from "react";
import type { DonationClaim, DonationOffer } from "@hooma/contracts/donations";
import type { MeResponse } from "@hooma/contracts";
import { useHoomaFrontend } from "../context";
import { PageBanner } from "../page-banner/PageBanner";
import { HelpTabs } from "../requests/HelpTabs";
import { createDonationsApi } from "./api";

export function DonationDetailPage({ donationId }: { readonly donationId: string }) {
  const { api, transport, protectedError } = useHoomaFrontend();
  const donations = useMemo(() => createDonationsApi(transport), [transport]);
  const [offer, setOffer] = useState<DonationOffer | null>(null);
  const [claims, setClaims] = useState<DonationClaim[]>([]);
  const [userId, setUserId] = useState<string | null>(null);
  const [member, setMember] = useState<MeResponse | null>(null);
  const [pickup, setPickup] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [claimQuantity, setClaimQuantity] = useState(1);
  const [claimMessage, setClaimMessage] = useState("");
  useEffect(() => {
    let active = true;
    void api.identity
      .meOptional()
      .then(async (me) => {
        if (!active) return;
        setUserId(me?.id ?? null);
        setMember(me);
        const row = me
          ? await donations.memberDetail(donationId)
          : await donations.publicDetail(donationId);
        if (!active) return;
        setOffer(row);
        if (me) {
          const [claimRows, pickupData] = await Promise.allSettled([
            donations.claims(donationId),
            donations.pickup(donationId),
          ]);
          if (!active) return;
          if (claimRows.status === "fulfilled") setClaims(claimRows.value.items);
          if (pickupData.status === "fulfilled") setPickup(pickupData.value.fullAddress);
        }
      })
      .catch((reason) => {
        if (active) setError(protectedError(reason, "Unable to load this Donation"));
      });
    return () => {
      active = false;
    };
  }, [api.identity, donationId, donations, protectedError]);
  async function act(claimId: string, action: "accept" | "decline" | "withdraw" | "fulfill") {
    setBusy(true);
    setError("");
    try {
      const updated = await donations[action](donationId, claimId);
      setClaims((current) => current.map((row) => (row.id === claimId ? updated : row)));
    } catch (reason) {
      setError(protectedError(reason, "Unable to update claim"));
    } finally {
      setBusy(false);
    }
  }
  async function claim(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!userId) {
      setError("Sign in to claim this item.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const created = await donations.claim(donationId, {
        quantity: claimQuantity,
        message: claimMessage,
      });
      setClaims([created]);
      setMessage("Your claim was sent privately to the donor.");
    } catch (reason) {
      setError(protectedError(reason, "Unable to send your claim"));
    } finally {
      setBusy(false);
    }
  }
  async function addPhotos(files: FileList | null) {
    if (!files || !offer) return;
    const selected = Array.from(files).slice(0, Math.max(0, 4 - offer.images.length));
    setBusy(true);
    setError("");
    try {
      for (const file of selected) await donations.uploadPhoto(donationId, file, file.type);
      setOffer(await donations.memberDetail(donationId));
    } catch (reason) {
      setError(protectedError(reason, "Unable to add Donation photos"));
    } finally {
      setBusy(false);
    }
  }
  async function movePhoto(index: number, delta: number) {
    if (!offer) return;
    const ordered = [...offer.images];
    const target = index + delta;
    if (target < 0 || target >= ordered.length) return;
    [ordered[index], ordered[target]] = [ordered[target]!, ordered[index]!];
    try {
      const result = await donations.orderPhotos(
        donationId,
        ordered.map((image) => image.id),
      );
      setOffer({ ...offer, images: result.items });
    } catch (reason) {
      setError(protectedError(reason, "Unable to reorder photos"));
    }
  }
  const manager = Boolean(
    offer &&
    (offer.createdByUserId === userId ||
      (offer.publisherCommunityId &&
        member?.communities.some(
          (row) =>
            row.id === offer.publisherCommunityId &&
            (row.role === "FOUNDER" || row.role === "COACH"),
        )) ||
      (offer.publisherTeamId &&
        member?.teams.some(
          (row) => row.id === offer.publisherTeamId && row.responsibilities.includes("COACH"),
        )) ||
      (offer.publisherAthletesCommunityId &&
        member?.athletesCommunities.some(
          (row) =>
            row.id === offer.publisherAthletesCommunityId &&
            (row.role === "FOUNDER" || row.role === "MODERATOR"),
        ))),
  );
  async function cancelOffer() {
    if (!offer) return;
    setBusy(true);
    setError("");
    try {
      setOffer(await donations.cancelOffer(donationId));
    } catch (reason) {
      setError(protectedError(reason, "Unable to cancel this Donation"));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="page requests-page donations-page">
      <PageBanner placementId="REQUESTS_TOP" className="page-banner--requests" />
      <div className="hooma-lane--nav">
        <HelpTabs tab="donations" />
      </div>
      {error ? (
        <div className="hooma-lane--content">
          <p className="request-error" role="alert">
            {error}
          </p>
        </div>
      ) : null}
      {message ? (
        <div className="hooma-lane--content">
          <p role="status">{message}</p>
        </div>
      ) : null}
      {!offer ? (
        <div className="hooma-lane--content">
          <section className="panel">Loading Donation…</section>
        </div>
      ) : (
        <div className="hooma-lane--content donation-detail-layout">
          <article className="panel donation-card">
            <span className="eyebrow">{offer.taxonomy?.need.label ?? "FREE ITEM"}</span>
            <h1>{offer.title}</h1>
            <div className="donation-photo-grid">
              {offer.images.map((image, index) => (
                <div className="donation-photo" key={image.id}>
                  <DonationPhoto
                    api={donations}
                    donationId={donationId}
                    imageId={image.id}
                    member={Boolean(userId)}
                  />
                  <small>{index === 0 ? "Cover" : `Photo ${index + 1}`}</small>
                  {manager ? (
                    <div>
                      <button
                        type="button"
                        disabled={busy || index === 0}
                        onClick={() => void movePhoto(index, -1)}
                      >
                        Move earlier
                      </button>
                      <button
                        type="button"
                        disabled={busy || index === offer.images.length - 1}
                        onClick={() => void movePhoto(index, 1)}
                      >
                        Move later
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={async () => {
                          try {
                            await donations.removePhoto(donationId, image.id);
                            setOffer(await donations.memberDetail(donationId));
                          } catch (reason) {
                            setError(protectedError(reason, "Unable to remove photo"));
                          }
                        }}
                      >
                        Remove
                      </button>
                    </div>
                  ) : null}
                </div>
              ))}
            </div>
            {manager && offer.images.length < 4 ? (
              <label className="donation-photo-add">
                Add item photos
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  multiple
                  onChange={(event) => void addPhotos(event.target.files)}
                />
              </label>
            ) : null}
            <p>{offer.description}</p>
            <p>
              {offer.condition.replaceAll("_", " ")} · {offer.availableQuantity} available ·{" "}
              {[offer.houma, offer.city].filter(Boolean).join(", ") || "Location shared by donor"}
            </p>
            {pickup ? (
              <p>
                <strong>Pickup address:</strong> {pickup}
              </p>
            ) : null}
            {manager && offer.status === "OPEN" ? (
              <button disabled={busy} onClick={() => void cancelOffer()}>
                Cancel offer
              </button>
            ) : null}
            {offer.availableQuantity > 0 &&
            userId &&
            !manager &&
            !claims.some((row) => row.claimantUserId === userId) ? (
              <form className="donation-claim-form" onSubmit={(event) => void claim(event)}>
                <label>
                  Quantity
                  <input
                    type="number"
                    min={1}
                    max={offer.availableQuantity}
                    value={claimQuantity}
                    onChange={(event) => setClaimQuantity(Number(event.target.value))}
                  />
                </label>
                <label>
                  Message for the donor
                  <textarea
                    required
                    maxLength={1000}
                    value={claimMessage}
                    onChange={(event) => setClaimMessage(event.target.value)}
                  />
                </label>
                <button
                  disabled={busy}
                  className="help-action hooma-outline-control hooma-action hooma-outline-control--primary"
                >
                  Send private claim
                </button>
              </form>
            ) : null}
          </article>
          {claims.length ? (
            <section className="panel donations-claims">
              <h2>Private claims</h2>
              {claims.map((row) => (
                <article className="donation-claim" key={row.id}>
                  <strong>{row.claimant?.displayName ?? "HOOMA member"}</strong>
                  <p>{row.message}</p>
                  <span>{row.status.toLowerCase()}</span>
                  <div>
                    {row.status === "PENDING" && row.claimantUserId !== userId ? (
                      <>
                        <button disabled={busy} onClick={() => void act(row.id, "accept")}>
                          Accept
                        </button>
                        <button disabled={busy} onClick={() => void act(row.id, "decline")}>
                          Decline
                        </button>
                      </>
                    ) : null}
                    {row.status === "PENDING" && row.claimantUserId === userId ? (
                      <button disabled={busy} onClick={() => void act(row.id, "withdraw")}>
                        Withdraw claim
                      </button>
                    ) : null}
                    {row.status === "ACCEPTED" && row.claimantUserId !== userId ? (
                      <button disabled={busy} onClick={() => void act(row.id, "fulfill")}>
                        Mark fulfilled
                      </button>
                    ) : null}
                  </div>
                </article>
              ))}
            </section>
          ) : null}
        </div>
      )}
    </section>
  );
}

function DonationPhoto({
  api,
  donationId,
  imageId,
  member,
}: {
  api: ReturnType<typeof createDonationsApi>;
  donationId: string;
  imageId: string;
  member: boolean;
}) {
  const [src, setSrc] = useState("");
  useEffect(() => {
    let active = true;
    void api
      .imageDelivery(donationId, imageId, member)
      .then((result) => {
        if (active) setSrc(result.contentUrl);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [api, donationId, imageId, member]);
  return src ? <img src={src} alt="Donation item" loading="lazy" /> : null;
}
