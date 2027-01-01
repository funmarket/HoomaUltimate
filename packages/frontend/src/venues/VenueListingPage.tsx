import { countryCodeSchema } from "@hooma/contracts/countries";
import {
  VENUE_ACTIVITY_CATALOG,
  VENUE_ACTIVITY_CATEGORIES,
  venueListingInputSchema,
  type VenueActivityDefinition,
  type VenueKind,
  type VenueListing,
  type VenueListingInput,
} from "@hooma/contracts/venues";
import { CalendarDays, Dumbbell, Ticket } from "lucide-react";
import { useCallback, useRef, useState, type FormEvent } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { PlayChoices } from "../events/PlayChoices";
import { PlayStep, PlayStepFlow } from "../events/PlayStepFlow";
import { VenueCountryField } from "../maps/VenueCountryField";
import { detectDeviceTimezone } from "../time/device-timezone";
import { useVenuesApi } from "./api";
import { ListingCapabilities, listingCapabilities } from "./ListingCapabilities";
import { ListingExtras, ListingPrices, ListingResources, ListingSchedules, newOption, newResource, newSchedule } from "./ListingOfferEditor";
import { ListingPlacePicker } from "./ListingPlacePicker";
import { kindTitle, listingActivity, venueKinds } from "./venue-catalogue";
import { venueOwnerPath, venuesPath } from "./venue-paths";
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

function fromListing(listing: VenueListing) {
  const { id, revision, place, timezone, ...input } = listing;
  return input;
}

