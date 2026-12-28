import {
  ARENA_RULE_MAX,
  ARENA_RULES_MAX,
  type ArenaChallengeRuleSet,
} from "@hooma/contracts/arena";
import { usualRules } from "./winning-rules";
import "./written-rules.css";

type Written = {
  readonly ruleSet: ArenaChallengeRuleSet;
  readonly winRule?: string | null | undefined;
  readonly rules?: readonly string[] | undefined;
};

/** How it is won and what the athletes added: read before anyone agrees to it. */
export function ChallengeRules({ ruleSet, winRule, rules = [] }: Written) {
  const usual = usualRules(ruleSet);
  const groups = [
    ["How it is won", winRule ? [winRule] : usual],
    ["Added rules and notes", rules],
  ] as const;
  if (!winRule && !usual.length && !rules.length) return null;
  return (
    <div className="arena-rules">
      {groups.map(([title, lines]) =>
        lines.length ? (
          <section key={title} aria-label={title}>
            <h3>{title}</h3>
            <ul>
              {lines.map((line, index) => (
                <li key={index} dir="auto">
                  {line}
                </li>
              ))}
            </ul>
          </section>
        ) : null,
      )}
    </div>
  );
}

/** The athletes' own rules and notes, added a line at a time like the stops of a ride. */
export function RuleLines({
  lines,
  onChange,
}: {
  readonly lines: readonly string[];
  readonly onChange: (lines: string[]) => void;
}) {
  return (
    <div className="arena-rule-lines">
      <span>Your rules and notes (optional)</span>
      {lines.map((line, index) => (
        <div key={index}>
          <input
            className="play-input"
            aria-label={`Rule ${index + 1}`}
            maxLength={ARENA_RULE_MAX}
            autoComplete="off"
            dir="auto"
            autoFocus={index === lines.length - 1 && !line}
            value={line}
            onChange={(event) =>
              onChange(lines.map((one, at) => (at === index ? event.target.value : one)))
            }
          />
          <button
            type="button"
            className="arena-rule-lines__remove"
            aria-label={`Remove rule ${index + 1}`}
            onClick={() => onChange(lines.filter((_, at) => at !== index))}
          >
            ✕
          </button>
        </div>
      ))}
      {lines.length < ARENA_RULES_MAX ? (
        <button type="button" className="arena-quiet" onClick={() => onChange([...lines, ""])}>
          <span>
            <span aria-hidden="true">+ </span>Add a rule or note
          </span>
        </button>
      ) : (
        <small className="play-hint">You can add up to {ARENA_RULES_MAX}.</small>
      )}
      {lines.length ? (
        <small className="play-hint">Everyone who sees the challenge can read these.</small>
      ) : null}
    </div>
  );
}
