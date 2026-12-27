import { useEffect, useState, type ReactNode } from "react";
import {
  ChevronDown,
  ChevronRight,
  Globe,
  Play,
  Shield,
  Star,
  Target,
  TriangleAlert,
} from "lucide-react";
import {
  ARENA_ADULT_AGE,
  ARENA_HIGHLIGHT_LIMIT,
  ageOn,
  type ArenaPassport,
  type ArenaPassportFields,
} from "@hooma/contracts/arena-passport";
import { sportLabel } from "../../athletes/sports";
import { levelLabel, measurementsText } from "./passport-text";
import type { PassportPart } from "./PassportForm";
import { PassportPicture } from "./PassportPicture";
import "./passport-parts.css";

/** Set for the athlete themselves, who also sees what is empty or hidden, and can change it. */
export type PassportOwner = {
  readonly fields: ArenaPassportFields;
  readonly onEdit: (part: PassportPart) => void;
  readonly onAddHighlight: () => void;
  readonly onRemoveHighlight: (id: string) => void;
  readonly busy: boolean;
};

/** Everything under the photo, in the order of the approved picture. */
export function PassportParts({
  passport,
  owner,
}: {
  readonly passport: ArenaPassport;
  readonly owner?: PassportOwner;
}) {
  const { age, heightCm, weightKg, highlights, personalBests } = passport;
  const facts = [
    { label: "Age", value: age, unit: "" },
    { label: "Height", value: heightCm, unit: "cm" },
    { label: "Weight", value: weightKg, unit: "kg" },
  ].filter(({ value }) => value !== null);
  const performs = Boolean(owner || passport.bestResult || personalBests.length);
  const sections = [
    { id: "overview", label: "Overview" },
    ...(performs ? [{ id: "performance", label: "Stats" }] : []),
    ...(owner || highlights.length ? [{ id: "highlights", label: "Media" }] : []),
  ];
  const edit = (part: PassportPart) => owner && (() => owner.onEdit(part));
  const hasAbout = Boolean(passport.hobbies.length || passport.hero || passport.story);
  return (
    <>
      <PassportTabs sections={sections} />
      <div id="passport-overview" className="passport__part">
        {facts.length ? (
          <dl className="passport__facts">
            {facts.map(({ label, value, unit }) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>
                  {value}
                  {unit ? <small> {unit}</small> : null}
                </dd>
              </div>
            ))}
          </dl>
        ) : null}
        <Card title="Sporting profile" onEdit={edit("profile")}>
          <dl>
            <div className="passport__sport">
              <dt>SPORT</dt>
              <dd>{passport.sports.map(sportLabel).join(" · ")}</dd>
            </div>
            <Row name="Club" icon={<Shield />} value={passport.club ?? "Independent"} />
            <Row
              name="Level"
              icon={<Star />}
              value={passport.level && levelLabel(passport.level)}
              onAdd={edit("profile")}
            />
            <Row
              name="Disciplines"
              icon={<Target />}
              value={passport.disciplines.join(" / ")}
              onAdd={edit("profile")}
            />
            <Row
              name="Languages"
              icon={<Globe />}
              value={passport.languages.join(" · ")}
              onAdd={edit("profile")}
            />
          </dl>
        </Card>
      </div>
      {performs ? (
        <Card id="passport-performance" title="Performance" onEdit={edit("performance")}>
          <dl>
            <Row
              name="Best result"
              value={passport.bestResult}
              unverified
              onAdd={edit("performance")}
            />
            {personalBests.map(({ sport, result }) => (
              <Row
                key={sport}
                name={`Personal best · ${sportLabel(sport)}`}
                value={result}
                unverified
              />
            ))}
            {personalBests.length ? null : (
              <Row
                name="Personal Best"
                value={null}
                add="Add sport-specific result"
                onAdd={edit("performance")}
              />
            )}
          </dl>
        </Card>
      ) : null}
      {owner || highlights.length ? (
        <Card id="passport-highlights" title="Highlights">
          {highlights.length ? (
            <ul className="passport__highlights">
              {highlights.map(({ id, title, link, coverUrl }) => (
                <li key={id}>
                  <a href={link} target="_blank" rel="noopener noreferrer">
                    <span className="passport__cover">
                      <PassportPicture src={coverUrl} />
                      <i aria-hidden="true">
                        <Play size={20} fill="currentColor" />
                      </i>
                    </span>
                    <span dir="auto">{title}</span>
                  </a>
                  {owner ? (
                    <button
                      type="button"
                      className="passport__add"
                      aria-label={`Remove ${title}`}
                      disabled={owner.busy}
                      onClick={() => owner.onRemoveHighlight(id)}
                    >
                      Remove
                    </button>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : null}
          {owner && highlights.length < ARENA_HIGHLIGHT_LIMIT ? (
            <button type="button" className="passport__add" onClick={owner.onAddHighlight}>
              Add a video
              <ChevronRight aria-hidden="true" size={18} />
            </button>
          ) : null}
        </Card>
      ) : null}
      {owner || hasAbout ? (
        <Card title="About me" onEdit={edit("about")}>
          {passport.story ? (
            <blockquote className="passport__quote" dir="auto">
              {passport.story}
            </blockquote>
          ) : null}
          <dl>
            <Row name="Hobbies" tags={passport.hobbies} onAdd={edit("about")} />
            <Row
              name="Sporting hero"
              tags={passport.hero ? [passport.hero] : []}
              onAdd={edit("about")}
            />
            {passport.story ? null : <Row name="My story" value={null} onAdd={edit("about")} />}
          </dl>
        </Card>
      ) : null}
      <AdditionalDetails passport={passport} owner={owner} />
    </>
  );
}

function PassportTabs({
  sections,
}: {
  readonly sections: readonly { readonly id: string; readonly label: string }[];
}) {
  const [current, setCurrent] = useState("overview");
  const ids = sections.map(({ id }) => id).join();
  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        const top = entries.find(({ isIntersecting }) => isIntersecting);
        if (top) setCurrent(top.target.id.replace("passport-", ""));
      },
      { rootMargin: "-20% 0px -70% 0px" },
    );
    for (const id of ids.split(",")) {
      const part = document.getElementById(`passport-${id}`);
      if (part) observer.observe(part);
    }
    return () => observer.disconnect();
  }, [ids]);
  if (sections.length < 2) return null;
  return (
    <nav className="passport__tabs" aria-label="Passport sections">
      {sections.map(({ id, label }) => (
        <button
          key={id}
          type="button"
          aria-current={current === id ? "true" : undefined}
          onClick={() => {
            setCurrent(id);
            document.getElementById(`passport-${id}`)?.scrollIntoView?.({ block: "start" });
          }}
        >
          {label}
        </button>
      ))}
    </nav>
  );
}

function Card({
  id,
  title,
  onEdit,
  children,
}: {
  readonly id?: string;
  readonly title: string;
  readonly onEdit?: (() => void) | undefined;
  readonly children: ReactNode;
}) {
  return (
    <section id={id} className="passport__card" aria-label={title}>
      <h2>{title}</h2>
      {onEdit ? (
        <button
          type="button"
          className="passport__edit"
          aria-label={`Edit ${title}`}
          onClick={onEdit}
        >
          Edit
        </button>
      ) : null}
      {children}
    </section>
  );
}

/** One fact. An empty one shows only to the owner, as the way to fill it in. */
function Row({
  name,
  icon,
  value = null,
  tags,
  unverified = false,
  add = "Add",
  onAdd,
}: {
  readonly name: string;
  readonly icon?: ReactNode;
  readonly value?: string | null;
  /** Shown one by one instead of a line of text. */
  readonly tags?: readonly string[];
  /** Said by the athlete; nobody has checked it. */
  readonly unverified?: boolean;
  readonly add?: string;
  readonly onAdd?: (() => void) | undefined;
}) {
  const given = tags ? tags.length > 0 : Boolean(value);
  if (!given && !onAdd) return null;
  return (
    <div>
      <dt>
        {icon ? <span aria-hidden="true">{icon}</span> : null}
        {name}
      </dt>
      <dd dir="auto">
        {!given ? (
          <button
            type="button"
            className="passport__add"
            aria-label={`Add ${name}`}
            onClick={onAdd}
          >
            {add}
            <ChevronRight aria-hidden="true" size={18} />
          </button>
        ) : tags ? (
          <ul className="passport__chips">
            {tags.map((tag, index) => (
              <li key={index} dir="auto">
                {tag}
              </li>
            ))}
          </ul>
        ) : (
          <>
            {value}
            {unverified ? (
              <small className="passport__unverified">
                <TriangleAlert aria-hidden="true" size={14} />
                Unverified
              </small>
            ) : null}
          </>
        )}
      </dd>
    </div>
  );
}

function AdditionalDetails({
  passport,
  owner,
}: {
  readonly passport: ArenaPassport;
  readonly owner?: PassportOwner | undefined;
}) {
  const { age } = passport;
  const measurements = measurementsText(passport);
  if (!owner) {
    if (age === null && !measurements) return null;
    return (
      <Card title="Additional details">
        <dl>
          <Row name="Age" value={age === null ? null : `${age} years`} />
          <Row name="Measurements" value={measurements} />
        </dl>
      </Card>
    );
  }
  const { fields, onEdit } = owner;
  const child = fields.birthDate !== null && ageOn(fields.birthDate, new Date()) < ARENA_ADULT_AGE;
  const status = (given: boolean, shown: boolean, open: string) =>
    !given ? "Optional" : shown ? open : "Hidden";
  const own = measurementsText(fields);
  return (
    <Card title="Additional details" onEdit={() => onEdit("details")}>
      <Fold
        name="Birth date"
        status={status(fields.birthDate !== null, fields.showAge, "Age shown")}
      >
        {fields.birthDate
          ? new Date(fields.birthDate).toLocaleDateString(undefined, {
              dateStyle: "long",
              timeZone: "UTC",
            })
          : "Not given."}{" "}
        Only you ever see the date. Others can see your age, if you show it.
      </Fold>
      <Fold name="Measurements" status={status(own !== "", fields.showMeasurements, "Shown")}>
        {own || "Not given."}
      </Fold>
      {child ? (
        <p className="passport__hint">
          Under {ARENA_ADULT_AGE}? Everyone who sees your Passport sees what you show here.
        </p>
      ) : null}
    </Card>
  );
}

function Fold({
  name,
  status,
  children,
}: {
  readonly name: string;
  readonly status: string;
  readonly children: ReactNode;
}) {
  return (
    <details className="passport__fold">
      <summary>
        <strong>{name}</strong> · {status}
        <ChevronDown aria-hidden="true" size={20} />
      </summary>
      <p>{children}</p>
    </details>
  );
}
