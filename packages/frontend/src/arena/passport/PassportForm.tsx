import { useState, type FormEvent, type ReactElement } from "react";
import {
  arenaPassportUpdateSchema,
  type ArenaOwnPassport,
  type ArenaPassportFields,
  type ArenaPassportUpdate,
} from "@hooma/contracts/arena-passport";
import type { AthletesSport } from "@hooma/contracts/athletes";
import { COUNTRIES } from "../../athletes/directory/country-names";
import { sportLabel, sports } from "../../athletes/sports";
import { useHoomaFrontend } from "../../context";
import { PlayChoices } from "../../events/PlayChoices";
import { PlayFlowDialog } from "../../events/PlayFlowDialog";
import { PlayStep, PlayStepFlow } from "../../events/PlayStepFlow";
import { PlaySwitch } from "../../events/PlaySwitch";
import type { ArenaPassportApi } from "./arena-passport-api";
import { LEVELS } from "./passport-text";
import "../arena-form.css";

export const PASSPORT_PARTS = ["profile", "performance", "about", "details"] as const;
export type PassportPart = (typeof PASSPORT_PARTS)[number];

const list = (value: string) =>
  value
    .split(/[,،;\n]/)
    .map((one) => one.trim())
    .filter(Boolean);

/** What the form holds for each part, as HOOMA stores it. */
const readPart: Record<
  PassportPart,
  (data: FormData, sports: readonly AthletesSport[]) => ArenaPassportUpdate
> = {
  profile: (data) => ({
    sports: data.getAll("sports") as AthletesSport[],
    city: text(data, "city"),
    country: (text(data, "country") || null) as ArenaPassportFields["country"],
    openToOpportunities: data.has("openToOpportunities"),
    club: text(data, "club"),
    level: (text(data, "level") || null) as ArenaPassportFields["level"],
    disciplines: list(text(data, "disciplines")),
    languages: list(text(data, "languages")),
  }),
  performance: (data, sports) => ({
    bestResult: text(data, "bestResult"),
    personalBests: sports.flatMap((sport) => {
      const result = text(data, `best-${sport}`).trim();
      return result ? [{ sport, result }] : [];
    }),
  }),
  about: (data) => ({
    hobbies: list(text(data, "hobbies")),
    hero: text(data, "hero"),
    story: text(data, "story"),
  }),
  details: (data) => ({
    birthDate: text(data, "birthDate") || null,
    showAge: data.has("showAge"),
    heightCm: Number(text(data, "heightCm")) || null,
    weightKg: Number(text(data, "weightKg")) || null,
    showMeasurements: data.has("showMeasurements"),
  }),
};
/** What to put right, for the few answers a field cannot refuse by itself. */
const corrections: Partial<Record<keyof ArenaPassportFields, string>> = {
  disciplines: "Give at most 6 disciplines, each up to 40 letters.",
  languages: "Give at most 8 languages, each up to 40 letters.",
  hobbies: "Give at most 8 hobbies, each up to 40 letters.",
  birthDate: "Check the birth date.",
};
const text = (data: FormData, name: string) => String(data.get(name) ?? "");

