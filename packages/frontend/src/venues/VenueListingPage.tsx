import {
  VENUE_ACTIVITY_CATALOG,
  allowedVenueSafetyFlags,
  VENUE_SAFETY_FLAGS,
  venueListingInputSchema,
  venueSaleUnits,
  type VenueActivityDefinition,
  type VenueKind,
  type VenueListing,
  type VenueListingInput,
  type VenuePlace,
} from "@hooma/contracts/venues";
import {
  BookOpen,
  CircleCheck,
  Coins,
  Grid2X2,
  House,
  ShieldCheck,
  Tag,
  Wallet,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { useIdentityScope } from "../identity-scope";
import { clearListingDraft, readListingDraft, writeListingDraft } from "./listing-draft-storage";
import { useNavigate, useParams } from "react-router-dom";
import { VenueStep, VenueGuide } from "./VenueGuide";
import { detectDeviceTimezone } from "../time/device-timezone";
import { useVenuesApi } from "./api";
import { useListingPlaceQuestions, useListingActivityQuestions } from "./ListingIdentityQuestions";
import { ListingCapabilities, listingCapabilities } from "./ListingCapabilities";
import { ListingPrices, newOption, newResource } from "./ListingOfferEditor";
import { useListingClassQuestions } from "./ListingClassQuestions";
import { useListingSportQuestions } from "./ListingSportQuestions";
import { useListingOfferQuestions } from "./ListingOfferQuestions";
import { useListingExtraQuestions } from "./ListingExtraQuestions";
import { ListingSafety } from "./ListingSafety";
import { ListingResources } from "./ListingResources";
import { defaultVenueSchedule, useListingCalendarQuestions } from "./ListingCalendarQuestions";
import { listingActivity } from "./venue-catalogue";
import { venueOwnerPath, venuesPath } from "./venue-paths";
import { venueError, venueMoney } from "./venue-presentation";
import { useVenueRead } from "./use-venue-read";
import { useVenuesText } from "./use-venues-text";
import { VenueFeedback, VenueFrame, useVenueSharedText } from "./VenueFrame";
import { PLACE_VENUE_OWNER_IMAGE_LIMIT } from "@hooma/contracts/places";
import { useVenuePlaceQuestions } from "../places/use-venue-place-questions";
import { useVenuePlaceWriter } from "../places/use-venue-place-writer";

const independent: NonNullable<VenueListingInput["standaloneLocation"]> = { timezone: "" };

function initialDraft(kind: VenueKind): VenueListingInput {
  const resource = newResource(kind);
  return {
    kind,
    placeId: null,
    title: "",
    description: "",
    activityId: "",
    attributes: {},
    amenities: [],
    resources: [resource],
    options: [newOption(kind, resource)],
    schedules: defaultVenueSchedule(resource.id),
    blackoutDates: [],
    extras: [],
    currency: "",
    paymentMethods: [],
    instructions: "",
    published: true,
  };
}

function ListingFlow({
  listing,
  account,
}: {
  readonly listing?: VenueListing | undefined;
  readonly account?: string | undefined;
}) {
  const { t, catalogue, language } = useVenuesText();
  const api = useVenuesApi();
  const navigate = useNavigate();
  const [restored] = useState(() => (account ? readListingDraft(account) : undefined));
  // One key per new listing, so sending it twice creates it once.
  const [creationKey] = useState(() => restored?.creationKey ?? crypto.randomUUID());
  const [draft, setDraft] = useState<VenueListingInput>(() =>
    listing
      ? venueListingInputSchema.strip().parse(listing)
      : (restored?.draft ?? initialDraft("RENTAL")),
  );
  const start = listing ? "activity" : (restored?.step ?? "kind");
  const [step, setStep] = useState<string>(start);
  const [requestedStep, setRequestedStep] = useState<string>();
  const [placeMode, setPlaceMode] = useState<"existing" | "independent" | "new" | undefined>(
    restored?.placeMode ??
      (draft.placeId ? "existing" : draft.delivery ? "independent" : undefined),
  );
  const [validationStep, setValidationStep] = useState<string>();
  const [chosenPlace, setChosenPlace] = useState<VenuePlace | undefined>(
    listing?.place ?? restored?.chosenPlace,
  );
  const [pending, setPending] = useState(false);
  const [customGym, setCustomGym] = useState(Boolean(draft.attributes["custom-gym-program"]));
  const [sharedResourceIds, setSharedResourceIds] = useState<readonly string[]>([]);
  const [error, setError] = useState("");
  const inFlight = useRef(false);
  const activity = VENUE_ACTIVITY_CATALOG.find(({ id }) => id === draft.activityId);
  const newPlace = useVenuePlaceQuestions(
    step,
    PLACE_VENUE_OWNER_IMAGE_LIMIT,
    undefined,
    undefined,
    restored?.place,
  );
  const published = useRef(false);
  useEffect(() => {
    if (!account || published.current || step === "kind") return;
    const place = newPlace.answers;
    writeListingDraft(account, { draft, placeMode, chosenPlace, step, creationKey, place });
  });
  const placeWriter = useVenuePlaceWriter();
  const addingNewPlace = placeMode === "new" && !listing;
  const detectedTimezone = detectDeviceTimezone();
  const standalone =
    draft.standaloneLocation ??
    (detectedTimezone.kind === "detected"
      ? { ...independent, timezone: detectedTimezone.timezone }
      : independent);
  const isIndependent = draft.kind === "CLASS" && placeMode === "independent";
  const selectedFields = new Set(listingCapabilities(draft, activity).map(({ id }) => id));

  function update(patch: Partial<VenueListingInput>) {
    setDraft((previous) => {
      const next = { ...previous, ...patch };
      const definition = VENUE_ACTIVITY_CATALOG.find(({ id }) => id === next.activityId);
      const units = venueSaleUnits(next.kind, definition, next.attributes["class-format"]);
      if (next.activityId) {
        next.options = next.resources.flatMap((resource) => {
          const valid = next.options.filter(
            (option) =>
              option.resourceId === resource.id &&
              units.some((unit) => unit === option.catalogueUnit),
          );
          return valid.length ? valid : [newOption(next.kind, resource, units[0])];
        });
      }
      if (
        next.kind === "CLASS" &&
        ["Recurring weekly", "One-off event"].includes(String(next.attributes["schedule-type"]))
      ) {
        next.options = next.resources.flatMap((resource) => {
          const first = next.options.find((option) => option.resourceId === resource.id);
          return first ? [{ ...first, maxUnits: 1 }] : [];
        });
      }
      const days = next.attributes["camp-days"];
      if (typeof days === "number") {
        next.options = next.options.map((option) =>
          option.catalogueUnit === "MULTI_DAY"
            ? { ...option, durationMinutes: days * 1440 }
            : option,
        );
      }
      return next;
    });
    setError("");
    setValidationStep(undefined);
  }

  function chooseKind(kind: VenueKind) {
    if (draft.kind === kind) return;
    setCustomGym(false);
    setChosenPlace(undefined);
    update({
      ...initialDraft(kind),
      title: draft.title,
      description: draft.description,
      currency: draft.currency,
      paymentMethods: draft.paymentMethods,
      activityId: "",
      customActivity: undefined,
      customCategory: undefined,
      delivery: undefined,
      safety: undefined,
      attributes: {},
      placeId: null,
      standaloneLocation: undefined,
    });
  }

  function selectActivity(value: string, definition?: VenueActivityDefinition) {
    if (value === draft.activityId) return;
    setCustomGym(false);
    update({
      activityId: value,
      customCategory: undefined,
      customActivity: undefined,
      title: "",
      description: "",
      safety: undefined,
      attributes: {},
      extras: [],
      amenities: [],
      options: draft.resources.map((resource) =>
        newOption(draft.kind, resource, definition?.saleUnits[0]),
      ),
    });
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (step !== "review" || inFlight.current) return;
    if (!draft.placeId && !isIndependent && !addingNewPlace) {
      setError(t("noPlaces"));
      setValidationStep("place");
      return;
    }
    if (!draft.paymentMethods.length) {
      setError(t("choosePayment"));
      setValidationStep("payment");
      return;
    }
    const attributes = Object.fromEntries(
      Object.entries(draft.attributes).filter(
        ([key]) =>
          selectedFields.has(key) ||
          key === "weather-dependent" ||
          (["Recurring weekly", "One-off event"].includes(
            String(draft.attributes["schedule-type"]),
          ) &&
            ["class-start-date", "class-start-time"].includes(key)) ||
          key === "gym-programs" ||
          key === "custom-gym-program" ||
          key === "custom-gym-program-description" ||
          (draft.activityId === "custom" && key === "custom-description"),
      ),
    );
    const placeInput = addingNewPlace ? newPlace.submission() : undefined;
    if (placeInput && "error" in placeInput) {
      setError(placeInput.error ?? t("invalid"));
      setValidationStep(placeInput.step);
      return;
    }
    const checked = venueListingInputSchema.safeParse({
      ...draft,
      resources: draft.resources.map((resource) => ({
        ...resource,
        name: resource.name.trim() || draft.title.trim(),
      })),
      ...(addingNewPlace ? { published: false } : {}),
      attributes,
      standaloneLocation: isIndependent ? standalone : undefined,
      delivery: isIndependent ? draft.delivery : undefined,
    });
    if (!checked.success) {
      const field = checked.error.issues[0]?.path[0];
      const attribute = checked.error.issues[0]?.path[1];
      const errors: Record<string, string> = {
        title: "title",
        description: "description",
        activityId: "activity",
        customActivity: "activity",
        attributes: typeof attribute === "string" ? "feature-" + attribute : "capabilities",
        standaloneLocation: "place",
        placeId: "place",
        resources: "resources",
        schedules: "days-" + draft.resources[0]?.id,
        blackoutDates: "closures",
        options: "unit-" + draft.resources[0]?.id,
        currency: "currency",
        extras: "extras",
        safety: "safety-flags",
        instructions: "extras",
      };
      setValidationStep(errors[String(field)] ?? "review");
      setError(
        field === "standaloneLocation"
          ? t("invalidTimeZone")
          : checked.error.issues[0]?.message || t("invalid"),
      );
      return;
    }
    inFlight.current = true;
    setPending(true);
    setError("");
    try {
      if (listing)
        await api.update(listing.id, { revision: listing.revision, listing: checked.data });
      else {
        // The review is the first write. Save the physical Place through Places, complete
        // its gallery, then save the full listing as a private draft awaiting approval.
        const physical =
          placeInput && "value" in placeInput && placeInput.value
            ? await placeWriter.submit(placeInput.value)
            : undefined;
        await api.create({
          ...checked.data,
          creationKey,
          ...(physical ? { placeId: physical.place.id } : {}),
        });
      }
      published.current = true;
      if (account) clearListingDraft(account);
      navigate(venueOwnerPath, { state: addingNewPlace ? { newPlaceDraft: true } : undefined });
    } catch (reason) {
      setError(venueError(reason, t, "saveError"));
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  }

  const placeQuestions = useListingPlaceQuestions({
    draft,
    listing,
    chosenPlace,
    step,
    chooseKind,
    setPlaceMode,
    placeMode,
    isIndependent,
    standalone,
    setRequestedStep,
    update,
    setChosenPlace,
    newPlaceQuestions: newPlace.questions,
  });
  const activityQuestions = useListingActivityQuestions({
    draft,
    activity,
    selectActivity,
    customGym,
    setCustomGym,
    update,
  });
  const scheduleQuestions = useListingCalendarQuestions(draft, update);
  const offerQuestions = useListingOfferQuestions(
    draft,
    activity,
    update,
    sharedResourceIds,
    Boolean(listing),
  );
  const extraQuestions = useListingExtraQuestions(draft, activity, update, Boolean(listing));
  const sportQuestions = useListingSportQuestions(draft, activity, update);
  const classQuestions = useListingClassQuestions(draft, update);

  return (
    <div className="hooma-lane--content">
      <form className="venues-flow" onSubmit={(event) => void save(event)}>
        <VenueGuide
          initialStep={start}
          reviewAnswers
          requestedStep={requestedStep}
          presentation={{
            title: t(listing ? "edit" : "add"),
            closeLabel: t("closeFlow"),
            sections: [
              t("sectionPlace"),
              t("sectionOperating"),
              t("sectionSafety"),
              t("sectionOffer"),
            ],
          }}
          publish={{ label: t(listing ? "saveListing" : "publish"), pending }}
          onStepChange={(id) => {
            setStep(id);
            setRequestedStep(undefined);
          }}
          onExit={() => {
            published.current = true;
            if (account) clearListingDraft(account);
            navigate(listing ? venueOwnerPath : venuesPath);
          }}
          errorStep={validationStep}
          alert={error || (newPlace.reselectPhotos ? t("photosReselect") : "")}
        >
          {placeQuestions}
          {activityQuestions}
          <VenueStep
            id="currency"
            contextIcon={<Coins size={19} />}
            answer={draft.currency}
            title={t("currencyQuestion")}
            section={t("sectionOperating")}
          >
            <ListingPrices draft={draft} update={update} part="currency" />
          </VenueStep>
          {!addingNewPlace && !isIndependent ? (
            <VenueStep
              id="resources"
              contextIcon={<Grid2X2 size={19} />}
              answer={draft.resources.map((resource) => resource.name).join(" · ")}
              title={t("resourcesTitle")}
              section={t("sectionOperating")}
            >
              <ListingResources
                draft={draft}
                update={update}
                editingListingId={listing?.id}
                onSharedResources={setSharedResourceIds}
              />
            </VenueStep>
          ) : null}
          {scheduleQuestions}
          <VenueStep
            id="payment"
            contextIcon={<Wallet size={19} />}
            answer={draft.paymentMethods.map((method) => t(method)).join(" · ")}
            title={t("paymentQuestion")}
            section={t("sectionOperating")}
          >
            <ListingPrices draft={draft} update={update} part="payment" />
          </VenueStep>
          <VenueStep
            id="capabilities"
            contextIcon={<House size={19} />}
            answer={draft.amenities.map(catalogue).join(" · ")}
            title={t("amenitiesQuestion")}
            section={t("sectionOperating")}
          >
            <ListingCapabilities
              draft={draft}
              activity={activity}
              update={update}
              part="amenities"
            />
          </VenueStep>
          {allowedVenueSafetyFlags(draft).length ? (
            <VenueStep
              id="safety-flags"
              contextIcon={<ShieldCheck size={19} />}
              answer={
                draft.safety?.flags
                  .map((flag) => catalogue(VENUE_SAFETY_FLAGS[flag]))
                  .join(" · ") ?? ""
              }
              title={t("safetyOptionsQuestion", { activity: listingActivity(draft, catalogue) })}
              section={t("sectionSafety")}
            >
              <ListingSafety draft={draft} update={update} part="flags" />
            </VenueStep>
          ) : null}
          <VenueStep
            id="minimum-age"
            contextIcon={<ShieldCheck size={19} />}
            actionLabel={draft.safety?.minimumAge === undefined ? t("skip") : t("next")}
            answer={draft.safety?.minimumAge?.toString() ?? ""}
            title={t("minimumAgeQuestion")}
            section={t("sectionSafety")}
          >
            <ListingSafety draft={draft} update={update} part="age" />
          </VenueStep>
          <VenueStep
            id="safety-instructions"
            contextIcon={<ShieldCheck size={19} />}
            actionLabel={draft.safety?.instructions ? t("next") : t("skip")}
            answer={draft.safety?.instructions ?? ""}
            title={t("safetyQuestion")}
            section={t("sectionSafety")}
          >
            <ListingSafety draft={draft} update={update} part="instructions" />
          </VenueStep>
          {sportQuestions.leading}
          {offerQuestions}
          {sportQuestions.questions}
          {classQuestions}
          {extraQuestions}
          <VenueStep
            id="title"
            contextIcon={<Tag size={19} />}
            answer={draft.title}
            title={t("listingTitleQuestion")}
            section={t("sectionOffer")}
          >
            <label className="venue-prototype-field">
              <input
                aria-label={t("listingName")}
                required
                maxLength={160}
                value={draft.title}
                onChange={(event) => update({ title: event.currentTarget.value })}
              />
            </label>
          </VenueStep>
          <VenueStep
            id="description"
            contextIcon={<BookOpen size={19} />}
            answer={draft.description}
            title={t("listingDescriptionQuestion")}
            section={t("sectionOffer")}
            actionLabel={draft.description ? t("next") : t("skip")}
          >
            <label className="venue-prototype-field">
              <textarea
                aria-label={t("description")}
                rows={4}
                maxLength={3000}
                value={draft.description}
                onChange={(event) => update({ description: event.currentTarget.value })}
              />
            </label>
          </VenueStep>
          <VenueStep
            id="review"
            contextIcon={<CircleCheck size={19} />}
            title={t("readyPublishQuestion")}
            section={t("sectionOffer")}
          >
            <div className="venues-fields">
              <strong dir="auto">{draft.title}</strong>
              <p dir="auto">
                {listingActivity(draft, catalogue)} ·{" "}
                {addingNewPlace
                  ? newPlace.name
                  : draft.placeId
                    ? (chosenPlace?.name ?? t("existingPlace"))
                    : t("independent")}
              </p>
              {draft.currency ? (
                <ul>
                  {draft.options.map((option) => (
                    <li key={option.id}>
                      {option.name} · {venueMoney(option.priceMinor, draft.currency, language)}
                    </li>
                  ))}
                </ul>
              ) : null}
              {addingNewPlace ? (
                <>
                  <p className="venue-prototype-note">{t("placeReviewNote")}</p>
                  <label className="venues-check">
                    <input type="checkbox" required />
                    {t("placeOwnerConfirm")}
                  </label>
                </>
              ) : (
                <label className="venues-check">
                  <input
                    type="checkbox"
                    checked={draft.published}
                    onChange={(event) => update({ published: event.currentTarget.checked })}
                  />
                  {t("visibleListing")}
                </label>
              )}
            </div>
          </VenueStep>
        </VenueGuide>
      </form>
    </div>
  );
}

export function VenueListingPage() {
  useVenueSharedText("play", "profile", "places");
  const { listingId } = useParams();
  const { t } = useVenuesText();
  const api = useVenuesApi();
  const account = useIdentityScope();
  const read = useCallback(
    (signal: AbortSignal) => api.manage(listingId ?? "", signal),
    [api, listingId],
  );
  const { value, loading, error, retry } = useVenueRead(listingId ? read : null);
  if (!listingId)
    return <ListingFlow key={`new:${account ?? ""}`} account={account ?? undefined} />;
  if (value) return <ListingFlow key={listingId} listing={value} />;
  return (
    <VenueFrame title={t("edit")} backTo={venueOwnerPath}>
      <VenueFeedback
        loading={loading}
        error={error ? venueError(error, t, "readError") : undefined}
        retry={retry}
      />
    </VenueFrame>
  );
}