function ListingFlow({ listing }: { readonly listing?: VenueListing | undefined }) {
  const { t, catalogue, language } = useVenuesText();
  const api = useVenuesApi();
  const navigate = useNavigate();
  const [draft, setDraft] = useState<VenueListingInput>(() => listing ? fromListing(listing) : initialDraft("RENTAL"));
  const [step, setStep] = useState(listing ? "place" : "kind");
  const [validationStep, setValidationStep] = useState<string>();
  const [search, setSearch] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const inFlight = useRef(false);
  const activity = VENUE_ACTIVITY_CATALOG.find(({ id }) => id === draft.activityId);
  const group = draft.attributes["custom-category"];
  const detectedTimezone = detectDeviceTimezone();
  const standalone = draft.standaloneLocation ?? (detectedTimezone.kind === "detected"
    ? { ...independent, timezone: detectedTimezone.timezone }
    : independent);
  const isIndependent = draft.kind === "CLASS" && !draft.placeId;
  const selectedFields = new Set(listingCapabilities(draft, activity).map(({ id }) => id));

  function update(patch: Partial<VenueListingInput>) {
    setDraft((previous) => ({ ...previous, ...patch }));
    setError("");
    setValidationStep(undefined);
  }

  function chooseKind(kind: VenueKind) {
    if (draft.kind !== kind) update({ kind, activityId: "", customActivity: undefined, attributes: {}, placeId: null, standaloneLocation: undefined });
  }

  function selectActivity(value: string, definition?: VenueActivityDefinition) {
    const firstResource = draft.resources[0];
    const changing = draft.activityId !== value;
    const options = changing && !listing && firstResource
      ? [newOption(draft.kind, firstResource, definition?.saleUnits[0])]
      : draft.options;
    update({ activityId: value, attributes: changing ? {} : draft.attributes, options, customActivity: value === "custom" ? draft.customActivity : undefined });
  }

  function fillTimezone() {
    const result = detectDeviceTimezone();
    if (result.kind === "detected") update({ standaloneLocation: { ...standalone, timezone: result.timezone } });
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
    const attributes = Object.fromEntries(Object.entries(draft.attributes).filter(([key]) =>
      selectedFields.has(key) || key === "gym-programs" || key === "custom-gym-program" || key === "custom-category" || key === "custom-description",
    ));
    const checked = venueListingInputSchema.safeParse({
      ...draft,
      attributes,
      standaloneLocation: isIndependent ? standalone : undefined,
    });
    if (!checked.success) {
      const field = checked.error.issues[0]?.path[0];
      const errors: Record<string, string> = {
        title: "description", description: "description", activityId: "activity", customActivity: "activity",
        attributes: "capabilities", standaloneLocation: "place", placeId: "place", resources: "resources",
        schedules: "schedule", blackoutDates: "schedule", options: "offers", currency: "offers",
        extras: "extras", instructions: "extras",
      };
      setValidationStep(errors[String(field)] ?? "review");
      setError(t(field === "standaloneLocation" ? "invalidTimeZone" : "invalid"));
      return;
    }
    inFlight.current = true;
    setPending(true);
    setError("");
    try {
      if (listing) await api.update(listing.id, { revision: listing.revision, listing: checked.data });
      else await api.create(checked.data);
      navigate(venueOwnerPath);
    } catch (reason) {
      setError(venueError(reason, t, "saveError"));
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  }

  const options = VENUE_ACTIVITY_CATALOG.filter((item) => item.kind === draft.kind && !item.gymProgramOnly);
  const visible = options.filter((item) => {
    const query = search.trim().toLocaleLowerCase(language);
    return [item.label, catalogue(item.label), ...(item.aliases ?? [])].some((label) =>
      label.toLocaleLowerCase(language).includes(query),
    ) || item.id === draft.activityId;
  });

  return (
    <form className="venues-flow play-form" onSubmit={(event) => void save(event)}>
      <PlayStepFlow
        initialStep={listing ? "place" : "kind"}
        publish={{ label: t(listing ? "saveListing" : "publish"), pending }}
        onStepChange={setStep}
        onExit={() => navigate(listing ? venueOwnerPath : venuesPath)}
        errorStep={validationStep}
        alert={error}
      >
        <PlayStep id="kind" title={t("whatListing")}>
          <PlayChoices legend={t("whatListing")} hideLegend name="venue-kind" layout="rail" value={draft.kind} required
            onChange={(value) => chooseKind(value as VenueKind)}
            options={venueKinds.map((kind) => {
              const Icon = icons[kind];
              return { value: kind, label: kindTitle(kind, t), icon: <Icon size={20} aria-hidden="true" /> };
            })} />
        </PlayStep>
        <PlayStep id="place" title={t("whereListing")}>
          {step === "place" ? (
            <ListingPlacePicker key={draft.kind} value={draft.placeId} initial={listing?.place ?? null}
              classroom={draft.kind === "CLASS"} onChange={(placeId) => update({ placeId })} />
          ) : null}
          {!isIndependent ? (
            <input className="venues-validity" type="text" required aria-label={t("existingPlace")} tabIndex={-1}
              value={draft.placeId ?? ""} onChange={() => undefined} />
          ) : (
            <div className="venues-fields">
              <label className="venues-field">{t("city")}
                <input value={standalone.city ?? ""} maxLength={160}
                  onChange={(event) => update({ standaloneLocation: { ...standalone, city: event.currentTarget.value || undefined } })} />
              </label>
              <VenueCountryField value={standalone.countryCode ?? ""} className="venues-field" onChange={(value) =>
                update({ standaloneLocation: { ...standalone, countryCode: countryCodeSchema.safeParse(value).data } })} />
              <label className="venues-field">{t("timeZone")}
                <input required value={standalone.timezone} maxLength={100} onChange={(event) =>
                  update({ standaloneLocation: { ...standalone, timezone: event.currentTarget.value } })} />
              </label>
              <button type="button" className="hooma-outline-control hooma-action" onClick={fillTimezone}>{t("deviceZone")}</button>
            </div>
          )}
        </PlayStep>
        <PlayStep id="activity" title={t("whichActivity")}>
          <div className="venues-fields">
            <label className="venues-field">{t("findActivity")}
              <input type="search" value={search} onChange={(event) => setSearch(event.currentTarget.value)} />
            </label>
            <PlayChoices legend={t("activity")} hideLegend name="venue-activity" layout="rail" required value={draft.activityId}
              options={[...visible.map((item) => ({ value: item.id, label: catalogue(item.label) })), { value: "custom", label: t("customActivity") }]}
              onChange={(value) => selectActivity(value, options.find(({ id }) => id === value))} />
            {draft.activityId === "custom" ? (
              <>
                <label className="venues-field">{t("name")}
                  <input value={draft.customActivity ?? ""} required maxLength={160}
                    onChange={(event) => update({ customActivity: event.currentTarget.value })} />
                </label>
                <label className="venues-field">{t("description")}
                  <input required maxLength={160} value={String(draft.attributes["custom-description"] ?? "")} onChange={(event) =>
                    update({ attributes: { ...draft.attributes, "custom-description": event.currentTarget.value } })} />
                </label>
                <label className="venues-field">{t("category")}
                  <select required value={typeof group === "string" ? group : ""} onChange={(event) =>
                    update({ attributes: { ...draft.attributes, "custom-category": event.currentTarget.value } })}>
                    <option value="">{t("choose")}</option>
                    {Object.entries(VENUE_ACTIVITY_CATEGORIES).map(([id, label]) => <option key={id} value={id}>{catalogue(label)}</option>)}
                  </select>
                </label>
              </>
            ) : null}
          </div>
        </PlayStep>
        <PlayStep id="resources" title={t("resourcesTitle")}>
          <ListingResources draft={draft} update={update} />
        </PlayStep>
        <PlayStep id="schedule" title={t("scheduleTitle")}>
          <ListingSchedules draft={draft} update={update} />
        </PlayStep>
        <PlayStep id="offers" title={t("offerTitle")}>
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
            <label className="venues-field">{t("listingName")}
              <input required maxLength={160} value={draft.title} onChange={(event) => update({ title: event.currentTarget.value })} />
            </label>
            <label className="venues-field">{t("description")}
              <textarea rows={4} maxLength={3000} value={draft.description} onChange={(event) => update({ description: event.currentTarget.value })} />
            </label>
          </div>
        </PlayStep>
        <PlayStep id="review" title={t("reviewListing")}>
          <div className="venues-fields">
            <strong dir="auto">{draft.title}</strong>
            <p dir="auto">{listingActivity(draft, catalogue)} · {draft.placeId ? t("existingPlace") : t("independent")}</p>
            {draft.currency ? (
              <ul>{draft.options.map((option) => <li key={option.id}>{option.name} · {venueMoney(option.priceMinor, draft.currency, language)}</li>)}</ul>
            ) : null}
            <label className="venues-check">
              <input type="checkbox" checked={draft.published} onChange={(event) => update({ published: event.currentTarget.checked })} />
              {t("visibleListing")}
            </label>
          </div>
        </PlayStep>
      </PlayStepFlow>
    </form>
  );
}

export function VenueListingPage() {
  useVenueSharedText("play", "profile");
  const { listingId } = useParams();
  const { t } = useVenuesText();
  const api = useVenuesApi();
  const read = useCallback((signal: AbortSignal) => api.manage(listingId ?? "", signal), [api, listingId]);
  const { value, loading, error, retry } = useVenueRead(listingId ? read : null);
  if (!listingId || value) return <ListingFlow key={listingId ?? "new"} listing={value} />;
  return (
    <VenueFrame title={t("edit")} backTo={venueOwnerPath}>
      <VenueFeedback loading={loading} error={error ? venueError(error, t, "readError") : undefined} retry={retry} />
    </VenueFrame>
  );
}
