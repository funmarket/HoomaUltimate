import { useState, type ReactNode } from "react";
import { MapPin, Phone, Mail, Globe, Image as Photo } from "lucide-react";
import { VenueStep } from "../venues/VenueGuide";
import { GuidedPhoneField } from "../forms/GuidedPhoneField";
import { countryTimeZones } from "@hooma/contracts/time/iana-time-zone";
import { detectedVenueLocation } from "./venue-timezone";
import { useVenuesText } from "../venues/use-venues-text";
import { VenuePlaceLocationStep, type VenuePlaceGeography } from "./VenuePlaceLocationStep";
import { VenuePlacePhotosStep, type VenuePlacePhoto } from "./VenuePlacePhotosStep";
import type { PlaceFormInput } from "./PlaceForm";
import type { PlaceLocationDraft } from "./PlaceLocationFields";
import { countryCodeSchema } from "@hooma/contracts/countries";
import { contactPhoneSchema, type PlaceManagementState } from "@hooma/contracts/places";

export type VenuePlaceSubmission = PlaceFormInput & {
  readonly gallery: readonly VenuePlacePhoto[];
};

/** What the person has typed, without chosen files, which cannot be stored. */
export type VenuePlaceAnswers = {
  readonly name: string;
  readonly location: PlaceLocationDraft;
  readonly geography: VenuePlaceGeography;
  readonly phone: string;
  readonly email: string;
  readonly website: string;
  readonly links: readonly { readonly id: string; readonly url: string }[];
  /** How many photos came from the device: only the number survives a reload. */
  readonly files?: number;
};

