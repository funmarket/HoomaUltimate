import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useHoomaFrontend } from "../context";
import { HoomaApiError } from "../http";
import { createRideApi } from "./api";
import { RideProductFormFields } from "./RideProductFormFields";
import { RideProductReview } from "./RideProductReview";
import { prepareRideProductDraft, type RideProductDraft } from "./ride-product-draft";
import { rideProductDetailHref } from "./ride-product-form-navigation";
import { rideProductCopy } from "./ride-product-presentation";
import { errorMessage } from "./ride-view-model";
import { clearRideCreationOperation, rideCreationOperation } from "./ride-creation-operation";

const control = "hooma-outline-control";
type Prepared = ReturnType<typeof prepareRideProductDraft>;

export function RideProductWriter({
  initial,
  recordId,
  cancelHref,
}: {
  initial: RideProductDraft;
  recordId?: string;
  cancelHref: string;
}) {
  const navigate = useNavigate();
  const location = useLocation();
  const { transport, authenticationHref } = useHoomaFrontend();
  const api = useMemo(() => createRideApi(transport), [transport]);
  const [draft, setDraft] = useState(initial);
  const [photo, setPhoto] = useState<File | null>(null);
  const [prepared, setPrepared] = useState<Prepared>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [authRequired, setAuthRequired] = useState(false);
  const [savedId, setSavedId] = useState("");
  const saving = useRef(false);
  const saved = useRef("");
  const active = useRef(false);
  const reviewHeading = useRef<HTMLHeadingElement>(null);
  const reviewing = location.state?.rideProductReview === true && Boolean(prepared);
  const title = rideProductCopy[draft.productId].title;

  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  useEffect(() => {
    if (reviewing) reviewHeading.current?.focus();
  }, [reviewing]);

  function showError(reason: unknown, fallback: string) {
    if (!active.current) return;
    setError(errorMessage(reason, fallback));
    setAuthRequired(reason instanceof HoomaApiError && reason.status === 401);
  }

  function review(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving.current || saved.current) return;
    setError("");
    setAuthRequired(false);
    try {
      const command = prepareRideProductDraft(draft, recordId ? initial : undefined);
      if (
        photo &&
        (!["image/jpeg", "image/png", "image/webp"].includes(photo.type) ||
          photo.size > 5 * 1024 * 1024)
      ) {
        throw new Error("Select a JPEG, PNG or WebP vehicle photo no larger than 5 MiB.");
      }
      setPrepared(command);
      navigate(location.pathname + location.search, { state: { rideProductReview: true } });
    } catch (reason) {
      showError(reason, "Check the Ride details before continuing.");
    }
  }

  function viewSaved(id: string) {
    if (active.current) navigate(rideProductDetailHref(draft.actor, id), { replace: true });
  }

  async function save(command: Prepared) {
    if (command.mode === "create") {
      const operationId = await rideCreationOperation(command);
      return command.actor === "OFFER"
        ? api.products.createOffer(command.payload, operationId)
        : api.products.createRequest(command.payload, operationId);
    }
    if (!recordId) throw new Error("The Ride being edited is unavailable.");
    return command.actor === "OFFER"
      ? api.products.updateOffer(recordId, command.payload)
      : api.products.updateRequest(recordId, command.payload);
  }

  async function submit() {
    if (!prepared || saving.current || saved.current) return;
    saving.current = true;
    setBusy(true);
    setError("");
    setAuthRequired(false);
    try {
      const result = await save(prepared);
      if (prepared.mode === "create") {
        const operationId = await rideCreationOperation(prepared);
        clearRideCreationOperation(operationId);
      }
      saved.current = result.id;
      if (active.current) setSavedId(result.id);
      if (draft.actor === "OFFER" && photo) await api.replaceOfferVehiclePhoto(result.id, photo);
      viewSaved(result.id);
    } catch (reason) {
      showError(
        reason,
        saved.current ? "Vehicle photo could not be saved." : "Unable to save this Ride.",
      );
    } finally {
      saving.current = false;
      if (active.current) setBusy(false);
    }
  }

  async function retryPhoto() {
    if (!photo || !saved.current || saving.current) return;
    saving.current = true;
    setBusy(true);
    setError("");
    setAuthRequired(false);
    try {
      await api.replaceOfferVehiclePhoto(saved.current, photo);
      viewSaved(saved.current);
    } catch (reason) {
      showError(reason, "Vehicle photo could not be saved.");
    } finally {
      saving.current = false;
      if (active.current) setBusy(false);
    }
  }

  const signIn = authRequired ? authenticationHref(location.pathname + location.search) : null;
  return (
    <div className="hooma-lane--content">
      <section className="ride-page ride-hub ride-product-form">
        <header>
          <p className="eyebrow">{draft.actor === "OFFER" ? "Offer seats" : "Request a lift"}</p>
          <h1>
            {recordId ? "Edit" : "Create"} {title}
          </h1>
        </header>
        {error ? (
          <p className="ride-state panel error" role="alert">
            {error}
          </p>
        ) : null}
        {signIn ? (
          <Link className={control} to={signIn}>
            Sign in
          </Link>
        ) : null}
        {savedId ? (
          <section aria-label="Ride saved">
            <h2>Ride saved</h2>
            {photo ? (
              <p>
                {busy
                  ? "Saving the vehicle photo…"
                  : "The Ride is saved. The vehicle photo was not saved."}
              </p>
            ) : null}
            <div className="ride-hub__feed-controls">
              {photo && !busy ? (
                <button type="button" className={control} onClick={() => void retryPhoto()}>
                  Retry vehicle photo
                </button>
              ) : null}
              <Link className={control} to={rideProductDetailHref(draft.actor, savedId)}>
                View saved Ride
              </Link>
            </div>
          </section>
        ) : reviewing ? (
          <section className="ride-product-form__section">
            <h2 ref={reviewHeading} tabIndex={-1}>
              Review Ride
            </h2>
            <RideProductReview draft={draft} photo={photo} />
            <div className="ride-hub__feed-controls">
              <button
                type="button"
                className={control}
                disabled={busy}
                onClick={() => {
                  setError("");
                  navigate(-1);
                }}
              >
                Back to editing
              </button>
              <button
                type="button"
                className={control}
                disabled={busy}
                onClick={() => void submit()}
              >
                {busy ? "Saving…" : recordId ? "Save changes" : "Publish Ride"}
              </button>
            </div>
          </section>
        ) : (
          <form className="ride-product-form__section" onSubmit={review} noValidate>
            <RideProductFormFields
              draft={draft}
              onChange={(value) => {
                setPrepared(undefined);
                setDraft(value);
              }}
              disabled={busy}
              photo={photo}
              onPhotoChange={(value) => {
                setPrepared(undefined);
                setPhoto(value);
              }}
            />
            <div className="ride-hub__feed-controls">
              <Link className={control} to={cancelHref}>
                Cancel
              </Link>
              <button type="submit" className={control} disabled={busy}>
                Review Ride
              </button>
            </div>
          </form>
        )}
      </section>
    </div>
  );
}
