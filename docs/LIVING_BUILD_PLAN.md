# HOOMA — LIVING BUILD PLAN

Status: **ACTIVE BUILD DISCIPLINE**

Purpose: keep HOOMA development moving without drift, duplicated architecture, false completion claims, or agents interfering with one another.

This document is intentionally **not** a feature freeze and not a giant status ledger. It defines the permanent working method for building HOOMA coherently.

Read `AGENTS.md` first. Then use this file during every implementation task. Scale the loop below to the task: a small correction needs a short pass through each step, a schema or authorization change needs the full one. The goal is a correct, proven change, not a ceremony.

---

## 1. What stays authoritative

Permanent project truth remains in:

- `requirements.md` — product behavior and acceptance rules;
- `structure.md` — repository/application architecture and domain ownership;
- `docs/CANONICAL_MODEL.md` — current canonical data and authority model;
- `docs/DECISIONS.md` — explicit architectural decisions.

The product owner's newest explicit instruction overrides older project documents when they conflict.

This living plan controls **execution quality**, not product scope.

For every new feature or authorized UI remodeling, `requirements.md` §3.0 is the current Global UX design authority, enforced by `AGENTS.md` §0A. Historical visual examples, old control defaults and existing CSS are not competing design standards. Preserve explicitly protected compositions and approved artwork, verify actual affected renders, and keep Global Theme ownership and product-world independence. This is not a new task or additional CI gate.

Documentation is part of execution quality. The affected governing docs must be updated with every completed task so the repository does not accumulate stale architectural or product instructions.

---

## 2. The build loop every agent must follow

For every issue or feature:

### A. Understand

- Restate the exact requested outcome internally before editing.
- Read the relevant product/architecture sources.
- Confirm current branch and HEAD.
- Identify whether the task is frontend, backend, data, infrastructure, or cross-layer.
- Identify another agent's active overlapping work before claiming ownership.

### B. Inspect

Trace recursively from source to consumer.

For a full vertical slice, inspect as applicable:

```text
UI / state
-> shared frontend client/contracts
-> API route
-> authentication / authorization
-> application service / domain policy
-> repository port
-> infrastructure implementation
-> Prisma schema / migration
-> PostgreSQL / Redis / storage
-> Railway / runtime configuration
```

For UI defects also inspect parent containers, shared components, CSS, responsive behavior, Telegram viewport/safe-area behavior, and rendering states.

Do not edit until the source of the problem is identified.

### C. Check for existing ownership

Search before creating:

- domain models;
- Prisma tables/enums;
- repositories/services;
- endpoints;
- DTOs/contracts;
- hooks/providers/stores;
- components/styles;
- scripts;
- migrations/tests;
- documentation;
- environment variables/infrastructure.

If an existing implementation owns the concept, extend or fix it there. Do not create a parallel source of truth.

### D. Define the smallest complete change

The change should solve **one assigned issue** from source through every required consumer.

Do not mix cleanup, refactors, future features, or another agent's scope unless required for correctness and explicitly explained.

### E. Implement

Keep architecture boundaries intact.

If implementation uncovers a contradiction that changes the product/domain model, stop and resolve it against the authoritative sources before continuing.

Never solve a difficult cross-domain workflow by creating a generic catch-all service, repository, contract file, frontend API client/store, or repair script. Keep business and persistence ownership with the owning domains and compose them through explicit application/orchestration boundaries.

### F. Update living documentation

Before verification, reconcile the affected authoritative docs with the implementation:

- product behavior -> `requirements.md`;
- architecture/domain ownership -> `structure.md`;
- canonical durable model/authority -> `docs/CANONICAL_MODEL.md`;
- architectural decision -> `docs/DECISIONS.md`;
- execution discipline -> `AGENTS.md` / this file;
- durable implementation evidence/history -> `progress.md`.

Do not create a new overlapping document merely because updating the authoritative one is inconvenient. Project-control documentation is limited to the eight files named in `README.md`.

Canonical documents must not carry mutable branch, pull-request, commit-SHA, CI-run, deployment-status, or execution-roadmap snapshots as current truth. Inspect those facts directly from the live repository/runtime whenever a task depends on them.

### G. Verify

Use evidence appropriate to the changed layer. Prefer real behavior over static inspection when possible.

### H. Report

Provide proof, exact changed files, documentation updated, commit SHA, remaining uncertainty, and an evidence-based score out of 10.

Do not automatically begin another issue unless told to continue. An authorized agent whose current task is done continues with other in-scope work it has been given; it does not wait idle for approval of actions the task already grants.

---

## 3. Non-drift and no-monolith rules

The following are always prohibited unless the product owner explicitly changes the rule:

