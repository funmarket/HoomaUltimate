import type { FormEvent, ReactNode } from "react";
import type { ArenaChallenge, ArenaRuleSet } from "@hooma/contracts/arena";
import { PlayFlowDialog } from "../../events/PlayFlowDialog";
import { PlayStepFlow } from "../../events/PlayStepFlow";
import { PlaySummary } from "../../events/PlaySummary";

export type ArenaFormStart =
  | {
      readonly kind: "CHALLENGE";
      /** Chosen already; it can still be changed. */
      readonly ruleSet?: ArenaRuleSet;
      readonly amount?: number | null;
      /** Every type, the likeliest first. */
      readonly offers?: readonly ArenaRuleSet[];
      /** From an athlete's card or a rematch. Without it the form asks for one. */
      readonly opponent?: { readonly username: string; readonly name: string };
    }
  /** Another time or place, a live time for a score they do not agree on, the score, going live. */
  | {
      readonly kind: "COUNTER" | "SETTLE" | "SCORE" | "LIVE";
      readonly challenge: ArenaChallenge;
    };

export type ArenaFormProps = {
  readonly onClose: () => void;
  readonly onDone: (challenge: ArenaChallenge) => void;
};

/** What every Arena form stands in: Create Match's own steps over the page it was opened from. */
export function ArenaForm({
  label,
  publish,
  pending,
  describe,
  alert,
  summary,
  errorStep,
  onStepChange,
  onClose,
  onSubmit,
  children,
}: {
  readonly label: string;
  readonly publish: string;
  readonly pending: boolean;
  /** The line above the last button. */
  readonly describe: (data: FormData) => readonly string[];
  readonly alert?: ReactNode;
  /** In place of that line. */
  readonly summary?: ReactNode;
  readonly errorStep?: string | undefined;
  readonly onStepChange?: (id: string) => void;
  readonly onClose: () => void;
  readonly onSubmit: (data: FormData) => void;
  readonly children: ReactNode;
}) {
  return (
    <PlayFlowDialog open label={label} onClose={onClose}>
      <form
        className="play-form"
        onSubmit={(event: FormEvent<HTMLFormElement>) => {
          event.preventDefault();
          onSubmit(new FormData(event.currentTarget));
        }}
      >
        <PlayStepFlow
          overlay
          onExit={onClose}
          alert={alert || null}
          errorStep={errorStep}
          {...(onStepChange ? { onStepChange } : {})}
          summary={summary ?? <PlaySummary describe={describe} />}
          publish={{ label: pending ? "Sending…" : publish, pending }}
        >
          {children}
        </PlayStepFlow>
      </form>
    </PlayFlowDialog>
  );
}
