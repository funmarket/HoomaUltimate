import { countryCodeSchema } from "@hooma/contracts/countries";
import {
  VENUE_ACTIVITY_CATALOG,
  VENUE_ACTIVITY_CATEGORIES,
  venueListingInputSchema,
  venueSaleUnits,
  venueSearchTerm,
  type VenueActivityDefinition,
  type VenueKind,
  type VenueListing,
  type VenueListingInput,
} from "@hooma/contracts/venues";
import { CalendarDays, Dumbbell, Ticket } from "lucide-react";
import { useCallback, useRef, useState, type FormEvent } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { PlayChoices } from "../events/PlayChoices";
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
import { ListingResources } from "./ListingResources";
import { ListingSchedules } from "./ListingScheduleEditor";
import { ListingPlacePicker } from "./ListingPlacePicker";
import { kindTitle, listingActivity, venueKinds } from "./venue-catalogue";
import { venueEditPath, venueNewPath, venueOwnerPath, venuesPath } from "./venue-paths";
import { venueError, venueMoney } from "./venue-presentation";
import { useVenueRead } from "./use-venue-read";
import { useVenuesText } from "./use-venues-text";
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
  const start = resumedDraft ? "place" : listing ? "activity" : "kind";
  const [step, setStep] = useState(start);
  const [validationStep, setValidationStep] = useState<string>();
  const [search, setSearch] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const inFlight = useRef(false);
  const activity = VENUE_ACTIVITY_CATALOG.find(({ id }) => id === draft.activityId);
  const [group, setGroup] = useState<string>(activity?.category ?? draft.customCategory ?? "");
  const classFormat = activity?.fields.find(({ id }) => id === "class-format");
  const returnTo = listing ? venueEditPath(listing.id) : venueNewPath;
  const detectedTimezone = detectDeviceTimezone();
  const standalone =
    draft.standaloneLocation ??
    (detectedTimezone.kind === "detected"
      ? { ...independent, timezone: detectedTimezone.timezone }
      : independent);
  const isIndependent = draft.kind === "CLASS" && !draft.placeId;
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
      setValidationStep("offers");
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
      const errors: Record<string, string> = {
        title: "description",
        description: "description",
        activityId: "activity",
        customActivity: "activity",
        attributes: "capabilities",
        standaloneLocation: "place",
        placeId: "place",
        resources: "resources",
        schedules: "schedule",
        blackoutDates: "schedule",
        options: "offers",
        currency: "offers",
        extras: "extras",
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
      item.category === group &&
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
          publish={{ label: t(listing ? "saveListing" : "publish"), pending }}
          onStepChange={setStep}
          onExit={() => navigate(listing ? venueOwnerPath : venuesPath)}
          errorStep={validationStep}
          alert={error}
        >
          <PlayStep id="kind" title={t("whatListing")}>
            <PlayChoices
              legend={t("whatListing")}
              hideLegend
              name="venue-kind"
              layout="joined"
              value={draft.kind}
              required
              onChange={(value) => chooseKind(value as VenueKind)}
              options={venueKinds.map((kind) => {
                const Icon = icons[kind];
                return {
                  value: kind,
                  label: kindTitle(kind, t),
                  icon: <Icon size={20} aria-hidden="true" />,
                };
              })}
            />
          </PlayStep>
          <PlayStep id="activity" title={t("whichActivity")}>
            <div className="venues-fields">
              <label className="venues-field">
                {t("category")}
                <select
                  required
                  value={group}
                  onChange={(event) => {
                    setGroup(event.currentTarget.value);
                    setSearch("");
                    update({
                      activityId: "",
                      extras: [],
                      amenities: [],
                      customCategory: undefined,
                      customActivity: undefined,
                      attributes: {},
                    });
                  }}
                >
                  <option value="">{t("choose")}</option>
                  {Object.entries(VENUE_ACTIVITY_CATEGORIES).map(([id, label]) => (
                    <option key={id} value={id}>
                      {catalogue(label)}
                    </option>
                  ))}
                </select>
              </label>
              <label className="venues-field">
                {t("findActivity")}
                <input
                  type="search"
                  value={search}
                  onChange={(event) => setSearch(event.currentTarget.value)}
                />
              </label>
              <label className="venues-field">
                {t("activity")}
                <select
                  required
                  disabled={!group}
                  value={draft.activityId}
                  onChange={(event) => {
                    const value = event.currentTarget.value;
                    selectActivity(
                      value,
                      options.find(({ id }) => id === value),
                    );
                  }}
                >
                  <option value="">{t("choose")}</option>
                  {visible.map((item) => (
                    <option key={item.id} value={item.id}>
                      {catalogue(item.label)}
                    </option>
                  ))}
                  {group ? <option value="custom">{t("customActivity")}</option> : null}
                </select>
              </label>
              {draft.activityId === "custom" ? (
                <>
                  <label className="venues-field">
                    {t("name")}
                    <input
                      value={draft.customActivity ?? ""}
                      required
                      maxLength={160}
                      onChange={(event) => update({ customActivity: event.currentTarget.value })}
                    />
                  </label>
                  <label className="venues-field">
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
          <PlayStep id="place" title={t("whereListing")}>
            {step === "place" ? (
              <ListingPlacePicker
                key={draft.kind}
                value={draft.placeId}
                initial={listing?.place ?? null}
                kind={draft.kind}
                returnState={{ venueReturn: returnTo, venueDraft: draft }}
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
                <label className="venues-field">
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
                <label className="venues-field">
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
                  className="venues-field"
                  onChange={(value) =>
                    update({
                      standaloneLocation: {
                        ...standalone,
                        countryCode: countryCodeSchema.safeParse(value).data,
                      },
                    })
                  }
                />
                <label className="venues-field">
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
                <button
                  type="button"
                  className="hooma-outline-control hooma-action"
                  onClick={fillTimezone}
                >
                  {t("deviceZone")}
                </button>
              </div>
            )}
          </PlayStep>
          <PlayStep id="resources" title={t("resourcesTitle")}>
            <ListingResources draft={draft} update={update} editingListingId={listing?.id} />
          </PlayStep>
          <PlayStep id="schedule" title={t("scheduleTitle")}>
            <ListingSchedules draft={draft} update={update} />
          </PlayStep>
          <PlayStep id="offers" title={t("offerTitle")}>
            {classFormat ? (
              <label className="venues-field">
                {catalogue(classFormat.label)}
                <select
                  value={String(draft.attributes["class-format"] ?? "")}
                  onChange={(event) => {
                    const attributes = { ...draft.attributes };
                    if (event.currentTarget.value)
                      attributes["class-format"] = event.currentTarget.value;
                    else delete attributes["class-format"];
                    update({ attributes });
                  }}
                >
                  <option value="">{t("choose")}</option>
                  {classFormat.options?.map((option) => (
                    <option key={option} value={option}>
                      {catalogue(option)}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
            <ListingPrices draft={draft} activity={activity} update={update} />
          </PlayStep>
          <PlayStep id="capabilities" title={t("facilityTitle")}>
            <ListingCapabilities draft={draft} activity={activity} update={update} />
          </PlayStep>
          <PlayStep id="extras" title={t("whichExtras")}>
            <ListingExtras draft={draft} activity={activity} update={update} />
          </PlayStep>
          <PlayStep id="description" title={t("listingCopy")}>
            <div className="venues-fields">
              <label className="venues-field">
                {t("listingName")}
                <input
                  required
                  maxLength={160}
                  value={draft.title}
                  onChange={(event) => update({ title: event.currentTarget.value })}
                />
              </label>
              <label className="venues-field">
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
          <PlayStep id="review" title={t("reviewListing")}>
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
