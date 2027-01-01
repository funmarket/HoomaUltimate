import { useHoomaTranslation } from "@hooma/ui/i18n";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import type { DonationOffer, DonationOfferCreateInput } from "@hooma/contracts/donations";
import type { HelpTaxonomyResponse } from "@hooma/contracts/help-taxonomy";
import type { MeResponse } from "@hooma/contracts";
import { useHoomaFrontend } from "../context";
import { PageBanner } from "../page-banner/PageBanner";
import { DonationIcon, PlusIcon } from "../help/HelpIcons";
import { HelpTabs } from "../requests/HelpTabs";
import { createDonationsApi } from "./api";

export function DonationsPage() {
  const { api, transport, protectedError } = useHoomaFrontend();
  const { t } = useHoomaTranslation();
  const donations = useMemo(() => createDonationsApi(transport), [transport]);
  const [items, setItems] = useState<DonationOffer[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [createdOfferId, setCreatedOfferId] = useState<string | null>(null);
  const [taxonomy, setTaxonomy] = useState<HelpTaxonomyResponse | null>(null);
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [member, setMember] = useState<MeResponse | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [type, setType] = useState<"SPORT" | "COMMUNITY">("SPORT");
  const [sport, setSport] = useState("RUNNING");
  const [subcategory, setSubcategory] = useState("");
  const [need, setNeed] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [quantity, setQuantity] = useState(1);
  const [sizeLabel, setSizeLabel] = useState("");
  const [condition, setCondition] = useState<DonationOfferCreateInput["condition"]>("GOOD");
  const [city, setCity] = useState("");
  const [address, setAddress] = useState("");
  const [publisherChoice, setPublisherChoice] = useState("personal");
  const [audienceChoice, setAudienceChoice] = useState("PUBLIC");
  const [photos, setPhotos] = useState<File[]>([]);
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [filterType, setFilterType] = useState<"SPORT" | "COMMUNITY" | "">("");
  const [filterSport, setFilterSport] = useState("");
  const [filterCategory, setFilterCategory] = useState("");
  const [filterNeed, setFilterNeed] = useState("");
  const [filterCity, setFilterCity] = useState("");

  useEffect(() => {
    const timer = setTimeout(() => setQuery(search.trim()), 250);
    return () => clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    let active = true;
    void Promise.all([api.identity.meOptional(), donations.taxonomy()])
      .then(([me, tax]) => {
        if (!active) return;
        setSignedIn(Boolean(me));
        setMember(me);
        setTaxonomy(tax);
        setLoading(true);
        setError("");
        const filters = {
          ...(query ? { q: query } : {}),
          ...(filterType ? { donationType: filterType } : {}),
          ...(filterType === "SPORT" && filterSport
            ? { sport: filterSport as NonNullable<DonationOfferCreateInput["sport"]> }
            : {}),
          ...(filterCategory ? { subcategoryId: filterCategory } : {}),
          ...(filterNeed ? { needId: filterNeed } : {}),
          ...(filterCity ? { city: filterCity } : {}),
        };
        void (Boolean(me) ? donations.memberList(filters) : donations.publicList(filters))
          .then((page) => {
            if (active) {
              setItems(page.items);
              setNextCursor(page.nextCursor);
            }
          })
          .catch((reason) => {
            if (active) setError(protectedError(reason, "Unable to load Donations"));
          })
          .finally(() => {
            if (active) setLoading(false);
          });
      })
      .catch((reason) => {
        if (active) {
          setError(protectedError(reason, "Unable to load Donations"));
          setLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, [
    api.identity,
    donations,
    protectedError,
    query,
    filterType,
    filterSport,
    filterCategory,
    filterNeed,
    filterCity,
  ]);

  const groups =
    type === "SPORT"
      ? (taxonomy?.sports.find((entry) => entry.sport === sport)?.subcategories ?? [])
      : (taxonomy?.community.subcategories ?? []);
  const needs =
    groups
      .find((entry) => entry.id === subcategory)
      ?.needs.filter((entry) => entry.kind === "PRODUCT") ?? [];
  const filterGroups =
    filterType === "COMMUNITY"
      ? (taxonomy?.community.subcategories ?? [])
      : (taxonomy?.sports.find((entry) => entry.sport === filterSport)?.subcategories ?? []);
  const filterNeeds =
    filterGroups
      .find((entry) => entry.id === filterCategory)
      ?.needs.filter((entry) => entry.kind === "PRODUCT") ?? [];
  function chooseType(value: "SPORT" | "COMMUNITY") {
    setType(value);
    setSubcategory("");
    setNeed("");
  }
  async function createOffer(event: FormEvent) {
    event.preventDefault();
    if (!signedIn) {
      setError("Sign in to offer an item.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const [publisherType, publisherId] = publisherChoice.split(":");
      const publisher: DonationOfferCreateInput["publisher"] =
        publisherType === "community" && publisherId
          ? { publisherCommunityId: publisherId }
          : publisherType === "team" && publisherId
            ? { publisherTeamId: publisherId }
            : publisherType === "athletes" && publisherId
              ? { publisherAthletesCommunityId: publisherId }
              : {};
      const [audienceType, audienceId] = audienceChoice.split(":");
      const audience: DonationOfferCreateInput["audience"] =
        audienceType === "HOOMA_COMMUNITY" && audienceId
          ? { scope: "HOOMA_COMMUNITY", communityId: audienceId }
          : audienceType === "ATHLETES_COMMUNITY" && audienceId
            ? { scope: "ATHLETES_COMMUNITY", athletesCommunityId: audienceId }
            : { scope: "PUBLIC" };
      const input: DonationOfferCreateInput = {
        publisher,
        audience,
        donationType: type,
        ...(type === "SPORT" ? { sport: sport as DonationOfferCreateInput["sport"] } : {}),
        subcategoryId: subcategory,
        needId: need,
        title,
        description,
        quantityOffered: quantity,
        sizeLabel: sizeLabel || null,
        condition,
        city: city || null,
        fullAddress: address || null,
      };
      const created = await donations.create(input);
      const selectedPhotos = photos;
      setCreatedOfferId(created.id);
      setItems((current) => [created, ...current]);
      setShowForm(false);
      setPhotos([]);
      setNote("Your Donation is live. You can view it and manage its photos here:");
      for (const photo of selectedPhotos)
        await donations.uploadPhoto(created.id, photo, photo.type);
      if (selectedPhotos.length)
        setItems((current) => current.map((row) => (row.id === created.id ? created : row)));
    } catch (reason) {
      setError(protectedError(reason, "Unable to create Donation"));
    } finally {
      setBusy(false);
    }
  }

  async function loadMore() {
    if (!nextCursor || loading) return;
    setLoading(true);
    try {
      const filters = {
        cursor: nextCursor,
        ...(query ? { q: query } : {}),
        ...(filterType ? { donationType: filterType } : {}),
        ...(filterType === "SPORT" && filterSport
          ? { sport: filterSport as NonNullable<DonationOfferCreateInput["sport"]> }
          : {}),
        ...(filterCategory ? { subcategoryId: filterCategory } : {}),
        ...(filterNeed ? { needId: filterNeed } : {}),
        ...(filterCity ? { city: filterCity } : {}),
      };
      const page = signedIn
        ? await donations.memberList(filters)
        : await donations.publicList(filters);
      setItems((current) => [
        ...current,
        ...page.items.filter((row) => !current.some((item) => item.id === row.id)),
      ]);
      setNextCursor(page.nextCursor);
    } catch (reason) {
      setError(protectedError(reason, "Unable to load more Donations"));
    } finally {
      setLoading(false);
    }
  }
  return (
    <section className="page requests-page donations-page">
      <PageBanner placementId="REQUESTS_TOP" className="page-banner--requests" />
      <div className="hooma-lane--nav">
        <HelpTabs tab="donations" />
      </div>
      <div className="hooma-lane--content donations-page__intro">
        <div>
          <span className="eyebrow">DONATIONS · FREE PHYSICAL ITEMS</span>
          <h1>Give useful things a second life.</h1>
          <p className="muted">
            Offer an item for free or request it privately from its donor. No cash or service
            listings.
          </p>
        </div>
        {signedIn ? (
          <button
            className="help-action hooma-outline-control hooma-action hooma-outline-control--primary"
            onClick={() => setShowForm((open) => !open)}
          >
            <PlusIcon />
            <span>{showForm ? "Close form" : "Offer an item"}</span>
          </button>
        ) : null}
      </div>
      {error ? (
        <div className="hooma-lane--content">
          <p className="request-error" role="alert">
            {error}
          </p>
        </div>
      ) : null}
      {note ? (
        <div className="hooma-lane--content">
          <p role="status">
            {note}{" "}
            {createdOfferId ? (
              <a href={`/requests/donations/${encodeURIComponent(createdOfferId)}`}>
                Open Donation
              </a>
            ) : null}
          </p>
        </div>
      ) : null}
      {showForm && taxonomy ? (
        <div className="hooma-lane--content">
          <form className="panel donations-form" onSubmit={(event) => void createOffer(event)}>
            <h2>Offer a free item</h2>
            <label>
              Publish as
              <select
                value={publisherChoice}
                onChange={(event) => setPublisherChoice(event.target.value)}
              >
                <option value="personal">Myself</option>
                {member?.communities
                  .filter((row) => row.role === "FOUNDER" || row.role === "COACH")
                  .map((row) => (
                    <option key={`community:${row.id}`} value={`community:${row.id}`}>
                      {t("groupSharing.hooma")} · {row.name}
                    </option>
                  ))}
                {member?.teams
                  .filter((row) => row.responsibilities.includes("COACH"))
                  .map((row) => (
                    <option key={`team:${row.id}`} value={`team:${row.id}`}>
                      {t("groupSharing.team")} · {row.name}
                    </option>
                  ))}
                {member?.athletesCommunities
                  .filter((row) => row.role === "FOUNDER" || row.role === "MODERATOR")
                  .map((row) => (
                    <option key={`athletes:${row.id}`} value={`athletes:${row.id}`}>
                      {t("groupSharing.squad")} · {row.name}
                    </option>
                  ))}
              </select>
            </label>
            <label>
              Who can see this?
              <select
                value={audienceChoice}
                onChange={(event) => setAudienceChoice(event.target.value)}
              >
                <option value="PUBLIC">Everyone</option>
                {member?.communities.map((row) => (
                  <option key={`audience-community:${row.id}`} value={`HOOMA_COMMUNITY:${row.id}`}>
                    {t("groupSharing.hooma")} · {row.name}
                  </option>
                ))}
                {member?.athletesCommunities.map((row) => (
                  <option
                    key={`audience-athletes:${row.id}`}
                    value={`ATHLETES_COMMUNITY:${row.id}`}
                  >
                    {t("groupSharing.squad")} · {row.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Category
              <select
                value={type}
                onChange={(event) => chooseType(event.target.value as "SPORT" | "COMMUNITY")}
              >
                <option value="SPORT">Sport</option>
                <option value="COMMUNITY">Community</option>
              </select>
            </label>
            {type === "SPORT" ? (
              <label>
                Sport
                <select
                  value={sport}
                  onChange={(event) => {
                    setSport(event.target.value);
                    setSubcategory("");
                    setNeed("");
                  }}
                >
                  {taxonomy.sports.map((entry) => (
                    <option key={entry.sport} value={entry.sport}>
                      {entry.label}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
            <label>
              Item category
              <select
                required
                value={subcategory}
                onChange={(event) => {
                  setSubcategory(event.target.value);
                  setNeed("");
                }}
              >
                <option value="">Choose a category</option>
                {groups
                  .filter((entry) => entry.needs.some((row) => row.kind === "PRODUCT"))
                  .map((entry) => (
                    <option key={entry.id} value={entry.id}>
                      {entry.label}
                    </option>
                  ))}
              </select>
            </label>
            <label>
              Item type
              <select required value={need} onChange={(event) => setNeed(event.target.value)}>
                <option value="">Choose an item</option>
                {needs.map((entry) => (
                  <option key={entry.id} value={entry.id}>
                    {entry.label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Title
              <input
                required
                minLength={3}
                maxLength={120}
                value={title}
                onChange={(event) => setTitle(event.target.value)}
              />
            </label>
            <label>
              Description
              <textarea
                required
                minLength={10}
                maxLength={1200}
                value={description}
                onChange={(event) => setDescription(event.target.value)}
              />
            </label>
            <label>
              Quantity
              <input
                type="number"
                min={1}
                max={1000}
                value={quantity}
                onChange={(event) => setQuantity(Number(event.target.value))}
              />
            </label>
            <label>
              Size or label
              <input
                maxLength={40}
                value={sizeLabel}
                onChange={(event) => setSizeLabel(event.target.value)}
              />
            </label>
            <label>
              Condition
              <select
                value={condition}
                onChange={(event) => setCondition(event.target.value as typeof condition)}
              >
                <option value="NEW">New</option>
                <option value="LIKE_NEW">Like new</option>
                <option value="GOOD">Good</option>
                <option value="FAIR">Fair</option>
              </select>
            </label>
            <label>
              City or area
              <input
                maxLength={100}
                value={city}
                onChange={(event) => setCity(event.target.value)}
              />
            </label>
            <label>
              Exact pickup address{" "}
              <span className="muted">(private; shown only to you and an accepted claimant)</span>
              <input
                maxLength={240}
                value={address}
                onChange={(event) => setAddress(event.target.value)}
              />
            </label>
            <label>
              Photos <span className="muted">(up to four; first photo is the cover)</span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                multiple
                onChange={(event) => setPhotos(Array.from(event.target.files ?? []).slice(0, 4))}
              />
            </label>
            {photos.length > 0 ? (
              <p>
                {photos.length} photo{photos.length === 1 ? "" : "s"} selected
              </p>
            ) : null}
            <button
              className="help-action hooma-outline-control hooma-action hooma-outline-control--primary"
              disabled={busy || !subcategory || !need}
            >
              {busy ? "Publishing…" : "Publish free offer"}
            </button>
          </form>
        </div>
      ) : null}
      <div className="hooma-lane--content donations-filters" aria-label="Filter Donations">
        <label>
          Search items
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search free items"
          />
        </label>
        <label>
          Type
          <select
            value={filterType}
            onChange={(event) => {
              setFilterType(event.target.value as typeof filterType);
              setFilterSport("");
              setFilterCategory("");
              setFilterNeed("");
            }}
          >
            <option value="">Sport and Community</option>
            <option value="SPORT">Sport</option>
            <option value="COMMUNITY">Community</option>
          </select>
        </label>
        {filterType === "SPORT" ? (
          <label>
            Sport
            <select value={filterSport} onChange={(event) => setFilterSport(event.target.value)}>
              <option value="">All sports</option>
              {taxonomy?.sports.map((entry) => (
                <option key={entry.sport} value={entry.sport}>
                  {entry.label}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        {filterType === "COMMUNITY" || (filterType === "SPORT" && filterSport) ? (
          <>
            <label>
              Item category
              <select
                value={filterCategory}
                onChange={(event) => {
                  setFilterCategory(event.target.value);
                  setFilterNeed("");
                }}
              >
                <option value="">All item categories</option>
                {filterGroups
                  .filter((entry) => entry.needs.some((row) => row.kind === "PRODUCT"))
                  .map((entry) => (
                    <option key={entry.id} value={entry.id}>
                      {entry.label}
                    </option>
                  ))}
              </select>
            </label>
            <label>
              Item type
              <select value={filterNeed} onChange={(event) => setFilterNeed(event.target.value)}>
                <option value="">All item types</option>
                {filterNeeds.map((entry) => (
                  <option key={entry.id} value={entry.id}>
                    {entry.label}
                  </option>
                ))}
              </select>
            </label>
          </>
        ) : null}
        <label>
          City
          <input
            value={filterCity}
            onChange={(event) => setFilterCity(event.target.value)}
            placeholder="Any city"
          />
        </label>
      </div>
      <div className="hooma-lane--content donations-grid" aria-live="polite">
        {loading ? (
          <p>Loading Donations…</p>
        ) : items.length ? (
          items.map((item) => (
            <article className="panel donation-card" key={item.id}>
              <DonationIcon className="requests-empty__icon" />
              <span className="eyebrow">{item.taxonomy?.need.label ?? "FREE ITEM"}</span>
              <h2>
                <a href={`/requests/donations/${encodeURIComponent(item.id)}`}>{item.title}</a>
              </h2>
              <p>{item.description}</p>
              <dl>
                <div>
                  <dt>Condition</dt>
                  <dd>{item.condition.replaceAll("_", " ")}</dd>
                </div>
                <div>
                  <dt>Available</dt>
                  <dd>{item.availableQuantity}</dd>
                </div>
                <div>
                  <dt>Location</dt>
                  <dd>{[item.houma, item.city].filter(Boolean).join(", ") || "Ask donor"}</dd>
                </div>
              </dl>
              <a
                className="help-action hooma-outline-control hooma-action"
                href={`/requests/donations/${encodeURIComponent(item.id)}`}
              >
                View details
              </a>
            </article>
          ))
        ) : (
          <section className="requests-empty panel">
            <DonationIcon className="requests-empty__icon" />
            <span className="eyebrow">DONATIONS</span>
            <h2>No free items available yet.</h2>
            <p className="muted">Check back soon or offer a useful item to your community.</p>
          </section>
        )}
      </div>
      {nextCursor ? (
        <div className="hooma-lane--content">
          <button
            className="help-action hooma-outline-control hooma-action"
            disabled={loading}
            onClick={() => void loadMore()}
          >
            {loading ? "Loading…" : "Load more"}
          </button>
        </div>
      ) : null}
    </section>
  );
}
