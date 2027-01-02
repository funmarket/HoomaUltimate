import {
  type VenueListingInput,
  type VenueListing,
  type VenueKind,
  type VenuePlace,
  type VenueActivityDefinition,
  VENUE_ACTIVITY_CATALOG,
  VENUE_ACTIVITY_CATEGORIES,
} from "@hooma/contracts/venues";
import {
  Activity,
  BookOpen,
  CalendarDays,
  Dumbbell,
  Grid2X2,
  MapPin,
  Menu,
  Plus,
  Tag,
  Users,
} from "lucide-react";
import { useCallback, type ReactNode } from "react";
import { useVenuesApi } from "./api";
import { useVenueRead } from "./use-venue-read";
import { VenueStep } from "./VenueGuide";
import { VenueAnswer } from "./VenueAnswer";
import { ListingPlacePicker } from "./ListingPlacePicker";
import { ListingActivityPicker } from "./ListingActivityPicker";
import { ListingCapabilities, type ListingChange } from "./ListingCapabilities";
import { listingActivity, venueKinds } from "./venue-catalogue";
import { useVenuesText } from "./use-venues-text";
type Mode = "existing" | "independent" | "new" | undefined;
const icons = { RENTAL: Grid2X2, GYM: Dumbbell, CLASS: CalendarDays };
export function useListingPlaceQuestions({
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
  newPlaceQuestions,
  setChosenPlace,
}: {
  draft: VenueListingInput;
  listing: VenueListing | undefined;
  chosenPlace: VenuePlace | undefined;
  step: string;
  chooseKind: (kind: VenueKind) => void;
  setPlaceMode: (value: Mode) => void;
  placeMode: Mode;
  isIndependent: boolean;
  standalone: NonNullable<VenueListingInput["standaloneLocation"]>;
  setRequestedStep: (id: string) => void;
  update: ListingChange;
  newPlaceQuestions: ReactNode;
  setChosenPlace: (value: VenuePlace | undefined) => void;
}): ReactNode {
  const { t } = useVenuesText();
  const api = useVenuesApi();
  const ownPlaces = useVenueRead(
    useCallback(
      (signal: AbortSignal) => api.places(draft.kind, undefined, signal),
      [api, draft.kind],
    ),
  );
  // Offered only when there is a Place to pick; a failed check does not hide the choice.
  const hasPlaces = Boolean(draft.placeId || ownPlaces.error || ownPlaces.value?.places.length);
  return (
    <>
      <VenueStep id="kind" title={t("whatListing")} immediate>
        <div className="venue-kind-choices">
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
      </VenueStep>
      {!listing ? (
        <VenueStep
          id="place-source"
          title={t("whereListing")}
          section={t("sectionPlace")}
          contextIcon={<MapPin size={19} />}
          answer={
            placeMode === "existing"
              ? t("existingPlace")
              : placeMode === "independent"
                ? t("independent")
                : placeMode === "new"
                  ? t("createPlace")
                  : ""
          }
        >
          <div className="venues-answer-list">
            {hasPlaces ? (
              <VenueAnswer
                icon={<MapPin size={22} />}
                selected={placeMode === "existing"}
                onClick={() => {
                  setPlaceMode("existing");
                  update({ delivery: undefined, standaloneLocation: undefined });
                }}
              >
                {t("existingPlace")}
              </VenueAnswer>
            ) : null}
            <VenueAnswer
              icon={<Plus size={22} />}
              description={t("placeReviewNote")}
              selected={placeMode === "new"}
              onClick={() => {
                setPlaceMode("new");
                setChosenPlace(undefined);
                update({ placeId: null, delivery: undefined, standaloneLocation: undefined });
              }}
            >
              {t("createPlace")}
            </VenueAnswer>
            {draft.kind === "CLASS" ? (
              <VenueAnswer
                icon={<Users size={22} />}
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
            required
            tabIndex={-1}
            aria-label={t("whereListing")}
            value={placeMode ?? ""}
            onChange={() => undefined}
          />
        </VenueStep>
      ) : null}
      {placeMode === "new" && !listing ? (
        newPlaceQuestions
      ) : !isIndependent ? (
        <VenueStep
          id="place"
          title={t("whichPlaceQuestion")}
          section={t("sectionPlace")}
          contextIcon={<MapPin size={19} />}
          answer={
            chosenPlace
              ? [chosenPlace.name, chosenPlace.address].join(" · ")
              : draft.placeId
                ? t("existingPlace")
                : ""
          }
        >
          {step === "place" ? (
            <ListingPlacePicker
              key={draft.kind}
              value={draft.placeId}
              initial={listing?.place ?? null}
              kind={draft.kind}
              onChange={(placeId, place) => {
                setChosenPlace(place);
                update({ placeId });
              }}
            />
          ) : null}
          <input
            className="venues-validity"
            required
            tabIndex={-1}
            aria-label={t("whichPlaceQuestion")}
            value={draft.placeId ?? ""}
            onChange={() => undefined}
          />
        </VenueStep>
      ) : (
        [
          <VenueStep
            key="place"
            id="place"
            title={t("serviceCityQuestion")}
            section={t("sectionPlace")}
            contextIcon={<MapPin size={19} />}
            answer={standalone.city ?? ""}
            actionLabel={standalone.city ? t("next") : t("skip")}
          >
            <label className="venue-prototype-field">
              <input
                aria-label={t("city")}
                value={standalone.city ?? ""}
                maxLength={160}
                onChange={(e) =>
                  update({
                    standaloneLocation: {
                      ...standalone,
                      city: e.currentTarget.value || undefined,
                    },
                  })
                }
              />
            </label>
          </VenueStep>,
          <VenueStep
            key="delivery"
            id="delivery"
            title={t("deliveryQuestion")}
            section={t("sectionPlace")}
            contextIcon={<Users size={19} />}
            answer={
              draft.delivery
                ? t(
                    draft.delivery === "ONLINE"
                      ? "deliveryOnline"
                      : draft.delivery === "CLIENT_LOCATION"
                        ? "deliveryClient"
                        : "deliveryArranged",
                  )
                : ""
            }
          >
            <div className="venues-answer-list">
              {(["ONLINE", "CLIENT_LOCATION", "ARRANGED"] as const).map((delivery) => (
                <VenueAnswer
                  key={delivery}
                  selected={draft.delivery === delivery}
                  onClick={() => update({ delivery })}
                >
                  {t(
                    delivery === "ONLINE"
                      ? "deliveryOnline"
                      : delivery === "CLIENT_LOCATION"
                        ? "deliveryClient"
                        : "deliveryArranged",
                  )}
                </VenueAnswer>
              ))}
            </div>
            <input
              className="venues-validity"
              required
              tabIndex={-1}
              aria-label={t("deliveryQuestion")}
              value={draft.delivery ?? ""}
              onChange={() => undefined}
            />
            {!standalone.timezone ? <p role="alert">{t("locationFailed")}</p> : null}
          </VenueStep>,
        ]
      )}
    </>
  ).props.children;
}
export function useListingActivityQuestions({
  draft,
  activity,
  selectActivity,
  customGym,
  setCustomGym,
  update,
}: {
  draft: VenueListingInput;
  activity: VenueActivityDefinition | undefined;
  selectActivity: (id: string, definition?: VenueActivityDefinition) => void;
  customGym: boolean;
  setCustomGym: (value: boolean) => void;
  update: ListingChange;
}): ReactNode {
  const { t, catalogue } = useVenuesText();
  return (
    <>
      <VenueStep
        id="activity"
        answer={listingActivity(draft, catalogue)}
        contextIcon={<Menu size={19} />}
        title={t("activityQuestion")}
        section={t("sectionOperating")}
      >
        <ListingActivityPicker
          key={draft.kind}
          kind={draft.kind}
          value={draft.activityId}
          customName={draft.customActivity}
          onSelect={selectActivity}
        />
      </VenueStep>
      {draft.activityId === "custom"
        ? [
            <VenueStep
              key="custom-name"
              id="custom-name"
              contextIcon={<Tag size={19} />}
              title={t("customActivityNameQuestion")}
              section={t("sectionOperating")}
              answer={draft.customActivity ?? ""}
            >
              <label className="venue-prototype-field">
                <input
                  required
                  aria-label={t("customActivityNameQuestion")}
                  value={draft.customActivity ?? ""}
                  maxLength={160}
                  onChange={(e) => update({ customActivity: e.currentTarget.value })}
                />
              </label>
            </VenueStep>,
            <VenueStep
              key="custom-description"
              id="custom-description"
              contextIcon={<BookOpen size={19} />}
              title={t("customActivityDescriptionQuestion")}
              section={t("sectionOperating")}
              answer={String(draft.attributes["custom-description"] ?? "")}
            >
              <label className="venue-prototype-field">
                <input
                  required
                  aria-label={t("customActivityDescriptionQuestion")}
                  value={String(draft.attributes["custom-description"] ?? "")}
                  maxLength={160}
                  onChange={(e) =>
                    update({
                      attributes: {
                        ...draft.attributes,
                        "custom-description": e.currentTarget.value,
                      },
                    })
                  }
                />
              </label>
            </VenueStep>,
            <VenueStep
              key="custom-category"
              id="custom-category"
              contextIcon={<Menu size={19} />}
              title={t("customCategoryQuestion")}
              section={t("sectionOperating")}
              answer={
                draft.customCategory
                  ? catalogue(
                      VENUE_ACTIVITY_CATEGORIES[
                        draft.customCategory as keyof typeof VENUE_ACTIVITY_CATEGORIES
                      ] ?? "",
                    )
                  : ""
              }
            >
              <div className="venue-guide-choices">
                {Object.entries(VENUE_ACTIVITY_CATEGORIES)
                  .filter(([id]) =>
                    VENUE_ACTIVITY_CATALOG.some(
                      (item) =>
                        item.kind === draft.kind && item.category === id && !item.gymProgramOnly,
                    ),
                  )
                  .map(([id, label]) => (
                    <VenueAnswer
                      key={id}
                      selected={draft.customCategory === id}
                      onClick={() => update({ customCategory: id })}
                    >
                      {catalogue(label)}
                    </VenueAnswer>
                  ))}
              </div>
              <input
                className="venues-validity"
                required
                tabIndex={-1}
                aria-label={t("customCategoryQuestion")}
                value={draft.customCategory ?? ""}
                onChange={() => undefined}
              />
            </VenueStep>,
          ]
        : null}
      {draft.kind === "GYM" ? (
        <VenueStep
          id="programs"
          contextIcon={<Activity size={19} />}
          answer={
            Array.isArray(draft.attributes["gym-programs"])
              ? draft.attributes["gym-programs"]
                  .map((id) =>
                    catalogue(VENUE_ACTIVITY_CATALOG.find((item) => item.id === id)?.label ?? id),
                  )
                  .join(" · ")
              : ""
          }
          title={t("programs")}
          section={t("sectionOperating")}
        >
          <ListingCapabilities
            draft={draft}
            activity={activity}
            update={update}
            part="programs"
            customGym={customGym}
            onCustomGym={() => {
              setCustomGym(!customGym);
              if (customGym) {
                const attributes = { ...draft.attributes };
                delete attributes["custom-gym-program"];
                delete attributes["custom-gym-program-description"];
                update({ attributes });
              }
            }}
          />
        </VenueStep>
      ) : null}
      {draft.kind === "GYM" && customGym
        ? [
            <VenueStep
              key="gym-custom-name"
              id="gym-custom-name"
              contextIcon={<Tag size={19} />}
              title={t("gymCustomNameQuestion")}
              section={t("sectionOperating")}
              answer={String(draft.attributes["custom-gym-program"] ?? "")}
            >
              <label className="venue-prototype-field">
                <input
                  required
                  aria-label={t("gymCustomNameQuestion")}
                  maxLength={160}
                  value={String(draft.attributes["custom-gym-program"] ?? "")}
                  onChange={(e) =>
                    update({
                      attributes: {
                        ...draft.attributes,
                        "custom-gym-program": e.currentTarget.value,
                      },
                    })
                  }
                />
              </label>
            </VenueStep>,
            <VenueStep
              key="gym-custom-desc"
              id="gym-custom-desc"
              contextIcon={<BookOpen size={19} />}
              title={t("gymCustomDescQuestion")}
              section={t("sectionOperating")}
              answer={String(draft.attributes["custom-gym-program-description"] ?? "")}
            >
              <label className="venue-prototype-field">
                <input
                  required
                  aria-label={t("gymCustomDescQuestion")}
                  maxLength={160}
                  value={String(draft.attributes["custom-gym-program-description"] ?? "")}
                  onChange={(e) =>
                    update({
                      attributes: {
                        ...draft.attributes,
                        "custom-gym-program-description": e.currentTarget.value,
                      },
                    })
                  }
                />
              </label>
            </VenueStep>,
          ]
        : null}
    </>
  ).props.children;
}
