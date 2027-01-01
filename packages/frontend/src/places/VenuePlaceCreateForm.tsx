import "../venues/venue-guided.css";
import "./venue-place-create.css";
import { useState, type FormEvent, type ReactNode } from "react";
import {
  MapPin,
  Phone,
  Mail,
  Globe,
  Image as Photo,
  CheckCircle,
  ChevronRight,
} from "lucide-react";
import { VenueStep, VenueGuide } from "../venues/VenueGuide";
import { GuidedPhoneField } from "../forms/GuidedPhoneField";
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

export function VenuePlaceCreateForm({
  onExit,
  error,
  pending,
  maxImages,
  onSubmit,
  initialPlace,
  galleryEditor,
}: {
  readonly onExit: () => void;
  readonly error: string;
  readonly pending: boolean;
  readonly maxImages: number;
  readonly onSubmit: (value: VenuePlaceSubmission) => Promise<void>;
  readonly initialPlace?: PlaceManagementState;
  readonly galleryEditor?: ReactNode;
}) {
  const { t, language } = useVenuesText();
  const [name, setName] = useState(initialPlace?.name ?? "");
  const [location, setLocation] = useState<PlaceLocationDraft>({
    address: initialPlace?.address ?? "",
    latitude: initialPlace?.latitude?.toString() ?? "",
    longitude: initialPlace?.longitude?.toString() ?? "",
  });
  const [geography, setGeography] = useState<VenuePlaceGeography>({
    city: initialPlace?.city ?? "",
    countryCode: initialPlace?.countryCode ?? "",
    houma: initialPlace?.houma ?? "",
  });
  const [phone, setPhone] = useState(initialPlace?.phone ?? "");
  const [email, setEmail] = useState(initialPlace?.email ?? "");
  const [website, setWebsite] = useState(initialPlace?.websiteUrl ?? "");
  const [photos, setPhotos] = useState<VenuePlacePhoto[]>([]);
  const [step, setStep] = useState("location");
  const [edit, setEdit] = useState<string>();
  const [localError, setLocalError] = useState("");
  const section = t("sectionPlace");
  async function publish(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || step !== "review") return;
    const valid = contactPhoneSchema.safeParse(phone);
    if (!valid.success) {
      setEdit("phone");
      setLocalError(t("invalid"));
      return;
    }
    if (
      !name.trim() ||
      !location.address.trim() ||
      !geography.city.trim() ||
      !geography.countryCode
    ) {
      setEdit("location");
      setLocalError(t("invalid"));
      return;
    }
    if (!initialPlace && photos.length < 3) {
      setEdit("photos");
      setLocalError(t("venuePhotoCount"));
      return;
    }
    const urls = photos.flatMap((photo) => (photo.kind === "link" ? [photo.url] : []));
    const files = photos.flatMap((photo) => (photo.kind === "file" ? [photo.file] : []));
    setLocalError("");
    await onSubmit({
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
    });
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
  return (
    <form className="venues-flow venue-place-create" onSubmit={(event) => void publish(event)}>
      <VenueGuide
        progressOffset={initialPlace ? 0 : 1}
        presentation={{
          title: t(initialPlace ? "edit" : "add"),
          closeLabel: t("closeFlow"),
          sections: [section, t("sectionOperating"), t("sectionSafety"), t("sectionOffer")],
        }}
        publish={{ label: t(initialPlace ? "savePlace" : "placeSubmit"), pending }}
        requestedStep={edit}
        onStepChange={(id) => {
          setStep(id);
          setEdit(undefined);
        }}
        onExit={onExit}
        alert={error || localError}
      >
        <VenueStep
          id="location"
          title={t("venueWhere")}
          section={section}
          contextIcon={<MapPin size={18} />}
        >
          <VenuePlaceLocationStep
            active={step === "location"}
            name={name}
            onName={setName}
            location={location}
            onLocation={setLocation}
            geography={geography}
            onGeography={setGeography}
          />
        </VenueStep>
        <VenueStep
          id="phone"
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
          title={t("venueWhichPhotos")}
          section={section}
          contextIcon={<Photo size={18} />}
        >
          {galleryEditor ?? (
            <VenuePlacePhotosStep photos={photos} onChange={setPhotos} maxImages={maxImages} />
          )}
        </VenueStep>
        <VenueStep
          id="review"
          title={t("placeReview")}
          section={section}
          contextIcon={<CheckCircle size={18} />}
        >
          <section className="venues-review__rows">
            {rows.map(([id, label, value], index) => (
              <button
                type="button"
                key={index}
                className="venues-review__row"
                onClick={() => setEdit(id)}
              >
                <span>
                  <small>{label}</small>
                  <strong dir="auto">{value}</strong>
                </span>
                <ChevronRight size={18} />
              </button>
            ))}
          </section>
          {!initialPlace ? (
            <>
              <p className="venue-prototype-note">{t("placeReviewNote")}</p>
              <label className="venues-check">
                <input type="checkbox" required />
                {t("placeOwnerConfirm")}
              </label>
            </>
          ) : null}
        </VenueStep>
      </VenueGuide>
    </form>
  );
}