- guessing product behavior;
- silently changing architecture to make a feature easier;
- copying donor architecture blindly;
- duplicate models/tables/services/routes/auth state/API clients;
- cross-domain monolithic services/repositories/contracts/stores/controllers;
- catch-all `shared`, `common`, `management`, `platform`, or `utils` modules that hide business ownership;
- giant migration/repair/normalization scripts that change independent domains together;
- circular domain dependencies;
- lower-level canonical domains importing higher-level feature domains to make one workflow convenient;
- scoped generic `ADMIN` roles that blur App Admin with domain authority;
- hardcoded production secrets or replaceable bot credentials;
- frontend-only protected-action authorization;
- direct database edits used instead of source/migration fixes;
- partial features presented as complete;
- fake production data or fake verification;
- arbitrary CSS/z-index/offset patches instead of tracing layout ownership;
- destructive branch operations to resolve agent concurrency;
- changing unrelated files because they look old or imperfect.

When a task touches shared infrastructure or shared contracts, inspect all known consumers before changing it.

HOOMA is a modular monolith by design (one API, one Worker, one Web application, owned domain modules). The rules above target cross-domain catch-alls inside it, not the single deployable. A consuming domain may own the composition of a workflow it delivers while the provider domain keeps its data and rules; fair ownership means each concept lives with the domain whose invariants define it.

Scalability and user experience are part of architecture quality. A user opening one product area should not unnecessarily trigger unrelated domain queries, locks, validation, caches, or rerenders because several domains were coupled into one catch-all implementation.

---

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

## 4. Parallel work rules

Multiple agents may work on the repository. Parallel work is allowed; **interference is not**.

Each agent must:

- snapshot HEAD before editing;
- check open PRs and active overlapping branches;
- keep its task narrow;
- re-check HEAD before committing/writing;
- inspect any incoming commit that appeared during the task;
- preserve unrelated incoming changes;
- stop if another agent is editing overlapping files/concepts and ownership is unclear.

Never revert another agent's valid work merely because an older document or assumption suggests a different direction. Confirm against the latest owner instruction and current ADR/canonical sources first.

Never force-push over another agent.

When two tasks overlap authoritative files, choose a clear sequence and ownership boundary rather than racing both branches.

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

## 6. Identity and authorization rules

- HOOMA has one canonical User.
- Telegram and classic Web login are separate authentication transports that resolve to that User.
- Never heuristically merge identities.
- Public browsing must remain public where the product requires it.
- Authentication belongs at protected action/private-data boundaries.
- Authorization belongs server-side.
- App-wide authority is `PLATFORM_ADMIN` only.
- Community, Team, ULTRAS, Gamers, and other domains use their own scoped vocabulary and capability rules.
- Assistants/delegates receive explicit capabilities; do not infer broad management permission from a label.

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

## 8. Verification ladder

Use the lowest levels that actually prove the change and its regression risk; higher-risk work (authorization, persistence, concurrency, migrations, deployment) climbs higher. Prefer a few meaningful permanent regression tests at the real boundary, reuse existing tests and fixtures, and do not add duplicate or exhaustive suites for coverage's sake.

1. **Source proof** — changed source re-read; imports/usages traced.
2. **Architecture/document proof** — ownership/dependency rules and governing docs match the source.
3. **Static proof** — typecheck/lint/architecture checks as relevant.
4. **Build proof** — affected packages/apps build successfully.
5. **Focused test proof** — permanent regression/unit tests pass.
6. **Infrastructure integration proof** — real disposable PostgreSQL/Redis/storage where behavior depends on them.
7. **Migration proof** — validate/status/deploy/read-back where schema changes occur.
8. **Deployment proof** — exact commit deployed successfully; health/logs checked.
9. **Live behavior proof** — safe authenticated/public end-to-end behavior tested and read back.

Do not claim a higher verification level than was actually performed.

A successful build does not prove database behavior. A source review does not prove deployment. A deployed container does not prove the user flow works. A CI run stopped at formatting does not prove later skipped gates.

---

## 9. Implementation scoring rubric

Every completed task receives **one score from 1 to 10** based on evidence, not confidence.

- **1–2:** exploratory/partial; root cause or implementation not established.
- **3–4:** meaningful source change but major layers or verification missing.
- **5–6:** source fix is coherent and builds/tests partly verified, but important runtime/integration proof remains.
- **7:** complete source-level fix with good regression/static/build evidence; production/integration proof still limited.
- **8:** complete vertical slice with strong tests and relevant infrastructure verification; minor live/deployment evidence missing.
- **9:** source + tests + real infrastructure + successful exact-commit deployment; only narrow live/user-path proof or noncritical evidence remains.
- **10:** complete applicable vertical slice proven from UI/action through API/authz/service/repository/persistence/read-back on the intended runtime, governing docs updated, with no known unresolved issue in the assigned scope.

Never award 10 because “the code looks correct.”

---

## 10. Required proof report template

Every implementation report must contain these fields:

