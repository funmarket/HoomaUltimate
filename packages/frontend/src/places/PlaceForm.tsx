import "../venues/venue-guided.css";
import { PlayStep, PlayStepFlow } from "../events/PlayStepFlow";
import { usePlacesText } from "./use-places-text";
import { useVenuesText } from "../venues/use-venues-text";
import { countryCodeSchema } from "@hooma/contracts/countries";
import { isGeographicCoordinates } from "@hooma/contracts/geolocation/coordinates";
import { useState, type FormEvent, type ReactNode, type ReactElement } from "react";
import { contactPhoneSchema } from "@hooma/contracts/places";
import type {
  PlaceSuggestionInput,
  PlaceUpdateInput,
  PublicPlaceSummary,
} from "@hooma/contracts/places";

import { PlaceLocationFields, type PlaceLocationDraft } from "./PlaceLocationFields";

export type PlaceFormInput = Omit<PlaceSuggestionInput, "submissionOrigin"> & {
  readonly imageFiles: readonly File[];
};
type MenuDraft = { id: string; name: string; price: string };

function menuDrafts(place?: PublicPlaceSummary | null): MenuDraft[] {
  if (place?.menuItems.length) {
    return place.menuItems.map((item) => ({
      id: item.id,
      name: item.name,
      price: String(item.price),
    }));
  }
  return [
    { id: crypto.randomUUID(), name: "", price: "" },
    { id: crypto.randomUUID(), name: "", price: "" },
    { id: crypto.randomUUID(), name: "", price: "" },
  ];
}

function imageDrafts(place: PublicPlaceSummary | null | undefined, maxImages: number): string[] {
  const existing = place?.images.map((image) => image.imageUrl) ?? [];
  const source = existing.length ? existing : place?.imageUrl ? [place.imageUrl] : [];
  return Array.from(
    { length: Math.max(maxImages, source.length) },
    (_, index) => source[index] ?? "",
  );
}

type PlaceFormProps = {
  readonly initialPlace?: PublicPlaceSummary | null;
  readonly guided?: { readonly exit: () => void; readonly error: string };
  readonly autoFillGeography?: boolean;
  readonly showCountry?: boolean;
  readonly submitLabel: string;
  readonly pending: boolean;
  readonly showMenu?: boolean;
  readonly maxImages?: number;
  readonly allowUploads?: boolean;
  readonly extraSection?: ReactNode;
} & (
  | { readonly metadataOnly: true; readonly onSubmit: (input: PlaceUpdateInput) => Promise<void> }
  | { readonly metadataOnly?: false; readonly onSubmit: (input: PlaceFormInput) => Promise<void> }
);

