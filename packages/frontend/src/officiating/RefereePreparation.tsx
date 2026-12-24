import { useRef, useState, type FormEvent } from "react";
import type { BoardCommandOutcome } from "./use-referee-board";
import {
  officiatingKitColourSchema,
  type OfficiatingKitColour,
  type OfficiatingPreparation,
  type OfficiatingPreparationInput,
  type OfficiatingState,
} from "@hooma/contracts/officiating";

const english = {
  title: "Before kickoff",
  official: "Referee",
  accepted: "Accepted",
  waiting: "Waiting",
  rules: "Match rules",
  onFile: "Ready",
  sheets: "Team sheets",
  sheetsOptional: "Optional · you can still kick off",
  missing: "Not ready",
  toss: "Actual coin toss",
  missingToss: "Not recorded",
  won: "Who won the toss?",
  choice: "What did the winner choose?",
  end: "Choose an end",
  firstEnd: "Winner attacks toward",
  left: "Left",
  right: "Right",
  kickoffChoice: "Take kickoff",
  pick: "Choose…",
  save: "Save preparation",
  edit: "Edit preparation",
  cancel: "Cancel",
  kickoff: "Kick off",
  refresh: "Refresh readiness",
  pending: "Waiting for the match setup. Refresh to check if kickoff is available.",
  kickoffBlocked: {
    CONTEXT_NOT_READY: "Kick off opens once this match's setup is confirmed.",
    ENTRIES_MISSING: "Kick off opens when both teams are on the match.",
    ROSTER_NOT_READY: "Choose the starting players for both teams to kick off.",
    CONFIRMATION_DISABLED: "Kick off is not enabled for tournament matches yet.",
  },
  running: "Running clock",
  half: "Break",
  min: "min",
  draws: "Draw allowed",
  knockout: "Knockout rules",
  unofficial: "No official result",
  manualBreak: "Referee controls the break",
  noRoster: "No eligible players on this sheet yet.",
  home: "Home",
  away: "Away",
  firstHalf: "First half",
  secondHalf: "Second half",
  kicksOff: "Kickoff",
  standard: "Standard",
  short: "Short match",
  training: "Training",
  extraTime: "Extra time",
  starter: "Starter",
  bench: "Bench",
  homeKit: "Home kit colour",
  awayKit: "Away kit colour",
  kitNotSet: "Not set",
};
const arabic: typeof english = {
  title: "قبل ضربة البداية",
  official: "الحكم",
  accepted: "الحكم وافق",
  waiting: "في الانتظار",
  rules: "قوانين الماتش",
  onFile: "جاهزة",
  sheets: "التشكيلات",
  sheetsOptional: "اختيارية، تنجّم تبدأ الماتش",
  missing: "مازالت",
  toss: "القرعة في الميدان",
  missingToss: "ما تسجّلتش",
  won: "شكون ربح القرعة؟",
  choice: "شنوة اختار اللي ربح؟",
  end: "يختار الجهة",
  firstEnd: "اللي ربح يهاجم لجهة",
  left: "اليسار",
  right: "اليمين",
  kickoffChoice: "يضرب البداية",
  pick: "اختار…",
  save: "سجّل التحضير",
  edit: "بدّل التحضير",
  cancel: "إلغاء",
  kickoff: "ابدأ الماتش",
  refresh: "ثبّت في الجاهزية",
  pending: "الماتش موش جاهز. ثبّت من جديد توّا.",
  kickoffBlocked: {
    CONTEXT_NOT_READY: "الإطلاق يتفتح كي يتأكد تحضير الماتش.",
    ENTRIES_MISSING: "الإطلاق يتفتح كي يكون الفريقين في الماتش.",
    ROSTER_NOT_READY: "اختار اللاعبين الأساسيين للفريقين باش تبدأ.",
    CONFIRMATION_DISABLED: "الإطلاق ما هوش مفعّل لماتشات البطولة توّا.",
  },
  running: "الوقت ما يوقفش",
  half: "الراحة",
  min: "دق",
  draws: "التعادل ممكن",
  knockout: "قوانين خروج المغلوب",
  unofficial: "من غير نتيجة رسمية",
  manualBreak: "الحكم يحدّد الراحة",
  noRoster: "ما فماش لاعبين مؤهلين في التشكيلة توّا.",
  home: "المضيف",
  away: "الضيف",
  firstHalf: "الشوط الأول",
  secondHalf: "الشوط الثاني",
  kicksOff: "ضربة البداية",
  standard: "عادي",
  short: "ماتش قصير",
  training: "تمرين",
  extraTime: "الوقت الإضافي",
  starter: "أساسي",
  bench: "احتياطي",
  homeKit: "لون مريول المضيف",
  awayKit: "لون مريول الضيف",
  kitNotSet: "موش محدّد",
};

