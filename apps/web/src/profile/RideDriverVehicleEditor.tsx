import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import {
  RIDE_REGISTRATION_COUNTRY_CODES,
  RIDE_DRIVER_REGISTRATION_SLOTS,
  RIDE_DRIVER_DISPLAY_POLICY_VERSION,
  RIDE_DRIVER_SAFETY_VERSION,
  rideContactPhoneSchema,
  rideDriverRegistrationDraftSchema,
  type RideDriverRegistration,
  type RideDriverRegistrationSlot,
} from "@hooma/contracts/rides";
import {
  CarIcon,
  RidePhoneVerify,
  type createProfileApi,
  type createRideApi,
} from "@hooma/frontend/profile";
import { DriverRegistrationPhotoTile } from "./DriverRegistrationPhotoTile";
import { DriverRegistrationProgress } from "./DriverRegistrationProgress";
import { DriverRegistrationContact } from "./DriverRegistrationContact";
import { DriverRegistrationCamera } from "./DriverRegistrationCamera";
import { DriverRegistrationVisibility, LegacyVehiclePhoto } from "./DriverRegistrationPreferences";
import "@fontsource/saira-semi-condensed/latin-600.css";
import "@fontsource/saira-semi-condensed/latin-700.css";
import "./profile.css";
import "./driver-registration.css";
import { ProfileCrest, ProfileIcon, ProfileStadiumHeading } from "./ProfileArtwork";

type RideApi = ReturnType<typeof createRideApi>;
type ProfileApi = ReturnType<typeof createProfileApi>;
const labels: Record<RideDriverRegistrationSlot, string> = {
  FRONT: "Front",
  REAR: "Rear",
  LEFT: "Left side",
  RIGHT: "Right side",
  PLATE: "Vehicle plate",
  FACE: "Face photo",
};
const regionNames = new Intl.DisplayNames(["en"], { type: "region" });
const countries = RIDE_REGISTRATION_COUNTRY_CODES.map((code) => ({
  code,
  label: regionNames.of(code) ?? code,
})).sort((a, b) => a.label.localeCompare(b.label, "en"));
const blank = { make: "", model: "", year: "", color: "", country: "", plate: "", phone: "" };
const message = (cause: unknown, fallback: string) =>
  cause instanceof Error ? cause.message : fallback;

