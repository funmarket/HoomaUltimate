# Claude Haiku 5.5 coding handoffs

Bashir confirmed on 2026-12-06 that this is the Claude model used in our coding collaboration. Based on [Anthropic’s Haiku 5.5 guide](https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-haiku-5-5). This is a writing aid, not permission to change a model, run work, merge, or deploy.

## How to write the next instruction

- Give one bounded engineering outcome. Name the repository, PR/branch, comparison ref, source of truth, and confirmed failure. Tell Claude to refresh mutable refs and verify the symptom, not to repeat a completed audit. Separate confirmed findings, hypotheses, and not-yet-tested behavior.
- Describe what to keep, replace, and remove. Specify domain ownership and the user-visible acceptance behavior. A shorter file is not proof of simpler code: for duplicate cleanup, ask which obsolete path is gone and what one shared path replaces it.
- Continue an existing Claude session with a fresh user message carrying only the new decision, verified checkpoint, and next gate. Treat tool output and third-party review as evidence, not user authorization. Keep requested reports short; ask for evidence and a brief rationale, not internal reasoning.
- Verify the change with a real check that exercises it. Match the test to the risk: permissions and private data need positive and negative read tests; duplicate submission needs a count of writes; visual and state transitions need an interaction check, not only source matching. Pin CI to the final SHA. A check that did not start, a mock, or an earlier green commit is not equivalent to end-to-end verification.
- Work through reversible, in-scope blockers. Stop before an irreversible or unauthorized step, or when missing information prevents safe progress. State exactly what ran, passed, failed, or could not be checked. Do not add unrelated cleanup or claim deploy/merge approval.
- If effort is configurable, start at medium for ordinary coding and consider high for longer work with strict constraints. Keep adaptive thinking on by default. Do not carry forward legacy thinking-budget settings or pretend a prompt changes the runtime configuration.

## No vague delegation

Ban undefined discretion in executable prompt instructions: “as appropriate,” “as you see fit,” “if needed,” and wording that has the same effect. State the observable trigger, exact action, and what to do otherwise. Name the authorized files, operations, and test evidence. If a rule is missing, resolve it from the named source; if that fails, stop only the affected action and report the unknown. Do not guess permissions or turn an inference into a reported result.

## Copy-ready template

```text
Outcome: [one concrete user-visible or engineering fix].
Target: [repo, branch, PR]. Last verified head/base: [SHAs]; refresh before editing.
Evidence: [file/symbol, behavior and current failing check]. Treat open questions as unverified.
Scope: replace [old path] with [single shared/owning path]. Preserve [behavior, data and domain boundaries].
Verify: [targeted real test, negative case, the named build/lint commands, exact-head CI]; separate local, mocked and hosted evidence.
Stop: [no merge/deploy/hosted writes unless explicitly authorized]. Report changed files, removed duplication, commands and results, final SHA, and remaining blockers.
```

For a Drive-style transition task, “done” means selecting the active option again preserves entered values, changing to a different option clears only incompatible state, and the intended flow is still reachable. This example is not a current PR checkpoint.