```text
Issue / root cause:

Source trace:

What changed:

Changed files:
- exact/path/one
- exact/path/two

Documentation updated:
- exact/path/doc
- or: audited; no governing document required a change

Commit / current HEAD:

Verification proof:
- command/check/runtime evidence
- result

Not verified / remaining risk:

Implementation score: X/10

Next issue started: No
```

If no files changed, say so explicitly. For a small task each field may be one or two exact lines; keep the fields and drop the padding.

If another agent's concurrent commit was adopted or preserved, distinguish it from files you personally changed.

---

## 11. Definition of complete

A task is complete only for the exact scope assigned.

“Complete” means:

- the root cause is addressed at the authoritative layer;
- affected dependencies/consumers remain coherent;
- domain ownership remains clean and one-way;
- no duplicate or monolithic authority was introduced;
- relevant authorization/data boundaries are intact;
- affected governing documentation describes the resulting source state;
- verification evidence supports the claim;
- remaining uncertainty is disclosed.

It does **not** mean the entire product/domain is finished unless that entire domain was explicitly the assigned task and verified end to end.

---

## 12. Living-plan maintenance

Update this file only when the **working discipline itself** changes.

Do not turn it into another giant feature-status ledger.

Do not add temporary issue lists, percentages, freeze tables, or per-feature progress tracking here.

Product behavior belongs in `requirements.md`; architecture belongs in `structure.md`; decisions belong in `docs/DECISIONS.md`; canonical model changes belong in `docs/CANONICAL_MODEL.md`; durable implementation evidence/history belongs in `progress.md`.

Every task must audit those sources and update the ones its work actually changes. This keeps the documentation alive without multiplying authorities.

## 13. Current approved recovery sequence and Global Maps V4

This is the active work order, not a claim that every candidate is integrated. Preserve the existing canonical plans and completed milestones. General Global Maps development remains suspended. The owner has resumed only Global Device GPS: complete the existing `maps/device/` authority and eligible consumer integration in separate, bounded deliveries, preserving the shared picker readiness correction and keeping GPS implementation out of the open Notifications candidate. The V4 target and activation boundaries in ADR-079 govern other geographical work. Reconcile Maps by bounded consumer migration, privacy and physical acceptance, then retire obsolete paths only after zero-caller proof. Preserve all GM00–GM69, AT and HC-MAPS roadmap identifiers in the master plan; no unverified completion inferred.

- Drive: the reverse-lookup privacy correction, Active Ride continuity and the shared Ride eligibility module are merged; hosted acceptance, the remaining Drive acceptance and the shared-CI investigation (owned by NOUR) stay open. Public feed authority, identity isolation, stale asynchronous reads, expiry timers, selected-response continuation and CF-7 consent/revocation remain acceptance conditions. D11/D14 owner approval is recorded in ADR-077; Drive owns eligibility/composer, Notifications owns delivery/resolution. Do not duplicate work.
- Notifications: the Notifications PR is open and unmerged; its audience, resolver and Board work is not implemented behavior until merged and accepted. Implement approved D11/D14 with the merged shared Ride eligibility module and existing Whistle/Outbox; reconcile contracts and tests, exact-head CI, migration and hosted/physical acceptance separately.
- Pitch: #575 design, customer availability categories (AVAILABLE | RESERVED | UNAVAILABLE) and owner daily operations (shared refresh authority, All-fields view) are merged. Remaining: hosted and physical-phone/Telegram acceptance, the P9 cleanup (including the Light-mode contrast pairing, owned by Global Appearance) and separately approved later packets.
- Stabilization order: finish Notifications and integration; close Drive acceptance and the shared CI failure (the recovery candidate #585 is open and CI-green but unmerged); run the mandatory post-Drive architecture, performance and cleanup checkpoint before the next major initiative (below); then physical-phone and Telegram acceptance across Pitch, Drive, Maps and Notifications.
- Deferred, preserved and not started: Global Maps remains suspended (D5 private tiles, OSRM activation, wider consumer migration and physical acceptance are open gates); future Lifecycle and deletion management; future private Bookmarks. Whistle quota/expiry stays UTC on the foundation; the approved local-time direction is implemented only in the open Notifications candidate and is not merged.
- After Drive recovery, before the next major initiative: Global Architecture, Performance & Cleanup Audit, measuring actual route loading, dependencies, queries, polling, rerenders and canonical ownership. Each product world loads only what it needs; no monolithic authorities or speculative cleanup.
- Freeze unsafe merges, not productive independent work. No unauthorized merge, deployment, migration or policy change. Keep volatile CI/deployment snapshots in operational records, not canonical requirements.
- Replacement discipline: when a mechanism is replaced, migrate every affected consumer, verify the replacement and remove confirmed superseded code in the same delivery; do not leave competing implementations. One Global Theme authority, one Global Media authority and one Maps foundation are never duplicated per domain.
- Delivery: complete the whole cycle (inspect, change, verify, report) without intermediate approval loops; stop only at the explicit authorization boundaries in AGENTS.md §11.
