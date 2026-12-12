import { useEffect, useMemo, useState } from "react";
import { ATHLETES_SPORTS, type AthletesSport } from "@hooma/contracts/athletes";
import {
  GEAR_UP_PRODUCT_CATEGORIES,
  GEAR_UP_PRODUCT_CATEGORY_LABELS,
  gearUpShopSuggestionSchema,
  type GearUpOfferType,
  type GearUpPaymentMethod,
  type GearUpProductCategory,
  type GearUpShopSuggestionResult,
} from "@hooma/contracts/gear-up";
import type { PlaceSubmissionOrigin } from "@hooma/contracts/places";
import { AthletesHubTabs } from "../athletes/AthletesHubTabs";
import { sportLabel } from "../athletes/sports";
import { useHoomaFrontend } from "../context";
import { PlaceForm } from "../places/PlaceForm";
import { createGearUpApi } from "./api";
import { GearUpSubmissions } from "./GearUpSubmissions";

type PlaceFormProps = Parameters<typeof PlaceForm>[0];
type PlaceFormInput = Parameters<PlaceFormProps["onSubmit"]>[0];
type AccountState = "loading" | "signed-in" | "signed-out";

const OWNER_NOTE =
  "Choose By Owner only when you own or manage this Store. Verification remains separate from submission.";
const FANHUB_NOTE =
  "FanHub lets a registered HOOMA member suggest a Store for the community without gaining ownership or management authority.";
const REVIEW_NOTE =
  "App Admin review remains required for Gear Up publication. If you submitted By Owner, verified ownership remains separate and is not granted by this Store submission.";

const OFFER_OPTIONS: readonly { value: GearUpOfferType; label: string }[] = [
  { value: "SPORTSWEAR", label: "Sportswear" },
  { value: "GEAR", label: "Gear" },
];

function toggleValue<T extends string>(values: readonly T[], value: T): T[] {
  if (values.includes(value)) return values.filter((item) => item !== value);
  return [...values, value];
}

function chipClass(active: boolean): string {
  return active ? "gear-up-chip is-active" : "gear-up-chip";
}

function sourceTabClass(active: boolean): string {
  return active ? "place-source-tab is-active" : "place-source-tab";
}

function categoryLabel(category: GearUpProductCategory): string {
  return GEAR_UP_PRODUCT_CATEGORY_LABELS[category];
}

