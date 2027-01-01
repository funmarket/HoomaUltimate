import { contactPhoneSchema } from "@hooma/contracts/places";
import { useEffect, useMemo, useRef, useState } from "react";
import { PHONE_CALLING_CODES } from "./phone-calling-codes";

export function GuidedPhoneField({
  name,
  country,
  value,
  onChange,
  language,
  countryLabel,
  chooseCountry,
  phoneLabel,
  help,
  invalidLabel,
}: {
  readonly name: string;
  readonly country?: string | null;
  readonly value: string;
  readonly onChange: (phone: string) => void;
  readonly language: string;
  readonly countryLabel: string;
  readonly chooseCountry: string;
  readonly phoneLabel: string;
  readonly help: string;
  readonly invalidLabel: string;
}) {
  function deviceRegion() {
    if (typeof navigator === "undefined") return "";
    for (const language of navigator.languages ?? []) {
      try {
        const code = new Intl.Locale(language).region;
        if (code && PHONE_CALLING_CODES[code]) return code;
      } catch {
        /* unsupported device locale */
      }
    }
    return "";
  }
  const initialPrefix = value.trim().startsWith("+")
    ? Object.entries(PHONE_CALLING_CODES).filter(([, prefix]) =>
        value.trim().startsWith("+" + prefix),
      )
    : [];
  const initialCountry = initialPrefix.length === 1 ? (initialPrefix[0]?.[0] ?? "") : "";
  const [region, setRegion] = useState(initialCountry);
  const [editedRegion, setEditedRegion] = useState(Boolean(initialCountry));
  const [raw, setRaw] = useState(value);
  const field = useRef<HTMLInputElement>(null);
  const defaultRegion =
    country && PHONE_CALLING_CODES[country] ? country : country === null ? deviceRegion() : "";
  const selected = editedRegion ? region : defaultRegion;
  const regions = useMemo(() => {
    const names = new Intl.DisplayNames([language], { type: "region" });
    return Object.entries(PHONE_CALLING_CODES)
      .map(([code, prefix]) => ({
        code,
        prefix,
        label: names.of(code) ?? code,
      }))
      .sort((a, b) => a.label.localeCompare(b.label, language));
  }, [language]);
  const clean = raw.replace(/[ .()-]/g, "");
  const prefixed = clean.startsWith("+")
    ? clean
    : selected && clean
      ? `+${PHONE_CALLING_CODES[selected]}${clean}`
      : "";
  const parsed = contactPhoneSchema.safeParse(prefixed);
  const valid = Boolean(
    selected &&
    parsed.success &&
    prefixed.startsWith("+" + PHONE_CALLING_CODES[selected]) &&
    prefixed.length > 1 + String(PHONE_CALLING_CODES[selected]).length + 3,
  );
  useEffect(() => {
    field.current?.setCustomValidity(raw && !valid ? invalidLabel : "");
    onChange(valid ? prefixed : "");
  }, [raw, valid, prefixed, invalidLabel, onChange]);
  function enter(next: string) {
    setRaw(next);
    const digits = next.replace(/[ .()-]/g, "");
    if (
      digits.startsWith("+") &&
      !(selected && digits.startsWith("+" + PHONE_CALLING_CODES[selected]))
    ) {
      const matches = regions.filter(({ prefix }) => digits.startsWith("+" + prefix));
      const longest = Math.max(...matches.map(({ prefix }) => String(prefix).length));
      const possible = matches.filter(({ prefix }) => String(prefix).length === longest);
      if (possible.length === 1) {
        setRegion(possible[0]!.code);
        setEditedRegion(true);
      }
    }
  }
  return (
    <div className="venue-prototype-fields">
      <label className="venue-prototype-field">
        <span>{countryLabel}</span>
        <select
          required
          value={selected}
          onChange={(event) => {
            setRegion(event.currentTarget.value);
            setEditedRegion(true);
          }}
        >
          <option value="">{chooseCountry}</option>
          {regions.map(({ code, prefix, label }) => (
            <option key={code} value={code}>
              {label} (+{prefix})
            </option>
          ))}
        </select>
      </label>
      <label className="venue-prototype-field">
        <span>{phoneLabel}</span>
        <input
          ref={field}
          type="tel"
          required
          inputMode="tel"
          autoComplete="tel"
          value={raw}
          maxLength={40}
          onChange={(event) => enter(event.currentTarget.value)}
        />
      </label>
      <input type="hidden" name={name} value={valid ? prefixed : ""} />
      <p className="venue-prototype-note">{help}</p>
    </div>
  );
}
