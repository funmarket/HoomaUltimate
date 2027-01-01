import { countryCodeSchema } from "@hooma/contracts/countries";
import {
  VENUE_ACTIVITY_CATALOG,
  VENUE_ACTIVITY_CATEGORIES,
  allowedVenueSafetyFlags,
  venueListingInputSchema,
  venueSaleUnits,
  venueSearchTerm,
  type VenueActivityDefinition,
  type VenueKind,
  type VenueListing,
  type VenueListingInput,
} from "@hooma/contracts/venues";
import { CalendarDays, Dumbbell, Ticket, MapPin, Plus, Users, ChevronRight } from "lucide-react";
import { useCallback, useRef, useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { PlayStep, PlayStepFlow } from "../events/PlayStepFlow";
import { VenueCountryField } from "../maps/VenueCountryField";
import { detectDeviceTimezone } from "../time/device-timezone";
import { useVenuesApi } from "./api";
import { ListingCapabilities, listingCapabilities } from "./ListingCapabilities";
import {
  ListingExtras,
  ListingPrices,
  newOption,
  newResource,
  newSchedule,
} from "./ListingOfferEditor";
import { ListingSafety } from "./ListingSafety";
import { ListingResources } from "./ListingResources";
import { ListingSchedules } from "./ListingScheduleEditor";
import { ListingPlacePicker } from "./ListingPlacePicker";
import { listingActivity, venueKinds } from "./venue-catalogue";
import { venueEditPath, venueNewPath, venueOwnerPath, venuesPath } from "./venue-paths";
import { venueError, venueMoney } from "./venue-presentation";
import { useVenueRead } from "./use-venue-read";
import { useVenuesText } from "./use-venues-text";
import { VenueAnswer } from "./VenueAnswer";
import { VenueFeedback, VenueFrame, useVenueSharedText } from "./VenueFrame";

const icons = { RENTAL: Ticket, GYM: Dumbbell, CLASS: CalendarDays };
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
    schedules: [newSchedule(resource.id)],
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
  resumedDraft,
}: {
  readonly listing?: VenueListing | undefined;
  readonly resumedDraft?: VenueListingInput | undefined;
}) {
  const { t, catalogue, language } = useVenuesText();
  const api = useVenuesApi();
  const navigate = useNavigate();
  const [draft, setDraft] = useState<VenueListingInput>(
    () =>
      resumedDraft ??
      (listing ? venueListingInputSchema.strip().parse(listing) : initialDraft("RENTAL")),
  );
  const start =
    resumedDraft?.placeId || listing ? "activity" : resumedDraft ? "place-source" : "kind";
  const [step, setStep] = useState<string>(start);
  const [requestedStep, setRequestedStep] = useState<string>();
  const [placeMode, setPlaceMode] = useState<"existing" | "independent" | undefined>(
    draft.placeId ? "existing" : draft.delivery ? "independent" : undefined,
  );
  const [validationStep, setValidationStep] = useState<string>();
  const [search, setSearch] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const inFlight = useRef(false);
  const activity = VENUE_ACTIVITY_CATALOG.find(({ id }) => id === draft.activityId);
  const [group, setGroup] = useState<string>(activity?.category ?? draft.customCategory ?? "");
  const capabilityFields = listingCapabilities(draft, activity);
  const safetyFields = capabilityFields.filter(({ id }) =>
    [
      "ability-and-age-groups",
      "age-bands",
      "access",
      "accessibility-adaptations",
      "facility-access",
      "lift-access",
      "protective-equipment-supplied",
      "protective-gear-supplied",
      "wheelchair-access",
    ].includes(id),
  );
  const detailFields = capabilityFields.filter((field) => !safetyFields.includes(field));
  const returnTo = listing ? venueEditPath(listing.id) : venueNewPath;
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
        const valid = next.options.filter(({ catalogueUnit }) =>
          units.some((unit) => unit === catalogueUnit),
        );
        const [resource] = next.resources;
        if (valid.length !== next.options.length) {
          next.options =
            valid.length || !resource ? valid : [newOption(next.kind, resource, units[0])];
        }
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
    setGroup("");
    setSearch("");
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
    update({
      activityId: value,
      customCategory: value === "custom" ? group || undefined : undefined,
      customActivity: undefined,
      safety: undefined,
      attributes: {},
      extras: [],
      amenities: [],
      options: draft.resources.map((resource) =>
        newOption(draft.kind, resource, definition?.saleUnits[0]),
      ),
    });
  }

  function fillTimezone() {
    const result = detectDeviceTimezone();
    if (result.kind === "detected")
      update({ standaloneLocation: { ...standalone, timezone: result.timezone } });
    else setError(t("locationFailed"));
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (step !== "review" || inFlight.current) return;
    if (!draft.placeId && !isIndependent) {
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
          key === "gym-programs" ||
          key === "custom-gym-program" ||
          (draft.activityId === "custom" && key === "custom-description"),
      ),
    );
    const checked = venueListingInputSchema.safeParse({
      ...draft,
      attributes,
      standaloneLocation: isIndependent ? standalone : undefined,
      delivery: isIndependent ? draft.delivery : undefined,
    });
    if (!checked.success) {
      const field = checked.error.issues[0]?.path[0];
      const attribute = checked.error.issues[0]?.path[1];
      const errors: Record<string, string> = {
        title: "description",
        description: "description",
        activityId: "activity",
        customActivity: "activity",
        attributes: typeof attribute === "string" ? "feature-" + attribute : "capabilities",
        standaloneLocation: "place",
        placeId: "place",
        resources: "resources",
        schedules: "schedule",
        blackoutDates: "closures",
        options: "offers",
        currency: "currency",
        extras: "extras",
        safety: "safety-flags",
        instructions: "extras",
      };
      setValidationStep(errors[String(field)] ?? "review");
      setError(t(field === "standaloneLocation" ? "invalidTimeZone" : "invalid"));
      return;
    }
    inFlight.current = true;
    setPending(true);
    setError("");
    try {
      if (listing)
        await api.update(listing.id, { revision: listing.revision, listing: checked.data });
      else await api.create(checked.data);
      navigate(venueOwnerPath);
    } catch (reason) {
      setError(venueError(reason, t, "saveError"));
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  }

  const options = VENUE_ACTIVITY_CATALOG.filter(
    (item) => item.kind === draft.kind && !item.gymProgramOnly,
  );
  const visible = options.filter((item) => {
    const query = venueSearchTerm(search);
    return (
      (!group || item.category === group) &&
      ([item.label, catalogue(item.label), ...(item.aliases ?? [])].some((label) =>
        venueSearchTerm(label).includes(query),
      ) ||
        item.id === draft.activityId)
    );
  });

  return (
    <div className="hooma-lane--content">
      <form className="venues-flow play-form" onSubmit={(event) => void save(event)}>
        <PlayStepFlow
          initialStep={start}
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
          onExit={() => navigate(listing ? venueOwnerPath : venuesPath)}
          errorStep={validationStep}
          alert={error}
        >
          <PlayStep id="kind" title={t("whatListing")} immediate>
            <div className="venues-answer-list">
              {venueKinds.map((kind) => {
                const Icon = icons[kind];
                const [label, description] =
                  kind === "RENTAL"
                    ? (["rentChoice", "rentChoiceNote"] as const)
                    : kind === "GYM"
                      ? (["gymChoice", "gymChoiceNote"] as const)
                      : (["classChoice", "classChoiceNote"] as const);
                return (
                  <VenueAnswer
                    key={kind}
                    icon={<Icon size={23} aria-hidden="true" />}
                    description={t(description)}
                    navigate
                    onClick={() => {
                      chooseKind(kind);
                      if (kind !== draft.kind) setPlaceMode(undefined);
                      setRequestedStep("place-source");
                    }}
                  >
                    {t(label)}
                  </VenueAnswer>
                );
              })}
            </div>
          </PlayStep>
          <PlayStep id="place-source" title={t("whereListing")} section={t("sectionPlace")}>
            <div className="venues-answer-list">
              <VenueAnswer
                icon={<MapPin size={22} aria-hidden="true" />}
                selected={placeMode === "existing"}
                onClick={() => {
                  setPlaceMode("existing");
                  update({ delivery: undefined });
                }}
              >
                {t("existingPlace")}
              </VenueAnswer>
              <Link
                to="/places/new"
                state={{ venueReturn: returnTo, venueDraft: draft }}
                className="venues-choice"
              >
                <span className="venues-answer__icon">
                  <Plus size={22} aria-hidden="true" />
                </span>
                <span>{t("createPlace")}</span>
                <ChevronRight size={18} aria-hidden="true" />
              </Link>
              {draft.kind === "CLASS" ? (
                <VenueAnswer
                  icon={<Users size={22} aria-hidden="true" />}
                  selected={isIndependent}
                  onClick={() => {
                    setPlaceMode("independent");
                    update({ placeId: null });
                  }}
                >
                  {t("independent")}
                </VenueAnswer>
              ) : null}
            </div>
            <input
              className="venues-validity"
              tabIndex={-1}
              required
              aria-label={t("whereListing")}
              value={placeMode ?? ""}
              onChange={() => undefined}
            />
          </PlayStep>
          <PlayStep
            id="place"
            title={t(placeMode === "independent" ? "delivery" : "existingPlace")}
            section={t("sectionPlace")}
          >
            {step === "place" && placeMode === "existing" ? (
              <ListingPlacePicker
                key={draft.kind}
                value={draft.placeId}
                initial={listing?.place ?? null}
                kind={draft.kind}
                onChange={(placeId) => update({ placeId })}
              />
            ) : null}
            {!isIndependent ? (
              <input
                className="venues-validity"
                type="text"
                required
                aria-label={t("existingPlace")}
                tabIndex={-1}
                value={draft.placeId ?? ""}
                onChange={() => undefined}
              />
            ) : (
              <div className="venues-fields">
                <label className="hooma-touch-field">
                  {t("delivery")}
                  <select
                    required
                    value={draft.delivery ?? ""}
                    onChange={(event) => {
                      const delivery = event.currentTarget.value;
                      if (
                        delivery === "ONLINE" ||
                        delivery === "CLIENT_LOCATION" ||
                        delivery === "ARRANGED"
                      )
                        update({ delivery });
                    }}
                  >
                    <option value="">{t("choose")}</option>
                    <option value="ONLINE">{t("deliveryOnline")}</option>
                    <option value="CLIENT_LOCATION">{t("deliveryClient")}</option>
                    <option value="ARRANGED">{t("deliveryArranged")}</option>
                  </select>
                </label>
                <label className="hooma-touch-field">
                  {t("city")}
                  <input
                    value={standalone.city ?? ""}
                    maxLength={160}
                    onChange={(event) =>
                      update({
                        standaloneLocation: {
                          ...standalone,
                          city: event.currentTarget.value || undefined,
                        },
                      })
                    }
                  />
                </label>
                <VenueCountryField
                  value={standalone.countryCode ?? ""}
                  className="hooma-touch-field"
                  onChange={(value) =>
                    update({
                      standaloneLocation: {
                        ...standalone,
                        countryCode: countryCodeSchema.safeParse(value).data,
                      },
                    })
                  }
                />
                <label className="hooma-touch-field">
                  {t("timeZone")}
                  <input
                    required
                    value={standalone.timezone}
                    maxLength={100}
                    onChange={(event) =>
                      update({
                        standaloneLocation: { ...standalone, timezone: event.currentTarget.value },
                      })
                    }
                  />
                </label>
                <button type="button" className="hooma-touch-action" onClick={fillTimezone}>
                  {t("deviceZone")}
                </button>
              </div>
            )}
          </PlayStep>
          <PlayStep id="activity" title={t("whichActivity")} section={t("sectionOperating")}>
            <div className="venues-fields">
              <label className="hooma-touch-field">
                {t("findActivity")}
                <input
                  type="search"
                  value={search}
                  onChange={(event) => setSearch(event.currentTarget.value)}
                />
              </label>
              <div className="venues-answer-list">
                {!group && !search.trim() ? (
                  Object.entries(VENUE_ACTIVITY_CATEGORIES)
                    .filter(([id]) => options.some((item) => item.category === id))
                    .map(([id, label]) => (
                      <VenueAnswer
                        key={id}
                        navigate
                        onClick={() => {
                          setGroup(id);
                          setSearch("");
                        }}
                      >
                        {catalogue(label)}
                      </VenueAnswer>
                    ))
                ) : (
                  <>
                    {group ? (
                      <button
                        type="button"
                        className="venues-text-action"
                        onClick={() => {
                          setGroup("");
                          setSearch("");
                        }}
                      >
                        {t("allCategories")}
                      </button>
                    ) : null}
                    {visible.map((item) => (
                      <VenueAnswer
                        key={item.id}
                        selected={draft.activityId === item.id}
                        onClick={() => {
                          setGroup(item.category);
                          selectActivity(item.id, item);
                        }}
                      >
                        {catalogue(item.label)}
                      </VenueAnswer>
                    ))}
                    {group ? (
                      <VenueAnswer
                        selected={draft.activityId === "custom"}
                        onClick={() => selectActivity("custom")}
                      >
                        {t("customActivity")}
                      </VenueAnswer>
                    ) : null}
                  </>
                )}
              </div>
              <input
                className="venues-validity"
                tabIndex={-1}
                required
                aria-label={t("activity")}
                value={draft.activityId}
                onChange={() => undefined}
              />
              {draft.activityId === "custom" ? (
                <>
                  <label className="hooma-touch-field">
                    {t("name")}
                    <input
                      value={draft.customActivity ?? ""}
                      required
                      maxLength={160}
                      onChange={(event) => update({ customActivity: event.currentTarget.value })}
                    />
                  </label>
                  <label className="hooma-touch-field">
                    {t("description")}
                    <input
                      required
                      maxLength={160}
                      value={String(draft.attributes["custom-description"] ?? "")}
                      onChange={(event) =>
                        update({
                          attributes: {
                            ...draft.attributes,
                            "custom-description": event.currentTarget.value,
                          },
                        })
                      }
                    />
                  </label>
                </>
              ) : null}
            </div>
          </PlayStep>
          {draft.kind === "GYM" ? (
            <PlayStep id="programs" title={t("programs")} section={t("sectionOperating")}>
              <ListingCapabilities
                draft={draft}
                activity={activity}
                update={update}
                part="programs"
              />
            </PlayStep>
          ) : null}
          <PlayStep id="currency" title={t("currency")} section={t("sectionOperating")}>
            <ListingPrices draft={draft} activity={activity} update={update} part="currency" />
          </PlayStep>
          <PlayStep id="resources" title={t("resourcesTitle")} section={t("sectionOperating")}>
            <ListingResources draft={draft} update={update} editingListingId={listing?.id} />
          </PlayStep>
          <PlayStep id="schedule" title={t("scheduleTitle")} section={t("sectionOperating")}>
            <ListingSchedules draft={draft} update={update} />
          </PlayStep>
          <PlayStep id="closures" title={t("closures")} section={t("sectionOperating")}>
            <ListingSchedules draft={draft} update={update} part="closures" />
          </PlayStep>
          <PlayStep id="payment" title={t("paymentMethods")} section={t("sectionOperating")}>
            <ListingPrices draft={draft} activity={activity} update={update} part="payment" />
          </PlayStep>
          <PlayStep id="capabilities" title={t("amenities")} section={t("sectionOperating")}>
            <ListingCapabilities
              draft={draft}
              activity={activity}
              update={update}
              part="amenities"
            />
          </PlayStep>
          {allowedVenueSafetyFlags(draft).length ? (
            <PlayStep id="safety-flags" title={t("sectionSafety")} section={t("sectionSafety")}>
              <ListingSafety draft={draft} update={update} part="flags" />
            </PlayStep>
          ) : null}
          <PlayStep id="minimum-age" title={catalogue("Minimum age")} section={t("sectionSafety")}>
            <ListingSafety draft={draft} update={update} part="age" />
          </PlayStep>
          <PlayStep
            id="safety-instructions"
            title={catalogue("Safety & access instructions")}
            section={t("sectionSafety")}
          >
            <ListingSafety draft={draft} update={update} part="instructions" />
          </PlayStep>
          {safetyFields.map((field) => (
            <PlayStep
              key={field.id}
              id={"feature-" + field.id}
              title={catalogue(field.label)}
              section={t("sectionSafety")}
            >
              <ListingCapabilities
                draft={draft}
                activity={activity}
                update={update}
                part={field.id}
              />
            </PlayStep>
          ))}
          {detailFields
            .filter(({ id }) => id === "class-format" || id === "schedule-type")
            .map((field) => (
              <PlayStep
                key={field.id}
                id={"feature-" + field.id}
                title={catalogue(field.label)}
                section={t("sectionOffer")}
              >
                <ListingCapabilities
                  draft={draft}
                  activity={activity}
                  update={update}
                  part={field.id}
                />
              </PlayStep>
            ))}
          <PlayStep id="offers" title={t("offerTitle")} section={t("sectionOffer")}>
            <ListingPrices draft={draft} activity={activity} update={update} />
          </PlayStep>
          {detailFields
            .filter(({ id }) => id !== "class-format" && id !== "schedule-type")
            .map((field) => (
              <PlayStep
                key={field.id}
                id={"feature-" + field.id}
                title={catalogue(field.label)}
                section={t("sectionOffer")}
              >
                <ListingCapabilities
                  draft={draft}
                  activity={activity}
                  update={update}
                  part={field.id}
                />
              </PlayStep>
            ))}
          <PlayStep id="extras" title={t("whichExtras")} section={t("sectionOffer")}>
            <ListingExtras draft={draft} activity={activity} update={update} />
          </PlayStep>
          <PlayStep id="description" title={t("listingCopy")} section={t("sectionOffer")}>
            <div className="venues-fields">
              <label className="hooma-touch-field">
                {t("listingName")}
                <input
                  required
                  maxLength={160}
                  value={draft.title}
                  onChange={(event) => update({ title: event.currentTarget.value })}
                />
              </label>
              <label className="hooma-touch-field">
                {t("description")}
                <textarea
                  rows={4}
                  maxLength={3000}
                  value={draft.description}
                  onChange={(event) => update({ description: event.currentTarget.value })}
                />
              </label>
            </div>
          </PlayStep>
          <PlayStep id="review" title={t("reviewListing")} section={t("sectionOffer")}>
            <div className="venues-fields">
              <strong dir="auto">{draft.title}</strong>
              <p dir="auto">
                {listingActivity(draft, catalogue)} ·{" "}
                {draft.placeId ? t("existingPlace") : t("independent")}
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
              <div className="venues-review__rows">
                {[
                  [
                    "place",
                    t("whereListing"),
                    draft.placeId ? t("existingPlace") : t("independent"),
                  ],
                  ["activity", t("whichActivity"), listingActivity(draft, catalogue)],
                  [
                    "resources",
                    t("resourcesTitle"),
                    draft.resources.map(({ name }) => name).join(", "),
                  ],
                  ["schedule", t("scheduleTitle"), String(draft.schedules.length)],
                  ["offers", t("offerTitle"), draft.options.map(({ name }) => name).join(", ")],
                  [
                    "payment",
                    t("paymentMethods"),
                    draft.paymentMethods.map((method) => t(method)).join(", "),
                  ],
                  ["description", t("listingCopy"), draft.description],
                ].map(([id, label, value]) => (
                  <button
                    key={id}
                    type="button"
                    className="venues-review__row"
                    onClick={() => setRequestedStep(id)}
                  >
                    <span>
                      <small>{label}</small>
                      <strong dir="auto">{value || "—"}</strong>
                    </span>
                    <ChevronRight size={18} aria-hidden="true" />
                  </button>
                ))}
              </div>
              <label className="venues-check">
                <input
                  type="checkbox"
                  checked={draft.published}
                  onChange={(event) => update({ published: event.currentTarget.checked })}
                />
                {t("visibleListing")}
              </label>
            </div>
          </PlayStep>
        </PlayStepFlow>
      </form>
    </div>
  );
}

export function VenueListingPage() {
  useVenueSharedText("play", "profile");
  const { listingId } = useParams();
  const location = useLocation();
  const state = location.state as { venueDraft?: VenueListingInput } | null;
  const { t } = useVenuesText();
  const api = useVenuesApi();
  const read = useCallback(
    (signal: AbortSignal) => api.manage(listingId ?? "", signal),
    [api, listingId],
  );
  const { value, loading, error, retry } = useVenueRead(listingId ? read : null);
  if (!listingId || value)
    return (
      <ListingFlow key={listingId ?? "new"} listing={value} resumedDraft={state?.venueDraft} />
    );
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