export function PlaceForm(props: PlaceFormProps & { readonly metadataOnly: true }): ReactElement;
export function PlaceForm(props: PlaceFormProps & { readonly metadataOnly?: false }): ReactElement;
export function PlaceForm(props: PlaceFormProps) {
  const {
    initialPlace,
    submitLabel,
    pending,
    showMenu = true,
    maxImages = 4,
    allowUploads = false,
    extraSection,
    guided,
  } = props;
  const { t } = useVenuesText();
  const { t: placesText } = usePlacesText();
  const [step, setStep] = useState("identity");
  const [menu, setMenu] = useState<MenuDraft[]>(() => menuDrafts(initialPlace));
  const [imageUrls, setImageUrls] = useState<string[]>(() => imageDrafts(initialPlace, maxImages));
  const [imageFiles, setImageFiles] = useState<readonly File[]>([]);
  const [imageError, setImageError] = useState("");
  const [locationError, setLocationError] = useState("");
  const [geography, setGeography] = useState(() => ({
    city: initialPlace?.city ?? "",
    countryCode: initialPlace?.countryCode ?? "",
    houma: initialPlace?.houma ?? "",
  }));
  const [location, setLocation] = useState<PlaceLocationDraft>({
    address: initialPlace?.address ?? "",
    latitude: initialPlace?.latitude?.toString() ?? "",
    longitude: initialPlace?.longitude?.toString() ?? "",
  });

  function addMenuItem() {
    setMenu((items) => [...items, { id: crypto.randomUUID(), name: "", price: "" }]);
  }

  function updateMenu(id: string, field: "name" | "price", value: string) {
    setMenu((items) => items.map((item) => (item.id === id ? { ...item, [field]: value } : item)));
  }

  function removeMenuItem(id: string) {
    setMenu((items) => items.filter((item) => item.id !== id));
  }

  function updateImage(index: number, value: string) {
    setImageUrls((items) => items.map((item, itemIndex) => (itemIndex === index ? value : item)));
  }

  function moveImage(index: number, direction: -1 | 1) {
    const target = index + direction;
    if (target < 0 || target >= imageUrls.length) return;
    setImageUrls((items) => {
      const next = [...items];
      [next[index], next[target]] = [next[target] ?? "", next[index] ?? ""];
      return next;
    });
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const optionalText = (name: string) => String(data.get(name) ?? "").trim() || null;
    const optionalNumber = (value: string) => (value.trim() ? Number(value) : null);
    const coordinates = {
      latitude: optionalNumber(location.latitude),
      longitude: optionalNumber(location.longitude),
    };
    if (
      (coordinates.latitude !== null || coordinates.longitude !== null) &&
      !isGeographicCoordinates(coordinates)
    ) {
      setLocationError(
        guided
          ? t("locationFailed")
          : "Enter a valid latitude and longitude together, or clear both.",
      );
      return;
    }
    setLocationError("");
    const menuItems = showMenu
      ? menu
          .map((item) => ({ name: item.name.trim(), price: Number(item.price), currency: "TND" }))
          .filter((item) => item.name && Number.isFinite(item.price) && item.price >= 0)
      : [];
    const canonicalImages = imageUrls.map((value) => value.trim()).filter(Boolean);
    if (!props.metadataOnly && canonicalImages.length + imageFiles.length > maxImages) {
      setImageError(
        guided
          ? t("placePhotoLimit", { count: maxImages })
          : `Choose no more than ${maxImages} photos in total.`,
      );
      return;
    }
    setImageError("");

    const metadata = {
      name: String(data.get("name") ?? "").trim(),
      category: optionalText("category"),
      description: optionalText("description"),
      address: location.address.trim(),
      city: optionalText("city"),
      ...(props.showCountry && {
        countryCode: countryCodeSchema.safeParse(optionalText("countryCode")).data ?? null,
      }),
      houma: optionalText("houma"),
      ...coordinates,
      phone: optionalText("phone"),
      email: optionalText("email"),
      websiteUrl: optionalText("websiteUrl"),
    };
    if (props.metadataOnly) {
      await props.onSubmit(showMenu ? { ...metadata, menuItems } : metadata);
    } else {
      await props.onSubmit({
        ...metadata,
        menuItems,
        imageUrl: canonicalImages[0] ?? null,
        imageUrls: canonicalImages,
        imageFiles,
      });
    }
  }

  const identity = (
    <>
      <div className="hooma-form__grid">
        <label className={guided ? "hooma-touch-field" : "hooma-field"}>
          <span>{guided ? t("name") : "Place name *"}</span>
          <input name="name" defaultValue={initialPlace?.name ?? ""} required minLength={2} />
        </label>
        <label className={guided ? "hooma-touch-field" : "hooma-field"}>
          <span>{guided ? t("category") : "Type"}</span>
          <input
            name="category"
            defaultValue={initialPlace?.category ?? ""}
            placeholder={guided ? undefined : "Sports café & lounge"}
          />
        </label>
      </div>
    </>
  );
  const photos = (
    <>
      {!props.metadataOnly ? (
        <div className="place-photo-editor">
          <div className="place-photo-editor__heading">
            <strong>{guided ? t("placePhotos") : "Place photos"}</strong>
            <small>
              {guided ? (
                t("placePhotoLimit", { count: maxImages })
              ) : (
                <>
                  Up to {maxImages} photos. The first photo is the Place cover.
                  {allowUploads ? " Add links or upload files." : " Add external image links."}
                </>
              )}
            </small>
          </div>
          {imageUrls.map((imageUrl, index) => (
            <div className="place-photo-editor__row" key={index}>
              <label className={guided ? "hooma-touch-field" : "hooma-field"}>
                <span>
                  {guided ? t("placePhotoLink", { number: index + 1 }) : `Photo ${index + 1} URL`}
                </span>
                <input
                  type="url"
                  maxLength={4000}
                  value={imageUrl}
                  placeholder="https://…"
                  onChange={(event) => updateImage(index, event.target.value)}
                />
              </label>
              <div className="place-photo-editor__order">
                <button
                  type="button"
                  disabled={index === 0}
                  aria-label={
                    guided ? t("placePhotoUp", { number: index + 1 }) : `Move photo ${index + 1} up`
                  }
                  onClick={() => moveImage(index, -1)}
                >
                  ↑
                </button>
                <button
                  type="button"
                  disabled={index === imageUrls.length - 1}
                  aria-label={
                    guided
                      ? t("placePhotoDown", { number: index + 1 })
                      : `Move photo ${index + 1} down`
                  }
                  onClick={() => moveImage(index, 1)}
                >
                  ↓
                </button>
              </div>
            </div>
          ))}
          {allowUploads ? (
            <label className={guided ? "hooma-touch-field" : "hooma-field"}>
              <span>{guided ? t("placePhotoUpload") : "Upload photos"}</span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                multiple
                onChange={(event) =>
                  setImageFiles(Array.from(event.currentTarget.files ?? []).slice(0, maxImages))
                }
              />
              {guided ? (
                <small>JPEG, PNG, WebP</small>
              ) : (
                <small>
                  JPEG, PNG or WebP. URL and upload photos share the same {maxImages}-photo limit.
                </small>
              )}
            </label>
          ) : null}
          {imageError ? <p className="error">{imageError}</p> : null}
        </div>
      ) : null}
    </>
  );
  const locationFields = (
    <>
      <PlaceLocationFields
        value={location}
        {...(guided && {
          flow: { active: step === "location" },
          preserveLabelOnMove: false,
          labels: { address: placesText("address") },
        })}
        onChange={(next) => {
          setLocationError("");
          setLocation(next);
        }}
        showCountry={props.showCountry ?? false}
        {...(props.autoFillGeography
          ? { ...geography, autoFillGeography: true, onGeographyChange: setGeography }
          : {
              city: initialPlace?.city ?? null,
              countryCode: initialPlace?.countryCode ?? null,
              houma: initialPlace?.houma ?? null,
            })}
      />
      {locationError ? <p role="alert">{locationError}</p> : null}
    </>
  );
  const contact = (
    <>
      <div className="hooma-form__grid">
        <label className={guided ? "hooma-touch-field" : "hooma-field"}>
          <span>{guided ? t("contactPhone") : "Phone"}</span>
          <input
            name="phone"
            required={props.autoFillGeography}
            type="tel"
            inputMode="tel"
            defaultValue={initialPlace?.phone ?? ""}
            onInput={(event) => {
              const field = event.currentTarget;
              field.setCustomValidity(
                props.autoFillGeography &&
                  field.value.length > 0 &&
                  !contactPhoneSchema.safeParse(field.value).success
                  ? t("invalid")
                  : "",
              );
            }}
          />
        </label>
        <label className={guided ? "hooma-touch-field" : "hooma-field"}>
          <span>{guided ? t("placeEmail") : "Email"}</span>
          <input name="email" type="email" defaultValue={initialPlace?.email ?? ""} />
        </label>
      </div>
      <label className={guided ? "hooma-touch-field" : "hooma-field"}>
        <span>{guided ? t("placeWebsite") : "Website"}</span>
        <input
          name="websiteUrl"
          type="url"
          maxLength={2000}
          defaultValue={initialPlace?.websiteUrl ?? ""}
          placeholder="https://…"
        />
      </label>
    </>
  );
  const descriptionField = (
    <>
      <label className={guided ? "hooma-touch-field" : "hooma-field"}>
        <span>{guided ? t("description") : "About"}</span>
        <textarea
          name="description"
          rows={5}
          defaultValue={initialPlace?.description ?? ""}
          placeholder={guided ? undefined : "Tell supporters what makes this Place worth visiting."}
        />
      </label>
    </>
  );
  if (guided) {
    return (
      <form className="venues-flow play-form" onSubmit={(event) => void submit(event)}>
        <PlayStepFlow
          presentation={{ title: t("add"), closeLabel: t("closeFlow") }}
          publish={{ label: submitLabel, pending }}
          onStepChange={setStep}
          onExit={guided.exit}
          alert={guided.error || imageError || locationError}
        >
          <PlayStep id="identity" title={t("createPlace")} section={t("sectionPlace")}>
            <div className="hooma-form__grid">
              {identity}
              {descriptionField}
            </div>
          </PlayStep>
          <PlayStep id="location" title={t("placeLocation")} section={t("sectionPlace")}>
            {locationFields}
          </PlayStep>
          <PlayStep id="contact" title={t("placeContact")} section={t("sectionPlace")}>
            <div className="hooma-form__grid">{contact}</div>
          </PlayStep>
          <PlayStep id="photos" title={t("placePhotos")} section={t("sectionPlace")}>
            {photos}
          </PlayStep>
          <PlayStep id="review" title={t("placeReview")} section={t("sectionPlace")}>
            <p>{t("placeReviewNote")}</p>
            <label className="play-field">
              <input type="checkbox" required />
              {t("placeOwnerConfirm")}
            </label>
          </PlayStep>
        </PlayStepFlow>
      </form>
    );
  }
  return (
    <form className="hooma-form place-form" onSubmit={(event) => void submit(event)}>
      <section className="hooma-form__section">
        <div className="hooma-form__section-heading">
          <span>01</span>
          <div>
            <h2>Place identity</h2>
            <p>How the venue will appear across HOOMA.</p>
          </div>
        </div>
        {identity}
        {photos}
        {descriptionField}
      </section>

      {locationFields}
      <section className="hooma-form__section">
        <div className="hooma-form__section-heading">
          <span>03</span>
          <div>
            <h2>Contact</h2>
            <p>Public business contact information.</p>
          </div>
        </div>
        {contact}
      </section>

      {extraSection}

      {showMenu ? (
        <section className="hooma-form__section">
          <div className="hooma-form__section-heading">
            <span>04</span>
            <div>
              <h2>Menu preview</h2>
              <p>Add the items supporters should see on the expanded Place page.</p>
            </div>
          </div>
          <div className="place-menu-editor">
            {menu.map((item, index) => (
              <div className="place-menu-editor__row" key={item.id}>
                <input
                  aria-label={`Menu item ${index + 1}`}
                  value={item.name}
                  maxLength={120}
                  placeholder="Item"
                  onChange={(event) => updateMenu(item.id, "name", event.target.value)}
                />
                <div className="place-menu-editor__price">
                  <input
                    aria-label={`Menu item ${index + 1} price`}
                    value={item.price}
                    type="number"
                    min="0"
                    step="0.001"
                    placeholder="Price"
                    onChange={(event) => updateMenu(item.id, "price", event.target.value)}
                  />
                  <span>TND</span>
                </div>
                <button
                  type="button"
                  className="place-menu-editor__remove"
                  aria-label={`Remove menu item ${index + 1}`}
                  onClick={() => removeMenuItem(item.id)}
                >
                  ×
                </button>
              </div>
            ))}
          </div>
          <button
            className="hooma-outline-control hooma-action"
            type="button"
            onClick={addMenuItem}
          >
            + Add menu item
          </button>
        </section>
      ) : null}

      <button
        className="hooma-outline-control hooma-action hooma-outline-control--primary"
        type="submit"
        disabled={pending}
      >
        {pending ? "Saving…" : submitLabel}
      </button>
    </form>
  );
}