/** The same location/contact/gallery questions support a standalone Place or one continuous listing. */
export function useVenuePlaceQuestions(
  step: string,
  maxImages: number,
  initialPlace?: PlaceManagementState,
  galleryEditor?: ReactNode,
  restored?: VenuePlaceAnswers,
) {
  const { t, language } = useVenuesText();
  const [name, setName] = useState(restored?.name ?? initialPlace?.name ?? "");
  const [location, setLocation] = useState<PlaceLocationDraft>(
    restored?.location ?? {
      address: initialPlace?.address ?? "",
      latitude: initialPlace?.latitude?.toString() ?? "",
      longitude: initialPlace?.longitude?.toString() ?? "",
    },
  );
  const [geography, setGeography] = useState<VenuePlaceGeography>(
    restored?.geography ?? {
      city: initialPlace?.city ?? "",
      countryCode: initialPlace?.countryCode ?? "",
      houma: initialPlace?.houma ?? "",
    },
  );
  const [phone, setPhone] = useState(restored?.phone ?? initialPlace?.phone ?? "");
  const [email, setEmail] = useState(restored?.email ?? initialPlace?.email ?? "");
  const [website, setWebsite] = useState(restored?.website ?? initialPlace?.websiteUrl ?? "");
  const [photos, setPhotos] = useState<VenuePlacePhoto[]>(
    () => restored?.links.map((link) => ({ ...link, kind: "link" as const })) ?? [],
  );
  const section = t("sectionPlace");
  const chosenFiles = photos.filter((photo) => photo.kind === "file").length;
  const lostFiles = restored?.files ?? 0;
  const reselectPhotos = chosenFiles < lostFiles;
  function submission() {
    const valid = contactPhoneSchema.safeParse(phone);
    if (!valid.success) {
      return { error: t("placePhoneInvalid"), step: "phone" } as const;
    }
    if (
      !name.trim() ||
      !location.address.trim() ||
      !geography.city.trim() ||
      !geography.countryCode
    ) {
      return { error: t("placeLocationRequired"), step: "location" } as const;
    }
    if (!initialPlace && photos.length < 3) {
      return { error: t("venuePhotoCount"), step: "photos" } as const;
    }
    const venueLocation = !initialPlace
      ? detectedVenueLocation(geography.countryCode, geography.timezone)
      : null;
    if (!initialPlace && countryTimeZones(geography.countryCode).length > 1 && !venueLocation) {
      return { error: t("invalidTimeZone"), step: "location" } as const;
    }
    const urls = photos.flatMap((photo) => (photo.kind === "link" ? [photo.url] : []));
    const files = photos.flatMap((photo) => (photo.kind === "file" ? [photo.file] : []));
    const value: VenuePlaceSubmission = {
      name: name.trim(),
      address: location.address.trim(),
      city: geography.city.trim(),
      countryCode: countryCodeSchema.parse(geography.countryCode),
      houma: geography.houma.trim() || null,
      latitude: location.latitude ? Number(location.latitude) : null,
      longitude: location.longitude ? Number(location.longitude) : null,
      phone: valid.data,
      email: email.trim() || null,
      websiteUrl: website.trim() || null,
      menuItems: [],
      imageUrl: urls[0] ?? null,
      imageUrls: urls,
      imageFiles: files,
      gallery: photos,
      ...(venueLocation ? { venueLocation } : {}),
    };
    return { value } as const;
  }
  const rows = [
    ["location", t("venueName"), name],
    ["location", t("venueStreet"), location.address],
    ["location", t("city"), geography.city],
    ["location", t("country"), geography.countryCode],
    ["phone", t("venueBusinessPhone"), phone],
    ["email", t("placeEmail"), email || "—"],
    ["website", t("placeWebsite"), website || "—"],
    ["photos", t("placePhotos"), String(initialPlace?.images.length ?? photos.length)],
  ];
  const questions = (
    <>
      <VenueStep
        id="location"
        answer={[name, location.address, geography.city, geography.countryCode, geography.houma]
          .filter(Boolean)
          .join(" · ")}
        title={t("venueWhere")}
        section={section}
        contextIcon={<MapPin size={18} />}
      >
        {!initialPlace ? <p className="venue-prototype-note">{t("placeReviewNote")}</p> : null}
        <VenuePlaceLocationStep
          active={step === "location"}
          name={name}
          onName={setName}
          location={location}
          onLocation={setLocation}
          geography={geography}
          onGeography={setGeography}
          confirmTimezone={!initialPlace}
        />
      </VenueStep>
      <VenueStep
        id="phone"
        answer={phone}
        title={t("venuePublicPhone")}
        section={section}
        contextIcon={<Phone size={18} />}
      >
        <p className="venue-prototype-note">{t("venueBusinessPhoneNote")}</p>
        <GuidedPhoneField
          name="phone"
          country={geography.countryCode}
          value={phone}
          onChange={setPhone}
          language={language}
          countryLabel={t("venueCallingCode")}
          chooseCountry={t("choose")}
          phoneLabel={t("venueBusinessPhone")}
          help={t("venuePhoneHelp")}
          invalidLabel={t("invalid")}
        />
      </VenueStep>
      <VenueStep
        id="email"
        answer={email}
        title={t("venuePublicEmail")}
        section={section}
        contextIcon={<Mail size={18} />}
        actionLabel={email ? t("next") : t("skip")}
      >
        <p className="venue-prototype-note">{t("venueOptionalContact")}</p>
        <label className="venue-prototype-field">
          <input
            aria-label={t("placeEmail")}
            type="email"
            value={email}
            onChange={(e) => setEmail(e.currentTarget.value)}
            maxLength={320}
          />
        </label>
      </VenueStep>
      <VenueStep
        id="website"
        answer={website}
        title={t("venuePublicWebsite")}
        section={section}
        contextIcon={<Globe size={18} />}
        actionLabel={website ? t("next") : t("skip")}
      >
        <p className="venue-prototype-note">{t("venueOptionalContact")}</p>
        <label className="venue-prototype-field">
          <input
            aria-label={t("placeWebsite")}
            type="url"
            value={website}
            onChange={(e) => setWebsite(e.currentTarget.value)}
            maxLength={2000}
          />
        </label>
      </VenueStep>
      <VenueStep
        id="photos"
        answer={String(initialPlace?.images.length ?? photos.length)}
        title={t("venueWhichPhotos")}
        section={section}
        contextIcon={<Photo size={18} />}
      >
        {galleryEditor ?? (
          <VenuePlacePhotosStep photos={photos} onChange={setPhotos} maxImages={maxImages} />
        )}
      </VenueStep>
    </>
  ).props.children as ReactNode;
  const answers: VenuePlaceAnswers = {
    name,
    location,
    geography,
    phone,
    email,
    website,
    links: photos.flatMap((photo) =>
      photo.kind === "link" ? [{ id: photo.id, url: photo.url }] : [],
    ),
    files: reselectPhotos ? lostFiles : chosenFiles,
  };
  return { questions, submission, rows, name, answers, reselectPhotos };
}