/** One screen per part of the Passport: all of them, or only the one that was tapped. */
export function PassportForm({
  api,
  own,
  parts,
  onClose,
  onSaved,
}: {
  readonly api: ArenaPassportApi;
  readonly own: ArenaOwnPassport;
  readonly parts: readonly PassportPart[];
  readonly onClose: () => void;
  readonly onSaved: (own: ArenaOwnPassport) => void;
}) {
  const { protectedError } = useHoomaFrontend();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const { fields } = own;
  const chosen = own.passport.sports;

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const data = new FormData(event.currentTarget);
    const input: ArenaPassportUpdate = Object.assign(
      {},
      ...parts.map((part) => readPart[part](data, chosen)),
    );
    const checked = arenaPassportUpdateSchema.safeParse(input);
    const wrong = checked.error?.issues[0]?.path[0] as keyof ArenaPassportFields | undefined;
    setError(wrong ? (corrections[wrong] ?? "Check what you wrote.") : "");
    if (wrong) return;
    setPending(true);
    try {
      onSaved(await api.save(input));
    } catch (reason) {
      setError(protectedError(reason, "Unable to save your Passport"));
      setPending(false);
    }
  }

  const screens: Record<PassportPart, ReactElement> = {
    profile: (
      <PlayStep key="profile" id="profile" title="Your sporting profile">
        <fieldset className="play-group">
          <legend>Sports</legend>
          <div className="play-options play-options--pills">
            {sports.map(({ value, label }) => (
              <label key={value} className="play-option">
                <input
                  type="checkbox"
                  name="sports"
                  value={value}
                  defaultChecked={chosen.includes(value)}
                />
                <span>{label}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <Field name="club" label="Club" value={fields.club} max={80} hint="Empty: Independent" />
        <PlayChoices
          legend="Level"
          name="level"
          layout="pills"
          options={[{ value: "", label: "Not shown" }, ...LEVELS]}
          defaultValue={fields.level ?? ""}
        />
        <Field
          name="disciplines"
          label="Disciplines"
          value={fields.disciplines.join(", ")}
          max={250}
          hint="Up to 6, with commas between them"
        />
        <Field
          name="languages"
          label="Languages"
          value={fields.languages.join(", ")}
          max={330}
          hint="Up to 8, with commas between them"
        />
        <Field name="city" label="City" value={fields.city} max={80} />
        <label className="play-field">
          <span>
            Country <small>(optional)</small>
          </span>
          <select className="play-input" name="country" defaultValue={fields.country ?? ""}>
            <option value="">Not shown</option>
            {COUNTRIES.map(({ value, label }) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <PlaySwitch
          name="openToOpportunities"
          label="Open to opportunities"
          help="Clubs, coaches and sponsors see a green label on your Passport."
          defaultChecked={fields.openToOpportunities}
        />
      </PlayStep>
    ),
    performance: (
      <PlayStep key="performance" id="performance" title="Your best results">
        <Field
          name="bestResult"
          label="Best result"
          value={fields.bestResult}
          max={120}
          hint="For example: Regional finalist"
        />
        {chosen.map((sport) => (
          <Field
            key={sport}
            name={`best-${sport}`}
            label={`Personal best · ${sportLabel(sport)}`}
            value={fields.personalBests.find((one) => one.sport === sport)?.result ?? null}
            max={80}
          />
        ))}
        <p className="play-hint">Everyone sees these marked “Unverified”.</p>
      </PlayStep>
    ),
    about: (
      <PlayStep key="about" id="about" title="About you">
        <Field
          name="hobbies"
          label="Hobbies"
          value={fields.hobbies.join(", ")}
          max={330}
          hint="Up to 8, with commas between them"
        />
        <Field name="hero" label="Sporting hero" value={fields.hero} max={80} />
        <label className="play-field">
          <span>
            My story <small>(optional)</small>
          </span>
          <textarea
            className="play-input"
            name="story"
            rows={6}
            maxLength={1000}
            dir="auto"
            defaultValue={fields.story ?? ""}
          />
        </label>
      </PlayStep>
    ),
    details: (
      <PlayStep key="details" id="details" title="Additional details">
        <Field
          name="birthDate"
          label="Birth date"
          type="date"
          value={fields.birthDate}
          hint="Only you ever see the date."
        />
        <PlaySwitch name="showAge" label="Show my age" defaultChecked={fields.showAge} />
        <div className="arena-form__time">
          <Field
            name="heightCm"
            label="Height, cm"
            type="number"
            value={fields.heightCm}
            range={[80, 260]}
          />
          <Field
            name="weightKg"
            label="Weight, kg"
            type="number"
            value={fields.weightKg}
            range={[15, 350]}
          />
        </div>
        <PlaySwitch
          name="showMeasurements"
          label="Show my measurements"
          defaultChecked={fields.showMeasurements}
        />
      </PlayStep>
    ),
  };

  return (
    <PlayFlowDialog open tone="passport" label="Edit Passport" onClose={onClose}>
      <form className="arena-form" onSubmit={(event) => void save(event)}>
        <PlayStepFlow
          overlay
          onExit={onClose}
          alert={error || null}
          publish={{ label: pending ? "Saving…" : "Save", pending }}
        >
          {parts.map((part) => screens[part])}
        </PlayStepFlow>
      </form>
    </PlayFlowDialog>
  );
}

function Field({
  name,
  label,
  value,
  type = "text",
  max,
  range,
  hint,
}: {
  readonly name: string;
  readonly label: string;
  readonly value: string | number | null;
  readonly type?: "text" | "date" | "number";
  readonly max?: number;
  readonly range?: readonly [number, number];
  readonly hint?: string;
}) {
  return (
    <label className="play-field">
      <span>
        {label} <small>(optional)</small>
      </span>
      <input
        className="play-input"
        name={name}
        type={type}
        maxLength={max}
        {...(type === "text" ? { dir: "auto" as const } : {})}
        {...(range ? { min: range[0], max: range[1], inputMode: "numeric" as const } : {})}
        {...(type === "date" ? { max: new Date().toISOString().slice(0, 10) } : {})}
        defaultValue={value ?? ""}
      />
      {hint ? <small className="play-hint">{hint}</small> : null}
    </label>
  );
}
