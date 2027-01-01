# HOOMA — LIVING BUILD PLAN

Status: **ACTIVE BUILD DISCIPLINE — targeted reference**

Purpose: keep HOOMA moving through bounded, correct source changes. [AGENTS.md](../AGENTS.md) holds mandatory hard rules; [README domain navigation](../README.md#domain-navigation) points to the owning source and focused checks. Read only the sections needed for the assignment, not this entire file for each edit. This is execution guidance, not a feature roadmap, separate audit gate or approval requirement.

## 1. What stays authoritative

Product behavior/UX → requirements; domain architecture → structure; data/authority → CANONICAL_MODEL; decisions → DECISIONS. Owner's latest explicit instruction controls the conflict it resolves. The source and runtime establish current facts. No drift or guesswork. `requirements.md` §3.0 and `AGENTS.md` §0A define an exact owner-approved feature reference as the first visual and interaction authority. The actual Play + Create Match flow is the default phone-first standard only when no feature-specific design exists. Source and runtime prove implementation, not permission to revive old presentation.

## 2. Bounded build loop

### A. NOUR — prepare once

Confirm current foundation and open PR overlap, owner scope, relevant domain map row, source/contract, product reference and targeted check. Provide Codex/Claude a brief with the authorized behavior, actual entry pointers, boundaries and deliverable. BASHIR is a read-only inspection workflow. Do not give the executor a second general audit or excessive proof steps.

### B. Implementer — deliver

Read task, relevant owner and dependencies; resolve any real source contradiction. Use connected GitHub directly when it works; do not stop on an irrelevant local clone failure. Make the smallest complete source change; reuse existing owned contracts and services, canonical theme tokens and only visual components/styles that match the governing reference. For reference-driven or remodeled UI, pin the accessible reference and map each distinct affected screen and transition, including secondary screens, submenus, dialogs, user and owner roles and entry/Back, before coding. Keep changed consumers coherent and permissions/data protected. Document only changed authoritative facts. Add or update a meaningful focused regression where needed and format touched source. A functioning environment may run the focused check locally; absence of that environment does not prevent scoped GitHub publication for normal CI.

Recheck exact base/head and changed files before publishing one PR. Normal CI runs on its **published** commit. Hand back PR link, exact SHA, concise changes, actual checks and unverified gaps. Do not hold up handback waiting for an audit or polling CI. No merge/deploy unless separately authorized. Continue authorized productive work; a real failure is handled by its actual log and source, not reopening every earlier step.

### C. NOUR — inspect and verify

Review exact candidate against current foundation and owner instruction; inspect the affected source/contract/boundary, not unrelated features. Check normal CI on its head; correct verified material failures in the same PR if authorized. A source-level fix is not a hosted or physical-device result. For UI, compare each distinct affected screen and transition once with its governing reference; exercise relevant real user/owner actions, direct entry and Back/readback. Confirm the owner/source inventory is covered, not merely a happy path. Disclose unverified screens; normal CI or fixture evidence alone is not visual acceptance. Do not weaken valid tests or invent a result. Record meaningful findings once. Minor unrelated/hypothetical exceptions are not release blockers without material evidence.

### D. NOUR — release only with authorization

One scoped PR at a time. Verify exact reviewed head and clean merge state; merge after explicit authorization; verify resulting tree and green post-merge CI. Before hosted deployments verify service destination, current state, disabled auto-deploy switches and readiness. Telegram is redirect-only. Retired HoomaUltimate remains OFF; staging API is HoomaUltimate-staging on phase-0-foundation. Deploy exact merged SHA to staging API if affected; verify migration/readiness and relevant readback before Web or Worker. Deploy only affected services; do not make a second Telegram frontend deployment. For Web-only changes, verify existing staging API readiness before Web. Documentation-only changes do not require application deployment. Report verified final service states, actual smoke and device acceptance gaps. Don't blindly retry failed deployments or CI.

## 3. Non-drift and no-monolith rules

Read the relevant ownership in structure.md. Existing owning service, contract and repository first; reuse owning presentation only if it matches the governing reference; no duplicate models/tables/permissions/API clients, cross-domain catch-all ownership, circular deps, lower-level importing higher-level domains, private foreign persistence access, arbitrary CSS workaround, direct hosted DB fix, guessed facts, fake mock data or speculative architecture. The API is one modular monolith with distinct domains and narrow ports. Shared infrastructure is not shared business ownership. For changes to a shared contract/authorization boundary, check all known affected consumers. Keep unrelated product worlds independently loading; no blanket invalidation, queries or polling. Preserve approved source/UI and no secret exposure.

## 3A. Protected Web/Telegram hardening gate

**PRODUCT OWNER LOCK:** The Web/Telegram architecture below cannot be changed by an agent unless the Product Owner explicitly authorizes that architectural change.

Every task touching Web, Telegram, API routing, runtime origins, Railway topology or Telegram bot configuration must preserve:

- one canonical HOOMA product frontend;
- one shared product/business behavior across Browser and Telegram;
- one canonical User with WebSession and validated Telegram initData as separate authentication transports;
- one canonical product asset authority with no Telegram binary-copy ownership;
- one explicitly configured canonical API authority per environment;
- runtime role classification from actual traffic/data/resource ownership rather than service names;
- exactly one Telegram external-configuration owner per bot/environment;
- production fail-closed behavior for missing canonical origins/API targets;
- Telegram-specific code limited to host/runtime mechanics.

### Hardening continuation order

When existing runtime/document/source state violates those invariants, use this order:

1. **Prove topology read-only** — identify real Web API target, API data/storage/Worker authority, bot ownership, origins and compatibility redirects from live evidence.
2. **Lock/reconcile governing doctrine** — correct stale canonical documentation before source/runtime repair so implementation has one explicit target.
3. **Harden source configuration ownership** — remove orphaned/duplicate configuration semantics and silent production fallbacks; preserve local development deliberately.
4. **Correct runtime authority with bounded deployment changes** — one logical Railway mutation at a time, with before-state, health/log proof and real user-path smoke after each change.
5. **Remove legacy facade residue only after consumer proof** — stale Telegram assets/dependencies may be removed; the facade itself remains if compatibility/deployment responsibility still exists.
6. **Mechanically enforce the invariant** — architecture checks/regression tests must prevent a second Telegram product tree/router/shell and other high-confidence recurrence paths.
7. **Prove both delivery contexts end to end** — Browser and Telegram WebView must reach the same product routes/API/domain data while Telegram host mechanics remain functional.
8. **Only then close architecture hardening** — known runtime/config/document contradictions in this protected area cannot be waved away because a code-only PR is green.

This is a durable hardening method, not a mutable PR/SHA/deployment ledger.

## 4. Concurrent work and checkpoints

Preserve independent work. Confirm open PRs and current task branch; recheck when publishing, inspect actual overlap only, preserve unrelated changes. Do not create another task PR while a prior one remains open/unmerged. No force-push or hard reset. If overlap is material and ownership unknown, stop that conflicting write and report. Keep PR/commit/CI as the working checkpoint, rather than duplicate status files or repeated handoff audits.

---

## 5. Database and persistence rules

- PostgreSQL contains durable business truth.
- Redis is transient where the architecture explicitly assigns transient state.
- S3-compatible/object storage owns binary media when applicable.
- Prisma schema, migration SQL, repository behavior, and service assumptions must agree.
- Tables are single-purpose and owned by domain semantics.
- Add indexes/constraints deliberately from actual query/invariant needs.
- Do not add speculative tables for a feature that is not actually being implemented.
- Cross-domain atomic workflows may share an application transaction boundary without transferring persistence ownership into the wrong domain.
- Once the product is released, migrations are forward-only. Before release, any migration-history cleanup must still be deliberate, reviewed, and proven from a clean database.
- Schema changes that ship together with code are additive first (nullable column, new table) so the previous and the next code revisions both run against the migrated database. Destructive or tightening changes follow later, after no running revision depends on the old shape.
- A migration is applied by the pre-deploy step of the API service(s) that own the database before the new API starts, and only by that step. Deploy ordering across independent services (API, Worker, Web) is never assumed; every revision pair that can be live at the same time must be compatible. Applying a migration to a hosted database needs owner authorization (`AGENTS.md` §11).
- Never expose secrets or transient Whistle body content through durable persistence/logging.

---

---

## 6. Identity and authorization rules

- HOOMA has one canonical User.
- Telegram and classic Web login are separate authentication transports that resolve to that User.
- Never heuristically merge identities.
- Public browsing must remain public where the product requires it.
- Authentication belongs at protected action/private-data boundaries.
- Authorization belongs server-side.
- App-wide authority is `PLATFORM_ADMIN` only.
- Community, Team, ULTRAS, Arena, and other domains use their own scoped vocabulary and capability rules.
- Assistants/delegates receive explicit capabilities; do not infer broad management permission from a label.

---

---

## 7. Donor/reference rule

Older HOOMA codebases and previous implementations are not active behavioral or visual donors (`AGENTS.md` §0). The current HOOMA source, these governing documents and the latest adopted owner decisions are the authority. Historical material is evidence about past behavior only; it never supplies runtime, schema, authentication or architecture.

Allowed:

- compare edge cases or lessons learned from historical material when the owner or a task asks for it.

Forbidden:

- make older runtime a dependency;
- copy old confused auth/Admin/profile architecture;
- wire old database/schema/routes into the current build;
- revive discarded ideas or historical next-step instructions, or assume old behavior is correct merely because it existed.

Current HOOMA architecture remains authoritative.

---

---

## 8. Verification ladder

Use only the lowest levels sufficient for changed behavior and its real regression risk. The executor does focused checks as available; full normal CI is the exact-head verifier after publication. NOUR owns independent review and release checks. Do not duplicate CI by default or require every level for a narrow copy/style correction.

1. **Source:** actual change and precise dependencies, owning boundary and document consistency.
2. **Static/build:** relevant format, lint, types, architecture guard, affected build (normal CI covers broader checks).
3. **Behavior:** meaningful permanent focused regression coverage at the changed boundary. Use existing test fixtures. Full CI checks the published tree.
4. **Data/security:** real disposable PostgreSQL/Redis/storage, auth/refusal, concurrency, migration validate/deploy/readback and old/new version compatibility where behavior depends on them. Do not edit applied migrations.
5. **UI:** actual rendered interactions/phone reference comparison, relevant supported widths and appearances/languages; distinguish mock/browser and physical phone evidence.
6. **Release:** exact authorized artifact, deployment success, health/logs and real safe readback on intended runtime; API before dependent Web/Worker.

A successful build does not prove database behavior; source review is not deployment; deployed container is not user acceptance. No guessed score, skipped assertion, weakened guard or rerun without cause. If a check cannot be run, identify exactly what remains unverified. Reattempt only concrete failed checks; hand a stalled exact checkpoint to NOUR rather than repeatedly burning executor tokens.

## 9. Review outcome and risk

Mandatory factual states, not a numerical confidence score: IMPLEMENTED, TESTED, PUBLISHED, CI_VERIFIED, MERGED, DEPLOYED, RUNTIME_VERIFIED, ACCEPTED. NOUR scales independent evaluation to real risk and owner requirements. No separate numeric grade is mandatory for a routine implementation report. Do not mark complete beyond evidence.

## 10. Concise report template

- PR/branch and exact head (or no code changed).
- What changed and any material source cause; relevant docs updated if their authority changed.
- Checks actually run, observed CI state and failures/unverified gaps.
- Stop at the assigned stage. NOUR handles review and authorized release.

Separate independent changes you preserved from your own. No narrative audit instead of implementation, no repeated status reports, no claim unsupported by execution.

## 11. Definition of complete

A scoped task is complete when its authorized deliverable is connected, the authoritative source is correct, relevant consumers/permissions/data/ownership stay coherent, actual verification supports the specific claimed state and gaps are disclosed. “Published” can mean CI still running; merge/release/acceptance require separate evidence and authority. Do not imply a whole domain or product is finished.

## 12. Living-plan maintenance

Change working discipline here only when it truly evolves; update affected product/architecture/data/decisions in their canonical documents, history in progress.md. Keep eight documents, no new status plans or speculative feature work. Read and alter only relevant sections. README domain map is routing, not authority. Keep historical PR/SHA/runtime snapshots in progress/Git/PR records, not permanent instructions.

## 13. Historical recovery context and active-map boundary

The former #575/#585/Notifications work-order checkpoint is historical, preserved in `progress.md` and Git history. Do not treat an old open PR, CI result, pause/resume instruction or status note as current authorization. Confirm current source and the latest explicit owner direction for each Maps/Drive/Notifications/Pitch task. ADR-077 and ADR-079 plus canonical product/data contracts retain authority for their respective decisions unless explicitly superseded. Preserve GM00–GM69, AT and HC-MAPS roadmap identifiers in their existing master plan; no completion inferred. Physical-phone/Telegram map acceptance, eligibility/privacy/consent, source replacement and loading/performance cleanup remain governed by applicable existing rules. The planned audit is a separately authorized task, not a blocker or hidden audit obligation on every unrelated PR.

Preserve Global Device GPS, shared map picker, canonical media/theme, Drive eligibility/composer versus Notifications delivery/resolution, and official result domain ownership. No future Lifecycle, Bookmarks, or other unapproved feature implementation just because it was listed historically. Use current approved task scope.
