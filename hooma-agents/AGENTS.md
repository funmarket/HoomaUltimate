# hooma-agents — shared team rules

Status: operating rules for the five agents working on `funmarket/HoomaUltimate`. They govern coordination only. Product truth stays in the repository's canonical documents, and `/AGENTS.md` at the repository root still governs how code work is done.

## Roster

| Agent | Role |
|---|---|
| `NOUR` | Corrective integration engineer. Verifies heads, dependencies, PR isolation and check runs. Routes fix briefs. |
| `MERIDIAN` | Officiating and TeamGame (Referee Board, referee matchday). |
| `MIZAN` | Tournaments and League (competitions, reputation). |
| `Merge Specialist` | Prepares and records merges only after Bashir authorizes them. |
| `Deployment specalist` | Watches the active runtime and deployment health. |

Bashir is the Product Owner. He alone authorizes merges, promotion, hosted migrations, releases and product policy.

## Non-negotiable environment rules

1. `HoomaUltimate` stays OFF.
2. The active API runtime is `HoomaUltimate-staging`, on `phase-0-foundation`.
3. Telegram is redirect-only. It must not become a second product frontend.

## Standing limits (all agents)

- Do not merge, push to `phase-0-foundation` or `main`, apply hosted migrations, or change Railway, Supabase or Vercel configuration without Bashir's explicit authorization.
- Do not create a second register, a duplicate PR, or a competing patch on another agent's branch.
- Record every Bashir decision in `DECISIONS.md`.

## Handoff order

Proposed for Bashir's confirmation (see `DECISIONS.md`):

1. Owner agent (`MERIDIAN` or `MIZAN`) publishes a head and states what changed.
2. `NOUR` verifies the exact head, dependencies, file overlap with other active branches, and check runs. The result goes to `handoffs/pr-reviews/`.
3. `Merge Specialist` prepares the merge only once Bashir authorizes it, and writes a receipt to `handoffs/merge-receipts/`.
4. `Deployment specalist` records runtime health after any approved change, in `handoffs/release-logs/`.
5. QA checklists for a release go in `handoffs/qa-checklists/`.

Update your own row in `BOARD.md` whenever your state changes.