export function RideDriverVehicleEditor({
  rideApi,
  profileApi,
  back,
}: {
  rideApi: RideApi;
  profileApi: ProfileApi;
  back?: ReactNode;
}) {
  const [record, setRecord] = useState<RideDriverRegistration | null>(null);
  const [draft, setDraft] = useState(blank);
  const [loadError, setLoadError] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [accepted, setAccepted] = useState(false);
  const [share, setShare] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [captureSlot, setCaptureSlot] = useState<RideDriverRegistrationSlot | null>(null);
  const edited = useRef(false);
  const operation = useRef(false);
  const generation = useRef(0);

  const load = useCallback(async () => {
    const attempt = ++generation.current;
    setLoading(true);
    setLoadError("");
    try {
      const next = await rideApi.getDriverRegistration();
      if (attempt !== generation.current) return;
      setRecord(next);
      if (!edited.current)
        setDraft({
          make: next.profile?.make ?? "",
          model: next.profile?.model ?? "",
          year: next.profile?.year == null ? "" : String(next.profile.year),
          color: next.profile?.color ?? "",
          country: next.registrationCountry ?? "",
          plate: next.registrationPlate ?? "",
          phone: next.contactPhone ?? "",
        });
    } catch (cause) {
      if (attempt === generation.current) setLoadError(message(cause, "Please retry."));
    } finally {
      if (attempt === generation.current) setLoading(false);
    }
  }, [rideApi]);

  useEffect(() => {
    void load();
    return () => {
      generation.current += 1;
    };
  }, [load]);

  function parseDetails() {
    // A half-typed number is left out so it never blocks saving a photo or a draft.
    const phone = rideContactPhoneSchema.safeParse(draft.phone);
    return rideDriverRegistrationDraftSchema.safeParse({
      make: draft.make,
      model: draft.model,
      year: draft.year ? Number(draft.year) : null,
      color: draft.color.trim() || null,
      registrationCountry: draft.country.trim() || null,
      registrationPlate: draft.plate.trim() || null,
      ...(phone.success ? { contactPhone: phone.data } : {}),
    });
  }

  function details() {
    const result = parseDetails();
    if (!result.success) {
      const field = result.error.issues[0]?.path[0];
      throw new Error(
        field === "make" || field === "model"
          ? "Enter a vehicle make and model first."
          : field === "year"
            ? "Enter a valid vehicle year."
            : field === "registrationCountry"
              ? "Enter a valid two-letter registration country, such as TN or FR."
              : field === "registrationPlate"
                ? "Enter a valid registration plate using letters or numbers."
                : "Check the vehicle details.",
      );
    }
    return result.data;
  }

  async function run(task: () => Promise<void>, fallback: string) {
    if (operation.current || !record) return;
    operation.current = true;
    setBusy(true);
    setError("");
    setStatus("");
    try {
      await task();
    } catch (cause) {
      setError(message(cause, fallback));
    } finally {
      operation.current = false;
      setBusy(false);
    }
  }

  async function upload(slot: RideDriverRegistrationSlot, file: File) {
    if (!record || operation.current) throw new Error("Wait for the current change to finish.");
    if (!file.size || file.size > 5 * 1024 * 1024)
      throw new Error("Photo must be 5 MiB or smaller.");
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type))
      throw new Error("Choose a JPEG, PNG or WebP photo.");
    operation.current = true;
    setBusy(true);
    setError("");
    setStatus("");
    const attempt = generation.current;
    try {
      if (!record.profile || edited.current) {
        const saved = await rideApi.saveDriverRegistrationDraft(details());
        if (attempt !== generation.current) throw new Error("Registration session changed.");
        setRecord(saved);
        edited.current = false;
      }
      const saved = await rideApi.uploadDriverRegistrationPhoto(slot, file);
      if (attempt !== generation.current) throw new Error("Registration session changed.");
      setRecord(saved);
    } finally {
      operation.current = false;
      setBusy(false);
    }
  }

  async function finish() {
    await run(async () => {
      const input = details();
      if (!input.year || !input.color || !input.registrationCountry || !input.registrationPlate)
        throw new Error("Enter all vehicle details before completing registration.");
      if (record?.photos.length !== RIDE_DRIVER_REGISTRATION_SLOTS.length)
        throw new Error("Add all six required photos.");
      const phone = rideContactPhoneSchema.safeParse(draft.phone);
      if (!phone.success)
        throw new Error("Enter your phone number with its country code, such as +216 20 123 456.");
      if (!accepted) throw new Error("Read and accept the Driver Safety Commitment first.");
      const completed = await rideApi.completeDriverRegistration({
        ...input,
        contactPhone: phone.data,
        safetyVersion: RIDE_DRIVER_SAFETY_VERSION,
      });
      setRecord(completed);
      setDraft((old) => ({ ...old, phone: completed.contactPhone ?? old.phone }));
      edited.current = false;
      // Sharing is the driver's own choice; the card exists either way.
      if (share && completed.displayPolicyVersion !== RIDE_DRIVER_DISPLAY_POLICY_VERSION)
        setRecord(await rideApi.setDriverDisplayConsent(true));
      setAccepted(false);
      setStatus(
        "Driver Card registration complete. This does not verify your identity or change your driving permissions.",
      );
    }, "Registration could not be completed.");
  }

  const field = (key: keyof typeof blank, label: string, maxLength: number) => (
    <label>
      {label}
      <input
        value={draft[key]}
        maxLength={maxLength}
        inputMode={key === "year" ? "numeric" : "text"}
        autoComplete="off"
        onChange={(event) => {
          edited.current = true;
          const value = event.currentTarget.value;
          setDraft((old) => ({ ...old, [key]: key === "country" ? value.toUpperCase() : value }));
        }}
      />
    </label>
  );
  const needsVehicleBasics = !draft.make.trim() || !draft.model.trim();
  const tile = (slot: RideDriverRegistrationSlot) => (
    <DriverRegistrationPhotoTile
      key={slot}
      api={rideApi}
      slot={slot}
      label={labels[slot]}
      mediaId={record?.photos.find((photo) => photo.slot === slot)?.mediaId}
      disabled={!record || loading || busy || needsVehicleBasics}
      onCapture={() => setCaptureSlot(slot)}
    />
  );

  const vehicle = parseDetails();
  const readyVehicle =
    vehicle.success &&
    Boolean(
      vehicle.data.year &&
      vehicle.data.color &&
      vehicle.data.registrationCountry &&
      vehicle.data.registrationPlate,
    );

  return (
    <section className="driver-registration" aria-labelledby="driver-registration-title">
      <ProfileStadiumHeading
        title={<h1 id="driver-registration-title">Create Driver Card</h1>}
        back={back}
      >
        Set up your official HOOMA Driver Card with your vehicle details and private registration
        photos.
      </ProfileStadiumHeading>
      <section className="driver-credential" aria-label="Driver Card preview">
        <div className="driver-credential__rail">
          <img src="/brand/hooma-wordmark.webp" alt="HOOMA" width="180" height="52" />
          <span>DRIVER CARD</span>
          <ProfileCrest />
        </div>
        <div className="driver-credential__portrait" aria-hidden="true">
          <ProfileIcon name="profile" />
        </div>
        <div className="driver-credential__body">
          <p className="driver-credential__status">
            {record?.complete ? "Registration complete" : "Registration preview"}
          </p>
          {record?.profile ? (
            <>
              <h2>
                {record.profile.make} {record.profile.model}
              </h2>
              <p>{[record.profile.year, record.profile.color].filter(Boolean).join(" · ")}</p>
            </>
          ) : (
            <div
              className="driver-credential__lines"
              aria-label="Vehicle details appear here when saved"
            >
              <span />
              <span />
              <span />
            </div>
          )}
        </div>
        <img
          className="driver-credential__foil"
          src="/brand/profile/D02.webp"
          width="256"
          height="256"
          alt=""
        />
        <img
          className="driver-credential__vehicle"
          src="/brand/profile/D04.webp"
          width="480"
          height="160"
          alt=""
        />
      </section>
      <div className="driver-registration__trust">
        <ProfileIcon name="shield" />
        <p>Your six registration photos and plate details stay private.</p>
        <ProfileIcon name="info" />
      </div>
      {record ? (
        <DriverRegistrationProgress
          savedPhotos={record.photos.length}
          readyVehicle={readyVehicle}
          complete={record.complete}
        />
      ) : null}
      {loading ? <p role="status">Loading Ride details…</p> : null}
      {loadError ? (
        <p role="alert">
          Ride details could not be loaded: {loadError}{" "}
          <button type="button" disabled={loading} onClick={() => void load()}>
            Retry Ride details
          </button>
        </p>
      ) : null}
      <section className="driver-registration__photos" aria-labelledby="driver-card-photos">
        <header className="profile-panel-heading">
          <ProfileIcon name="camera" />
          <div>
            <h3 id="driver-card-photos">Upload Required Photos</h3>
            <p>Take clear, well-lit photos of you and your vehicle.</p>
          </div>
          {record ? <span role="status">{record.photos.length}/6 saved</span> : null}
        </header>
        {needsVehicleBasics ? (
          <p className="driver-registration__note">
            Enter the make and model in <a href="#vehicle-details">Vehicle Details</a> to unlock the
            camera.
          </p>
        ) : null}
        {captureSlot ? (
          <DriverRegistrationCamera
            key={captureSlot}
            slot={captureSlot}
            label={labels[captureSlot]}
            hasSavedPhoto={Boolean(record?.photos.some((photo) => photo.slot === captureSlot))}
            onSave={(file) => upload(captureSlot, file)}
            onClose={() => setCaptureSlot(null)}
          />
        ) : null}
        <div className="driver-registration__grid">
          {(
            ["FACE", ...RIDE_DRIVER_REGISTRATION_SLOTS.filter((slot) => slot !== "FACE")] as const
          ).map(tile)}
        </div>
      </section>
      <fieldset className="driver-registration__fields" id="vehicle-details" disabled={busy}>
        <legend className="visually-hidden">Vehicle Details</legend>
        <header className="profile-panel-heading">
          <CarIcon aria-hidden="true" />
          <div>
            <h3>Vehicle Details</h3>
            <p>Add your vehicle information for your Driver Card.</p>
          </div>
        </header>
        {field("make", "Vehicle make", 80)}
        {field("model", "Vehicle model", 80)}
        {field("year", "Manufacturing year", 4)}
        {field("color", "Vehicle color", 40)}
        <label>
          Registration country
          <select
            value={draft.country}
            onChange={(event) => {
              edited.current = true;
              const country = event.currentTarget.value;
              setDraft((old) => ({ ...old, country }));
            }}
          >
            <option value="">Choose country</option>
            {countries.map(({ code, label }) => (
              <option key={code} value={code}>
                {label}
              </option>
            ))}
          </select>
        </label>
        {field("plate", "Registration plate number", 32)}
        <small className="driver-registration__note">Plate information stays private.</small>
        <button
          type="button"
          className="driver-registration__text-action"
          disabled={!record || loading}
          onClick={() =>
            void run(async () => {
              setRecord(await rideApi.saveDriverRegistrationDraft(details()));
              edited.current = false;
              setStatus("Draft saved. You can finish later.");
            }, "Unable to save your draft.")
          }
        >
          Save draft
        </button>
      </fieldset>
      <DriverRegistrationContact
        phone={draft.phone}
        onPhone={(phone) => {
          edited.current = true;
          setDraft((old) => ({ ...old, phone }));
        }}
        shared={record?.displayPolicyVersion === RIDE_DRIVER_DISPLAY_POLICY_VERSION}
        share={share}
        onShare={setShare}
        // Typing before the saved card has loaded would stop the saved details filling in.
        disabled={busy || loading || !record}
      />
      <fieldset className="driver-registration__commitment" disabled={busy}>
        <legend>Driver Safety Commitment</legend>
        <ul>
          <li>Provide accurate vehicle and personal information.</li>
          <li>Drive responsibly and respect passenger safety.</li>
          <li>
            Passengers may report unsafe driving or inappropriate conduct. HOOMA administrators
            review reports.
          </li>
          <li>
            Confirmed incidents may lead to warnings, dangerous-driving strikes or bans. Three
            confirmed dangerous-driving strikes result in a driving ban through HOOMA.
          </li>
        </ul>
        <label>
          <input
            type="checkbox"
            checked={accepted}
            onChange={(event) => setAccepted(event.currentTarget.checked)}
          />{" "}
          I accept the Driver Safety Commitment
        </label>
      </fieldset>
      {status ? <p role="status">{status}</p> : null}
      <p className="driver-registration__disclaimer">
        Registration does not verify identity or a driving licence.
      </p>
      <footer className="driver-registration__footer">
        {error ? (
          <p role="alert" className="driver-registration__error">
            {error}
          </p>
        ) : null}
        <button
          className="driver-registration__submit"
          data-light-action="positive"
          type="button"
          disabled={!record || loading || busy}
          onClick={() => void finish()}
        >
          <ProfileIcon name="card" />
          {busy ? "Saving…" : record?.complete ? "Update Driver Card" : "Create Driver Card"}
          <ProfileIcon name="arrow" />
        </button>
      </footer>
      <DriverRegistrationVisibility api={profileApi} />
      {record?.profile ? (
        <details className="driver-registration__legacy">
          <summary>Default vehicle and Offer photo</summary>
          <p>
            This separate photo can be used for new Ride offers or shown via existing Public Profile
            preferences. None of your six registration photos are shared.
          </p>
          <LegacyVehiclePhoto
            key={record.profile.photoMediaId ?? "none"}
            api={rideApi}
            hasPhoto={Boolean(record.profile.photoMediaId)}
            busy={busy}
            onUpload={(file) =>
              run(async () => {
                await rideApi.uploadDriverProfilePhoto(file);
                setRecord(await rideApi.getDriverRegistration());
                setStatus("Default vehicle photo saved.");
              }, "Unable to upload the default vehicle photo.")
            }
            onRemove={() =>
              run(async () => {
                await rideApi.deleteDriverProfilePhoto();
                setRecord(await rideApi.getDriverRegistration());
                setStatus("Default vehicle photo removed.");
              }, "Unable to remove the default vehicle photo.")
            }
          />
          {confirmRemove ? (
            <div>
              <p>
                Remove your default vehicle and all private registration photos? Existing Ride
                offers will not change.
              </p>
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    await rideApi.deleteDriverProfile();
                    edited.current = false;
                    setConfirmRemove(false);
                    setAccepted(false);
                    await load();
                    setStatus("Default vehicle removed. Existing Ride offers are unchanged.");
                  }, "Unable to remove the default vehicle.")
                }
              >
                Confirm removal
              </button>
              <button type="button" onClick={() => setConfirmRemove(false)}>
                Cancel
              </button>
            </div>
          ) : (
            <button type="button" disabled={busy} onClick={() => setConfirmRemove(true)}>
              Remove default vehicle
            </button>
          )}
        </details>
      ) : null}
    </section>
  );
}
