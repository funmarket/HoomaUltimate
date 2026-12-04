import { useEffect, useMemo, useRef } from "react";

export function RideVehiclePhotoSelector({
  file,
  onChange,
  disabled = false,
  label = "Optional vehicle photo",
}: {
  readonly file: File | null;
  readonly onChange: (file: File | null) => void;
  readonly disabled?: boolean;
  readonly label?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const preview = useMemo(() => {
    if (!file) return null;
    try {
      return URL.createObjectURL(file);
    } catch {
      return null;
    }
  }, [file]);
  useEffect(() => {
    if (!file && input.current) input.current.value = "";
  }, [file]);
  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview);
    },
    [preview],
  );
  return (
    <div>
      {preview ? (
        <img className="ride-photo-preview" src={preview} alt="Selected vehicle preview" />
      ) : null}
      <label className="ride-field">
        <span>{label}</span>
        <input
          ref={input}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          capture="environment"
          disabled={disabled}
          onChange={(event) => onChange(event.target.files?.[0] ?? null)}
        />
      </label>
      {file ? (
        <>
          <p className="ride-product-file-name">{file.name} selected</p>
          <button
            className="ride-button"
            type="button"
            disabled={disabled}
            onClick={() => {
              if (input.current) input.current.value = "";
              onChange(null);
            }}
          >
            Remove selected photo
          </button>
        </>
      ) : null}
    </div>
  );
}
