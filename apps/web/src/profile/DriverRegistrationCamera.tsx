import { useEffect, useId, useRef, useState } from "react";
import type { RideDriverRegistrationSlot } from "@hooma/contracts/rides";

const supportedRoute =
  "Open HOOMA in your phone’s browser, sign in to the same account, and return to Profile → Driver Card.";

function cameraError(reason: unknown): string {
  switch (reason instanceof Error ? reason.name : "") {
    case "NotAllowedError":
      return "Camera access was blocked. Allow it in your browser or phone settings, then retry.";
    case "NotFoundError":
    case "OverconstrainedError":
      return "No usable camera was found on this device.";
    case "NotReadableError":
      return "The camera could not start. Close other apps that are using it, then retry.";
    default:
      return "The camera could not start. Try again.";
  }
}

export function DriverRegistrationCamera({
  slot,
  label,
  hasSavedPhoto,
  onSave,
  onClose,
}: {
  slot: RideDriverRegistrationSlot;
  label: string;
  hasSavedPhoto: boolean;
  onSave: (photo: File) => Promise<void>;
  onClose: () => void;
}) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const request = useRef(0);
  const saving = useRef(false);
  const opening = useRef(false);
  const [stage, setStage] = useState<
    "idle" | "opening" | "live" | "capturing" | "preview" | "error"
  >("idle");
  const [photo, setPhoto] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  function release() {
    stream.current?.getTracks().forEach((track) => track.stop());
    stream.current = null;
    if (video.current) video.current.srcObject = null;
  }

  async function start() {
    if (opening.current) return;
    const attempt = ++request.current;
    release();
    setPhoto(null);
    setError("");
    setStage("opening");
    if (!navigator.mediaDevices?.getUserMedia || typeof dialog.current?.showModal !== "function") {
      setStage("error");
      setError("Direct camera capture is unavailable in this browser or app.");
      return;
    }
    opening.current = true;
    try {
      const next = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          facingMode: { ideal: slot === "FACE" ? "user" : "environment" },
          width: { ideal: 1920 },
          height: { ideal: 1080 },
        },
      });
      const player = video.current;
      if (attempt !== request.current || !player || document.hidden) {
        next.getTracks().forEach((track) => track.stop());
        return;
      }
      stream.current = next;
      for (const track of next.getVideoTracks()) {
        track.addEventListener(
          "ended",
          () => {
            if (request.current !== attempt || stream.current !== next) return;
            request.current += 1;
            release();
            setStage("error");
            setError("The camera disconnected. Reopen it to try again.");
          },
          { once: true },
        );
      }
      player.srcObject = next;
      await player.play();
      if (attempt === request.current && stream.current === next) setStage("live");
    } catch (reason) {
      if (attempt !== request.current) return;
      release();
      setStage("error");
      setError(cameraError(reason));
    } finally {
      if (attempt === request.current) opening.current = false;
    }
  }

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (typeof element.showModal === "function") element.showModal();
    else element.setAttribute("open", "");
    const onHidden = () => {
      if (!document.hidden || (!stream.current && !opening.current)) return;
      request.current += 1;
      opening.current = false;
      release();
      setStage("error");
      setError("The camera closed when you left HOOMA. Reopen it to continue.");
    };
    document.addEventListener("visibilitychange", onHidden);
    return () => {
      request.current += 1;
      release();
      document.removeEventListener("visibilitychange", onHidden);
      if (typeof element.close === "function" && element.open) element.close();
    };
  }, []);

  useEffect(() => {
    if (!photo) return;
    const url = URL.createObjectURL(photo);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);

  async function takePhoto() {
    const player = video.current;
    if (!player || !stream.current || stage !== "live") return;
    if (player.readyState < 2 || !player.videoWidth || !player.videoHeight) {
      setError("The camera is still focusing. Try again in a moment.");
      return;
    }
    const attempt = request.current;
    const canvas = document.createElement("canvas");
    const scale = Math.min(1, 2048 / Math.max(player.videoWidth, player.videoHeight));
    canvas.width = Math.max(1, Math.round(player.videoWidth * scale));
    canvas.height = Math.max(1, Math.round(player.videoHeight * scale));
    setStage("capturing");
    setError("");
    try {
      const context = canvas.getContext("2d");
      if (!context) throw new Error();
      context.drawImage(player, 0, 0, canvas.width, canvas.height);
      release();
      const data = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, "image/jpeg", 0.9),
      );
      if (attempt !== request.current) return;
      if (!data?.size || data.type !== "image/jpeg")
        throw new Error("The photo could not be captured.");
      if (data.size > 5 * 1024 * 1024) throw new Error("The captured photo is larger than 5 MiB.");
      setPhoto(new File([data], "registration-photo.jpg", { type: data.type }));
      setStage("preview");
    } catch (reason) {
      if (attempt !== request.current) return;
      release();
      setStage("error");
      setError(
        reason instanceof Error && reason.message
          ? reason.message
          : "The photo could not be captured.",
      );
    } finally {
      canvas.width = canvas.height = 0;
    }
  }

  async function save() {
    if (!photo || saving.current) return;
    const attempt = request.current;
    saving.current = true;
    setBusy(true);
    setError("");
    try {
      await onSave(photo);
      if (attempt === request.current) onClose();
    } catch (reason) {
      if (attempt === request.current)
        setError(reason instanceof Error ? reason.message : "Photo couldn’t be saved. Try again.");
    } finally {
      saving.current = false;
      if (attempt === request.current) setBusy(false);
    }
  }

  // Start only from an explicit press, including on mobile browsers requiring user activation.
  return (
    <dialog
      className="driver-camera"
      aria-labelledby={id}
      ref={dialog}
      onCancel={(event) => {
        event.preventDefault();
        if (!saving.current) onClose();
      }}
    >
      <h3 id={id}>{label}</h3>
      <p>Take this photo with your camera. It stays private.</p>
      <video
        ref={video}
        autoPlay
        muted
        playsInline
        hidden={stage !== "live"}
        aria-label="Live camera"
      />
      {stage === "preview" && preview ? <img src={preview} alt={`New ${label} preview`} /> : null}
      {stage === "opening" ? <p role="status">Opening camera…</p> : null}
      {stage === "capturing" ? <p role="status">Preparing preview…</p> : null}
      {error ? (
        <p role="alert">
          {error}{" "}
          {stage === "preview" && hasSavedPhoto ? "Your previous photo is still saved." : ""}
        </p>
      ) : null}
      {stage === "error" ? <p>{supportedRoute}</p> : null}
      <div className="driver-camera__actions">
        <button type="button" disabled={busy} onClick={onClose}>
          Cancel
        </button>
        {stage === "live" ? (
          <button type="button" data-light-action="positive" onClick={() => void takePhoto()}>
            Capture photo
          </button>
        ) : null}
        {stage === "preview" ? (
          <>
            <button type="button" disabled={busy} onClick={() => void start()}>
              Retake
            </button>
            <button
              type="button"
              disabled={busy}
              data-light-action="positive"
              onClick={() => void save()}
            >
              {busy ? "Saving…" : "Save photo"}
            </button>
          </>
        ) : null}
        {stage === "idle" || stage === "error" ? (
          <button type="button" data-light-action="positive" onClick={() => void start()}>
            {stage === "error" ? "Retry camera" : "Open camera"}
          </button>
        ) : null}
      </div>
    </dialog>
  );
}