const kitPalette: Record<OfficiatingKitColour, { en: string; ar: string; swatch: string }> = {
  WHITE: { en: "White", ar: "أبيض", swatch: "#ffffff" },
  BLACK: { en: "Black", ar: "أكحل", swatch: "#171717" },
  GREY: { en: "Grey", ar: "رمادي", swatch: "#828282" },
  RED: { en: "Red", ar: "أحمر", swatch: "#d62828" },
  ORANGE: { en: "Orange", ar: "برتقالي", swatch: "#d96b00" },
  YELLOW: { en: "Yellow", ar: "أصفر", swatch: "#ebc624" },
  GREEN: { en: "Green", ar: "أخضر", swatch: "#27874d" },
  BLUE: { en: "Blue", ar: "أزرق", swatch: "#2877d6" },
  NAVY: { en: "Navy blue", ar: "أزرق غامق", swatch: "#182f58" },
  PURPLE: { en: "Purple", ar: "بنفسجي", swatch: "#7734bf" },
  PINK: { en: "Pink", ar: "وردي", swatch: "#e571ac" },
  BROWN: { en: "Brown", ar: "بنّي", swatch: "#7e4a31" },
};

export function RefereePreparation({
  preparation,
  state,
  isArabic,
  busy,
  save,
  refresh,
  kickOff,
  notify,
}: {
  preparation: OfficiatingPreparation;
  state: OfficiatingState;
  isArabic: boolean;
  busy: boolean;
  save: (input: OfficiatingPreparationInput) => Promise<BoardCommandOutcome> | void;
  refresh: () => void;
  kickOff: () => void;
  /** Non-blocking heads-up shown beside the board; never prevents kickoff. */
  notify?: (message: string) => void;
}) {
  const copy = isArabic ? arabic : english;
  const [editing, setEditing] = useState(!preparation.toss);
  const [template, setTemplate] = useState(preparation.selectedTemplate);
  const [winner, setWinner] = useState<OfficiatingPreparationInput["winner"] | "">(
    preparation.toss?.winner ?? "",
  );
  const [choice, setChoice] = useState<OfficiatingPreparationInput["choice"] | "">(
    preparation.toss?.choice ?? "",
  );
  const [winnerAttacks, setWinnerAttacks] = useState<
    OfficiatingPreparationInput["winnerAttacks"] | ""
  >(preparation.toss?.winnerAttacks ?? "");
  const [homeKit, setHomeKit] = useState<OfficiatingKitColour | null>(
    preparation.kitColours?.HOME ?? null,
  );
  const [awayKit, setAwayKit] = useState<OfficiatingKitColour | null>(
    preparation.kitColours?.AWAY ?? null,
  );
  // Reusing the key for the same choices makes a retry after a lost response safe.
  const savedAttempt = useRef<{ payload: string; key: string } | null>(null);
  const names = {
    HOME: state.fixture.home.name ?? copy.home,
    AWAY: state.fixture.away.name ?? copy.away,
  };
  const rule = preparation.templates.find((row) => row.template === template);
  const labels = { STANDARD: copy.standard, SHORT: copy.short, TRAINING: copy.training };
  const saved = preparation.toss;
  const hasSavedKit = Boolean(preparation.kitColours?.HOME || preparation.kitColours?.AWAY);
  const direction = isArabic ? "rtl" : "ltr";
  const kitLabel = (colour: OfficiatingKitColour) => kitPalette[colour][isArabic ? "ar" : "en"];
  const endName = (end: "LEFT" | "RIGHT") => (end === "LEFT" ? copy.left : copy.right);
  /** The draft as the form holds it, or null while it cannot be saved. */
  function draftSelection(): OfficiatingPreparationInput | null {
    if (!rule) return null;
    // An unset toss is saved as unset; nothing here blocks Save or Kick off.
    const selection = {
      template,
      winner: winner || null,
      choice: choice || null,
      winnerAttacks: winnerAttacks || null,
      ...(homeKit || awayKit || hasSavedKit
        ? { kitColours: { HOME: homeKit, AWAY: awayKit } }
        : {}),
    };
    const payload = JSON.stringify(selection);
    if (savedAttempt.current?.payload !== payload)
      savedAttempt.current = { payload, key: crypto.randomUUID() };
    return { key: savedAttempt.current.key, ...selection };
  }
  const draftChanged =
    editing &&
    (template !== preparation.selectedTemplate ||
      winner !== (saved?.winner ?? "") ||
      choice !== (saved?.choice ?? "") ||
      winnerAttacks !== (saved?.winnerAttacks ?? "") ||
      homeKit !== (preparation.kitColours?.HOME ?? null) ||
      awayKit !== (preparation.kitColours?.AWAY ?? null));
  function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const input = draftSelection();
    if (input) void save(input);
  }
  // Save and Kick off are independent. An open draft is saved on a best-effort basis, and kickoff always
  // continues with whatever preparation the Board holds.
  // A complete draft is saved on the way in, so Kick off needs no earlier Save.
  const canStart =
    Boolean(state.viewer.canKickoff) ||
    (preparation.kickoffAvailable && editing && draftSelection() !== null);
  async function kickOffNow() {
    setEditing(false);
    if (draftChanged) {
      const input = draftSelection();
      if (!input) {
        notify?.("Using your saved toss.");
      } else {
        try {
          const outcome = await save(input);
          if (outcome !== undefined && outcome !== "applied")
            notify?.("Your changes could not be confirmed. Using your last saved toss.");
        } catch {
          notify?.("Your changes could not be confirmed. Using your last saved toss.");
        }
      }
    }
    kickOff();
  }
  function edit() {
    setTemplate(preparation.selectedTemplate);
    setWinner(saved?.winner ?? "");
    setChoice(saved?.choice ?? "");
    setWinnerAttacks(saved?.winnerAttacks ?? "");
    setHomeKit(preparation.kitColours?.HOME ?? null);
    setAwayKit(preparation.kitColours?.AWAY ?? null);
    setEditing(true);
  }
  return (
    <section
      className="referee-prep"
      dir="ltr"
      lang={isArabic ? "ar" : undefined}
      aria-label={copy.title}
    >
      <div dir={isArabic ? "rtl" : "ltr"} className="referee-prep__content">
        <h3>{copy.title}</h3>
        <dl className="referee-prep__checks">
          <div>
            <dt>{copy.official}</dt>
            <dd>{preparation.officialAccepted ? copy.accepted : copy.waiting}</dd>
          </div>
          <div>
            <dt>{copy.rules}</dt>
            <dd>{rule ? copy.onFile : copy.missing}</dd>
          </div>
          <div>
            <dt>{copy.sheets}</dt>
            <dd>
              {state.privateFixtureId &&
              !preparation.roster.HOME.length &&
              !preparation.roster.AWAY.length
                ? isArabic
                  ? "للفرق فقط"
                  : "Team only · not required"
                : preparation.rosterReady
                  ? copy.onFile
                  : !state.playEventId && !state.privateFixtureId
                    ? copy.sheetsOptional
                    : copy.missing}
            </dd>
          </div>
          <div>
            <dt>{copy.toss}</dt>
            <dd>{saved ? copy.onFile : copy.missingToss}</dd>
          </div>
        </dl>
        {rule && (
          <p className="referee-prep__rules">
            <bdi>{`2 × ${rule.periodSeconds / 60}`}</bdi> {copy.min} · {copy.running} ·{" "}
            {rule.halfTimeMinutes ? (
              <>
                {copy.half} <bdi>{rule.halfTimeMinutes}</bdi> {copy.min}
              </>
            ) : (
              copy.manualBreak
            )}{" "}
            ·{" "}
            {rule.resolution === "KNOCKOUT"
              ? copy.knockout
              : rule.resolution === "NO_OFFICIAL_RESULT"
                ? copy.unofficial
                : copy.draws}
          </p>
        )}
        {preparation.extraTime && (
          <p className="referee-prep__rules">
            {copy.extraTime}: <bdi>{`2 × ${preparation.extraTime.halfDurationMinutes}`}</bdi>{" "}
            {copy.min}
          </p>
        )}
        <details>
          <summary>{copy.sheets}</summary>
          <div className="referee-prep__sheets" dir="ltr">
            {(["HOME", "AWAY"] as const).map((side) => (
              <section key={side} dir={isArabic ? "rtl" : "ltr"}>
                <h4>
                  <bdi>{names[side]}</bdi>
                </h4>
                {preparation.roster[side].length ? (
                  <ul>
                    {preparation.roster[side].map((player, index) => (
                      <li key={index}>
                        <bdi>{player.name ?? "—"}</bdi> ·{" "}
                        {player.role === "STARTER" ? copy.starter : copy.bench}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p>{copy.noRoster}</p>
                )}
              </section>
            ))}
          </div>
        </details>
        {editing ? (
          <form onSubmit={submit} className="referee-prep__content">
            {preparation.templates.length > 1 && (
              <label>
                {copy.rules}
                <select
                  value={template}
                  onChange={(event) =>
                    setTemplate(
                      preparation.templates.find((row) => row.template === event.target.value)
                        ?.template ?? "STANDARD",
                    )
                  }
                >
                  {preparation.templates.map((row) => (
                    <option value={row.template} key={row.template}>
                      {labels[row.template]}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label>
              {copy.won}
              <select
                value={winner ?? ""}
                onChange={(event) =>
                  setWinner(
                    event.target.value === "HOME"
                      ? "HOME"
                      : event.target.value === "AWAY"
                        ? "AWAY"
                        : "",
                  )
                }
              >
                <option value="">{copy.pick}</option>
                <option value="HOME">{names.HOME}</option>
                <option value="AWAY">{names.AWAY}</option>
              </select>
            </label>
            <label>
              {copy.choice}
              <select
                value={choice ?? ""}
                onChange={(event) =>
                  setChoice(
                    event.target.value === "KICKOFF"
                      ? "KICKOFF"
                      : event.target.value === "END"
                        ? "END"
                        : "",
                  )
                }
              >
                <option value="">{copy.pick}</option>
                <option value="KICKOFF">{copy.kickoffChoice}</option>
                <option value="END">{copy.end}</option>
              </select>
            </label>
            <label>
              {copy.firstEnd}
              <select
                value={winnerAttacks ?? ""}
                onChange={(event) =>
                  setWinnerAttacks(
                    event.target.value === "LEFT"
                      ? "LEFT"
                      : event.target.value === "RIGHT"
                        ? "RIGHT"
                        : "",
                  )
                }
              >
                <option value="">{copy.pick}</option>
                <option value="LEFT">{copy.left}</option>
                <option value="RIGHT">{copy.right}</option>
              </select>
            </label>
            <div className="referee-prep__sheets" dir="ltr">
              {[
                { label: copy.homeKit, colour: homeKit, select: setHomeKit },
                { label: copy.awayKit, colour: awayKit, select: setAwayKit },
              ].map(({ label, colour, select }) => (
                <label key={label} dir={direction}>
                  {label}
                  <select
                    value={colour ?? ""}
                    disabled={busy}
                    onChange={(event) => {
                      const parsed = officiatingKitColourSchema.safeParse(event.target.value);
                      select(parsed.success ? parsed.data : null);
                    }}
                  >
                    <option value="">{copy.kitNotSet}</option>
                    {officiatingKitColourSchema.options.map((value) => (
                      <option key={value} value={value}>
                        {kitLabel(value)}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
            <div className="referee-prep__actions">
              <button type="submit" className="referee-board-panel__action" disabled={busy}>
                {copy.save}
              </button>
              {saved && (
                <button
                  type="button"
                  className="referee-prep__text-action"
                  onClick={() => setEditing(false)}
                >
                  {copy.cancel}
                </button>
              )}
            </div>
          </form>
        ) : saved ? (
          <>
            <div className="referee-prep__directions">
              <p>
                <strong>{copy.firstHalf}</strong> · <bdi>{names.HOME}</bdi> →{" "}
                {endName(saved.firstHalf.HOME)} · <bdi>{names.AWAY}</bdi> →{" "}
                {endName(saved.firstHalf.AWAY)} · {copy.kicksOff}:{" "}
                <bdi>{names[saved.firstKickoff]}</bdi>
              </p>
              <p>
                <strong>{copy.secondHalf}</strong> · <bdi>{names.HOME}</bdi> →{" "}
                {endName(saved.secondHalf.HOME)} · <bdi>{names.AWAY}</bdi> →{" "}
                {endName(saved.secondHalf.AWAY)} · {copy.kicksOff}:{" "}
                <bdi>{names[saved.secondKickoff]}</bdi>
              </p>
            </div>
            {hasSavedKit ? (
              <dl className="referee-prep__sheets" dir="ltr">
                {(["HOME", "AWAY"] as const).map((side) => {
                  const colour = preparation.kitColours?.[side];
                  return (
                    <div key={side} dir={direction}>
                      <dt>{side === "HOME" ? copy.homeKit : copy.awayKit}</dt>
                      <dd>
                        {colour ? (
                          <>
                            <span
                              aria-hidden="true"
                              className="referee-prep__kit-swatch"
                              style={{ backgroundColor: kitPalette[colour].swatch }}
                            />{" "}
                            {kitLabel(colour)}
                          </>
                        ) : (
                          copy.kitNotSet
                        )}
                      </dd>
                    </div>
                  );
                })}
              </dl>
            ) : null}
            <button type="button" className="referee-prep__text-action" onClick={edit}>
              {copy.edit}
            </button>
          </>
        ) : null}
        {!preparation.kickoffAvailable && (
          <div>
            <p>
              {preparation.kickoffBlockedBy
                ? copy.kickoffBlocked[preparation.kickoffBlockedBy]
                : copy.pending}
            </p>
            <button type="button" className="referee-prep__text-action" onClick={refresh}>
              {copy.refresh}
            </button>
          </div>
        )}
        <button
          type="button"
          className="referee-board-panel__action referee-prep__kickoff"
          disabled={busy || !canStart}
          onClick={() => void kickOffNow()}
        >
          {copy.kickoff}
        </button>
      </div>
    </section>
  );
}
