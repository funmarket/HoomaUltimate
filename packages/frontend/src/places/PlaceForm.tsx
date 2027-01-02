import { countryCodeSchema } from "@hooma/contracts/countries";
import { isGeographicCoordinates } from "@hooma/contracts/geolocation/coordinates";
import { useState, type FormEvent, type ReactNode, type ReactElement } from "react";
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

export type PlaceFormWording = {
  readonly identity: string;
  readonly name: string;
  readonly category: string;
  readonly categoryDefault: string;
  readonly description: string;
  readonly contact: string;
  readonly location: string;
  readonly houma: string;
  readonly advancedCoordinates: string;
};

type PlaceFormProps = {
  readonly initialPlace?: PublicPlaceSummary | null;
  readonly showCountry?: boolean;
  readonly autoFillGeography?: boolean;
  readonly presentation?: "compact";
  readonly submitLabel: string;
  readonly pending: boolean;
  readonly showMenu?: boolean;
  readonly maxImages?: number;
  readonly allowUploads?: boolean;
  readonly extraSection?: ReactNode;
  /** Replaces the numbered Place headings with the owning surface's own words. */
  readonly wording?: PlaceFormWording;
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
    wording,
  } = props;
  const [menu, setMenu] = useState<MenuDraft[]>(() => menuDrafts(initialPlace));
  const [imageUrls, setImageUrls] = useState<string[]>(() => imageDrafts(initialPlace, maxImages));
  const [imageFiles, setImageFiles] = useState<readonly File[]>([]);
  const [imageError, setImageError] = useState("");
  const [locationError, setLocationError] = useState("");
  const [geography, setGeography] = useState({
    city: initialPlace?.city ?? "",
    countryCode: initialPlace?.countryCode ?? "",
    houma: initialPlace?.houma ?? "",
  });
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
      setLocationError("Enter a valid latitude and longitude together, or clear both.");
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
      setImageError(`Choose no more than ${maxImages} photos in total.`);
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

  return (
    <form
      className={`hooma-form place-form${props.presentation === "compact" ? " hooma-form--compact" : ""}`}
      onSubmit={(event) => void submit(event)}
    >
      <section className="hooma-form__section">
        <div className="hooma-form__section-heading">
          {wording ? null : <span>01</span>}
          <div>
            <h2>{wording?.identity ?? "Place identity"}</h2>
            {wording ? null : <p>How the venue will appear across HOOMA.</p>}
          </div>
        </div>
        <div className="hooma-form__grid">
          <label className="hooma-field">
            <span>{wording?.name ?? "Place name *"}</span>
            <input name="name" defaultValue={initialPlace?.name ?? ""} required minLength={2} />
          </label>
          <label className="hooma-field">
            <span>{wording?.category ?? "Type"}</span>
            <input
              name="category"
              defaultValue={initialPlace?.category ?? wording?.categoryDefault ?? ""}
              placeholder={wording?.categoryDefault ?? "Sports café & lounge"}
            />
          </label>
        </div>
        {!props.metadataOnly ? (
          <div className="place-photo-editor">
            <div className="place-photo-editor__heading">
              <strong>Place photos</strong>
              <small>
                Up to {maxImages} photos. The first photo is the Place cover.
                {allowUploads ? " Add links or upload files." : " Add external image links."}
              </small>
            </div>
            {imageUrls.map((imageUrl, index) => (
              <div className="place-photo-editor__row" key={index}>
                <label className="hooma-field">
                  <span>Photo {index + 1} URL</span>
                  <input
                    type="url"
                    maxLength={4000}
                    value={imageUrl}
                    placeholder="https://…"
                    onChange={(event) => updateImage(index, event.target.value)}
                  />
                </label>
                <div className="place-photo-editor__order" aria-label={`Photo ${index + 1} order`}>
                  <button
                    type="button"
                    disabled={index === 0}
                    aria-label={`Move photo ${index + 1} up`}
                    onClick={() => moveImage(index, -1)}
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    disabled={index === imageUrls.length - 1}
                    aria-label={`Move photo ${index + 1} down`}
                    onClick={() => moveImage(index, 1)}
                  >
                    ↓
                  </button>
                </div>
              </div>
            ))}
            {allowUploads ? (
              <label className="hooma-field">
                <span>Upload photos</span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  multiple
                  onChange={(event) =>
                    setImageFiles(Array.from(event.currentTarget.files ?? []).slice(0, maxImages))
                  }
                />
                <small>
                  JPEG, PNG or WebP. URL and upload photos share the same {maxImages}-photo limit.
                </small>
              </label>
            ) : null}
            {imageError ? <p className="error">{imageError}</p> : null}
          </div>
        ) : null}
        <label className="hooma-field">
          <span>{wording?.description ?? "About"}</span>
          <textarea
            name="description"
            rows={5}
            defaultValue={initialPlace?.description ?? ""}
            placeholder={
              wording ? undefined : "Tell supporters what makes this Place worth visiting."
            }
          />
        </label>
      </section>

      <PlaceLocationFields
        value={location}
        onChange={(next) => {
          setLocationError("");
          setLocation(next);
        }}
        city={props.autoFillGeography ? geography.city : (initialPlace?.city ?? null)}
        countryCode={
          props.autoFillGeography ? geography.countryCode : (initialPlace?.countryCode ?? null)
        }
        showCountry={props.showCountry ?? false}
        houma={props.autoFillGeography ? geography.houma : (initialPlace?.houma ?? null)}
        {...(props.autoFillGeography
          ? {
              autoFillGeography: true,
              preserveManualGeography: true,
              preserveLabelOnMove: false,
              onGeographyChange: setGeography,
            }
          : {})}
        {...(wording
          ? {
              numbered: false,
              collapsedCoordinates: wording.advancedCoordinates,
              labels: { location: wording.location, houma: wording.houma },
            }
          : {})}
      />
      {locationError ? <p role="alert">{locationError}</p> : null}

      <section className="hooma-form__section">
        <div className="hooma-form__section-heading">
          {wording ? null : <span>03</span>}
          <div>
            <h2>{wording?.contact ?? "Contact"}</h2>
            {wording ? null : <p>Public business contact information.</p>}
          </div>
        </div>
        <div className="hooma-form__grid">
          <label className="hooma-field">
            <span>Phone</span>
            <input name="phone" inputMode="tel" defaultValue={initialPlace?.phone ?? ""} />
          </label>
          <label className="hooma-field">
            <span>Email</span>
            <input name="email" type="email" defaultValue={initialPlace?.email ?? ""} />
          </label>
        </div>
        <label className="hooma-field">
          <span>Website</span>
          <input
            name="websiteUrl"
            type="url"
            maxLength={2000}
            defaultValue={initialPlace?.websiteUrl ?? ""}
            placeholder="https://…"
          />
        </label>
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