export function AddGearUpShopPage() {
  const frontend = useHoomaFrontend();
  const api = frontend.api;
  const transport = frontend.transport;
  const protectedError = frontend.protectedError;
  const authenticationHref = frontend.authenticationHref;
  const gearUpApi = useMemo(() => createGearUpApi(transport), [transport]);
  const [accountState, setAccountState] = useState<AccountState>("loading");
  const [accountError, setAccountError] = useState("");
  const [origin, setOrigin] = useState<PlaceSubmissionOrigin>("OWNER");
  const [offerTypes, setOfferTypes] = useState<GearUpOfferType[]>([]);
  const [sports, setSports] = useState<AthletesSport[]>([]);
  const [categories, setCategories] = useState<GearUpProductCategory[]>([]);
  const [paymentMethods, setPaymentMethods] = useState<GearUpPaymentMethod[]>([]);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<GearUpShopSuggestionResult | null>(null);

  useEffect(() => {
    let active = true;
    void api.identity
      .meOptional()
      .then((current) => {
        if (active) setAccountState(current ? "signed-in" : "signed-out");
      })
      .catch((reason) => {
        if (!active) return;
        const message = protectedError(reason, "Unable to verify your HOOMA account");
        setAccountError(message);
        setAccountState("signed-out");
      });
    return () => {
      active = false;
    };
  }, [api, protectedError]);

  function toggleOffer(value: GearUpOfferType) {
    setOfferTypes((current) => toggleValue(current, value));
  }

  function toggleSport(value: AthletesSport) {
    setSports((current) => toggleValue(current, value));
  }

  function toggleCategory(value: GearUpProductCategory) {
    setCategories((current) => toggleValue(current, value));
  }

  function togglePayment(value: GearUpPaymentMethod) {
    setPaymentMethods((current) => toggleValue(current, value));
  }

  async function submit(input: PlaceFormInput) {
    const parsed = gearUpShopSuggestionSchema.safeParse({
      place: {
        name: input.name,
        address: input.address,
        city: input.city,
        houma: input.houma,
        latitude: input.latitude,
        longitude: input.longitude,
        phone: input.phone,
        websiteUrl: input.websiteUrl,
        imageUrl: input.imageUrl,
        imageUrls: input.imageUrls,
        description: input.description,
        category: input.category,
        email: input.email,
        menuItems: input.menuItems,
        submissionOrigin: origin,
      },
      shop: {
        offerTypes,
        sports,
        categories,
        paymentMethods,
      },
    });

    if (!parsed.success) {
      const message = parsed.error.issues[0]?.message ?? "Check the Store details and try again.";
      setError(message);
      return;
    }

    setPending(true);
    setError("");
    try {
      setResult(await gearUpApi.suggestShop(parsed.data));
    } catch (reason) {
      setError(protectedError(reason, "Unable to submit Gear Up Store"));
    } finally {
      setPending(false);
    }
  }

  if (accountState === "loading") {
    return (
      <div className="hooma-lane--content">
        <p className="status">Loading Gear Up Store setup…</p>
      </div>
    );
  }

  if (accountState === "signed-out") {
    const href = authenticationHref("/athletes/gear-up/add-store");
    return (
      <section className="gear-up-page gear-up-add-store">
        <div className="hooma-lane--nav">
          <AthletesHubTabs active="gear-up" />
        </div>
        <div className="hooma-lane--content">
          <section className="gear-up-empty-state">
            <p className="gear-up-hero__eyebrow">ADD STORE</p>
            <h1>Sign in to add a Gear Up Store.</h1>
            <p>An HOOMA account is required before a Store can be submitted for review.</p>
            {href ? (
              <a className="gear-up-add-store-link" href={href}>
                Sign in to continue
              </a>
            ) : null}
            {accountError ? <p className="error">{accountError}</p> : null}
          </section>
        </div>
      </section>
    );
  }

  if (result) {
    const placeId = result.place.id;
    const existing = result.outcome === "EXISTING";
    const shopStatus = result.shopModerationStatus;
    const statusNote =
      shopStatus === "PENDING"
        ? "This Store is waiting for App Admin review. It is not public until approved."
        : shopStatus === "APPROVED"
          ? "This Store is already approved and live in Gear Up."
          : "This Store was not approved. Your submissions show the review note.";

    return (
      <section className="gear-up-page gear-up-add-store">
        <div className="hooma-lane--nav">
          <AthletesHubTabs active="gear-up" />
        </div>
        <div className="hooma-lane--content">
          <section className="gear-up-empty-state">
            <p className="gear-up-hero__eyebrow">{existing ? "EXISTING PLACE" : "SUBMITTED"}</p>
            <h1>{existing ? "No duplicate created" : "Store submitted"}</h1>
            <p>
              {existing
                ? "HOOMA kept the existing canonical Place and attached the Gear Up submission to it."
                : "Your Store was saved for Gear Up."}
            </p>
            <p>{statusNote}</p>
            <p className="muted">{REVIEW_NOTE}</p>
            <a className="gear-up-add-store-link" href="/athletes/gear-up/add-store">
              Your submissions
            </a>
            <a className="gear-up-add-store-link" href="/athletes/gear-up">
              Back to Gear Up
            </a>
            <span className="gear-up-visually-hidden">Store Place ID: {placeId}</span>
          </section>
        </div>
      </section>
    );
  }

  const shopDetails = (
    <section className="hooma-form__section gear-up-add-store__shop-fields">
      <div className="hooma-form__section-heading">
        <span>04</span>
        <div>
          <h2>Gear Up Store details</h2>
          <p>Choose what this Store offers and how customers can pay.</p>
        </div>
      </div>

      <fieldset className="gear-up-filter-group">
        <legend>What does this Store offer?</legend>
        <div className="gear-up-filter-row gear-up-add-store__offers">
          {OFFER_OPTIONS.map((option) => (
            <button
              key={option.value}
              type="button"
              className={chipClass(offerTypes.includes(option.value))}
              aria-pressed={offerTypes.includes(option.value)}
              onClick={() => toggleOffer(option.value)}
            >
              {option.label}
              {offerTypes.includes(option.value) ? <span aria-hidden="true"> ✓</span> : null}
            </button>
          ))}
        </div>
      </fieldset>

      <fieldset className="gear-up-filter-group">
        <legend>Sports</legend>
        <div className="gear-up-filter-rail">
          {ATHLETES_SPORTS.map((sport) => (
            <button
              key={sport}
              type="button"
              className={chipClass(sports.includes(sport))}
              aria-pressed={sports.includes(sport)}
              onClick={() => toggleSport(sport)}
            >
              {sportLabel(sport)}
            </button>
          ))}
        </div>
      </fieldset>

      <fieldset className="gear-up-filter-group">
        <legend>Product categories</legend>
        <div className="gear-up-add-store__category-grid">
          {GEAR_UP_PRODUCT_CATEGORIES.map((category) => (
            <button
              key={category}
              type="button"
              className={chipClass(categories.includes(category))}
              aria-pressed={categories.includes(category)}
              onClick={() => toggleCategory(category)}
            >
              {categoryLabel(category)}
            </button>
          ))}
        </div>
      </fieldset>

      <fieldset className="gear-up-filter-group">
        <legend>Payment you wish to accept</legend>
        <div className="gear-up-filter-row">
          <button
            type="button"
            className={chipClass(paymentMethods.includes("CASH"))}
            aria-pressed={paymentMethods.includes("CASH")}
            onClick={() => togglePayment("CASH")}
          >
            Cash
          </button>
          <button type="button" className="gear-up-chip" disabled aria-disabled="true">
            Crypto
          </button>
          <button
            type="button"
            className={chipClass(paymentMethods.includes("CARD_BY_PHONE"))}
            aria-pressed={paymentMethods.includes("CARD_BY_PHONE")}
            onClick={() => togglePayment("CARD_BY_PHONE")}
          >
            Card by phone
          </button>
        </div>
        <p className="gear-up-add-store__note">
          Crypto stays unavailable until an HOOMA saved wallet can be selected. No raw wallet
          address is collected here.
        </p>
      </fieldset>
    </section>
  );

  return (
    <section className="gear-up-page gear-up-add-store">
      <div className="hooma-lane--nav">
        <AthletesHubTabs active="gear-up" />
      </div>

      <div className="hooma-lane--content">
        <header className="gear-up-hero">
          <h1 className="gear-up-page__title">Add a Gear Up Store</h1>
          <p className="gear-up-hero__description">
            Keep one canonical HOOMA Place while adding the Store details Gear Up needs.
          </p>
        </header>
      </div>

      <div className="hooma-lane--content">
        <GearUpSubmissions />
      </div>

      <div className="hooma-lane--content">
        <section className="gear-up-add-store__source">
          <p className="gear-up-hero__eyebrow">WHO IS ADDING THIS STORE?</p>
          <div
            className="place-source-tabs"
            role="tablist"
            aria-label="Gear Up Store submission source"
          >
            <button
              type="button"
              role="tab"
              aria-selected={origin === "OWNER"}
              className={sourceTabClass(origin === "OWNER")}
              onClick={() => setOrigin("OWNER")}
            >
              By Owner
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={origin === "FANHUB"}
              className={sourceTabClass(origin === "FANHUB")}
              onClick={() => setOrigin("FANHUB")}
            >
              FanHub
            </button>
          </div>
          <p className="gear-up-add-store__note">{origin === "OWNER" ? OWNER_NOTE : FANHUB_NOTE}</p>
        </section>
      </div>

      <div className="hooma-lane--content">
        <PlaceForm
          submitLabel="Submit Store"
          pending={pending}
          showMenu={false}
          extraSection={shopDetails}
          onSubmit={submit}
        />
      </div>
      {error ? (
        <div className="hooma-lane--content">
          <p className="error">{error}</p>
        </div>
      ) : null}
    </section>
  );
}
