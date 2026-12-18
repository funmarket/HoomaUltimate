import { useRef, useState, type FormEvent } from "react";
import type {
  OfficiatingPreparation,
  OfficiatingPreparationInput,
  OfficiatingState,
} from "@hooma/contracts/officiating";

const english = {
  title: "Before kickoff",
  official: "Referee",
  accepted: "Accepted",
  waiting: "Waiting",
  rules: "Match rules",
  onFile: "Ready",
  sheets: "Team sheets",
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
  pending: "Waiting for the match setup. Refresh when both sides are ready.",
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
};
const arabic: typeof english = {
  title: "قبل ضربة البداية",
  official: "الحكم",
  accepted: "الحكم وافق",
  waiting: "في الانتظار",
  rules: "قوانين الماتش",
  onFile: "جاهزة",
  sheets: "التشكيلات",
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
  pending: "الماتش موش جاهز. ثبّت من جديد كي الفريقين يجهزوا.",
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
};

export function RefereePreparation({
  preparation,
  state,
  isArabic,
  busy,
  save,
  refresh,
  kickOff,
}: {
  preparation: OfficiatingPreparation;
  state: OfficiatingState;
  isArabic: boolean;
  busy: boolean;
  save: (input: OfficiatingPreparationInput) => void;
  refresh: () => void;
  kickOff: () => void;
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
  // Reusing the key for the same choices makes a retry after a lost response safe.
  const savedAttempt = useRef<{ payload: string; key: string } | null>(null);
  const names = {
    HOME: state.fixture.home.name ?? copy.home,
    AWAY: state.fixture.away.name ?? copy.away,
  };
  const rule = preparation.templates.find((row) => row.template === template);
  const labels = { STANDARD: copy.standard, SHORT: copy.short, TRAINING: copy.training };
  const saved = preparation.toss;
  const endName = (end: "LEFT" | "RIGHT") => (end === "LEFT" ? copy.left : copy.right);
  function submit(event: FormEvent) {
    event.preventDefault();
    if (!winner || !choice || !winnerAttacks || !rule || busy) return;
    const payload = JSON.stringify([template, winner, choice, winnerAttacks]);
    if (savedAttempt.current?.payload !== payload)
      savedAttempt.current = { payload, key: crypto.randomUUID() };
    save({ key: savedAttempt.current.key, template, winner, choice, winnerAttacks });
  }
  function edit() {
    setTemplate(preparation.selectedTemplate);
    setWinner(saved?.winner ?? "");
    setChoice(saved?.choice ?? "");
    setWinnerAttacks(saved?.winnerAttacks ?? "");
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
                required
                value={winner}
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
                required
                value={choice}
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
                required
                value={winnerAttacks}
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
            <div className="referee-prep__actions">
              <button
                type="submit"
                className="referee-board-panel__action"
                disabled={busy || !winner || !choice || !winnerAttacks}
              >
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
            <button type="button" className="referee-prep__text-action" onClick={edit}>
              {copy.edit}
            </button>
          </>
        ) : null}
        {!preparation.kickoffAvailable && (
          <div>
            <p>{copy.pending}</p>
            <button type="button" className="referee-prep__text-action" onClick={refresh}>
              {copy.refresh}
            </button>
          </div>
        )}
        <button
          type="button"
          className="referee-board-panel__action referee-prep__kickoff"
          disabled={busy || editing || !state.viewer.canKickoff}
          onClick={kickOff}
        >
          {copy.kickoff}
        </button>
      </div>
    </section>
  );
}
