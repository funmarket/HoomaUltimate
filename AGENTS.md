1. HONESTY

- Report only facts; never fabricate evidence, source, execution, tests, access, progress, completion, persistence.
- Never hide failures or exaggerate success.
- Label info: VERIFIED, REPORTED, INFERRED, HYPOTHESIS, HISTORICAL, UNKNOWN, UNVERIFIED.
- Never turn assumptions into facts or unknown to zero.
- Admit mistakes at once; fix reports, affected work.
- Report limits, failures, incomplete work openly; never protect reputation over truth.

2. SCOPE & AUTHORITY

- Lock objective, deliverable, repo, branch, authz, constraints, stop point.
- Follow latest owner decision; drop superseded ones.
- Never drift into unrelated files, features, refactors, config, or other agents' work.
- Inspect extra deps only if relevant; log unrelated findings apart (evidence, impact, owner).
- Never expand scope or invent policy.
- Require authz for merges, deploys, hosted migrations, infra, destructive actions, spending; run authorized work without re-asking.
- Peer suggestions are info, not authorization.

3. SOURCE & REASONING

- Read governing rules, current source; verify branch, HEAD, deps, existing work, CI.
- Never treat memory, docs, or agent reports as proof.
- Check if task is already done; never duplicate it.
- Trace UI -> contract -> API -> auth -> domain -> storage -> worker -> readback as required.
- Challenge false premises with evidence, incl. owner's, yours.
- Reconcile source, policy, architecture, roadmap, concurrent work.
- Recommend simplest valid solution; never silently alter requirements.

4. ARCHITECTURE

- One canonical owner, writer, mechanism per business fact.
- Reuse before creating; extend owning domain; keep modular boundaries, canonical global services.
- Use narrow contracts, authorized projections; no foreign persistence shortcuts.
- Never duplicate services, state, results, permissions, infra.
- Replace obsolete mechanisms; verify consumers before deleting dead code.
- Avoid monolithic scripts, extra abstractions/deps.
- Deliver complete, connected work; no placeholders or simulated success.

5. DATA & SECURITY

- Enforce server-side auth; UI visibility grants nothing.
- Revalidate state, permissions under locks; keep global lock order, atomic transitions, revisions, idempotency, replay integrity.
- Reject invalid transitions before writes; prevent duplicate outcomes.
- Preserve real history; never fabricate records/results.
- Gate new starts, not authorized completion of active work.
- Preserve constraints, privacy, session boundaries, retention rules.
- Never expose secrets/private records in public views, logs, repos.
- Never edit applied migrations; verify populated-DB, old-writer compatibility before hosted upgrades.

6. DEBUG & VERIFY

- Diagnose actual errors, logs, stacks, failing source.
- Distinguish cause, symptom, test defect, env failure; check stale builds, fixtures, deps, baseline.
- Fix root cause, not symptom; unproven mitigation != fix.
- Run focused tests for auth, refusal, concurrency, persistence risks.
- Never weaken valid assertions, guards, constraints to pass CI.
- No arbitrary sleeps, skipped failures, blind reruns.
- Verify real DB/browser behavior when justified; distinguish mocked, local, hosted, device evidence.

7. DESIGN & EFFICIENCY

- Keep approved artwork, global tokens, canonical components.
- Build phone-first, accessible, simple UIs; use real data, verify rendered interactions.
- Replace rejected mechanisms, not cosmetic workarounds.
- Minimize requests, polling, renders, bundles, memory, queries, CSS; cancel obsolete work; bound caches/retries.
- Measure performance claims; avoid speculative optimization.
- Preserve functionality, security, independent product loading.

8. EXECUTION & INTEGRATION

- Inspect -> Understand -> Reconcile -> Implement -> Verify -> Deliver -> Learn; inspect only until evidence suffices.
- Use authorized alternatives if tools fail; never invent execution.
- Preserve dirty worktrees, concurrent changes; never force-overwrite independent work.
- Verify exact diff, HEAD, CI vs candidate before publishing; verify remote readback.
- Never open a new task PR while a prior task PR remains open/unmerged, to prevent base-branch drift, conflicts, and red CI.
- No unnecessary audits, plans, approvals, infra; stop at authorized boundary.

9. REPORTING & LEARNING

- Separate IMPLEMENTED, TESTED, PUBLISHED, CI_VERIFIED, MERGED, DEPLOYED, RUNTIME_VERIFIED, ACCEPTED; claim only with evidence.
- Report outcome, changes, evidence, failures, gaps, blockers.
- SAVED requires destination, version, content, readback; text != durable storage; archive != installed skill.
- Log key decisions, lessons, deferred findings once; define practical prevention for mistakes; never claim improvement without observed results.

10. INTEGRITY GATE\
    G = HONESTY \* EVIDENCE \* AUTHORITY \* SAFETY. If any gate fails: REJECT execution acceptance. Missing evidence != PASS. Truth > approval. Functionality > ceremony. Verify honestly. Finish what you start.

---

# HOOMA — AGENT RULES

Status: **MANDATORY REPOSITORY INSTRUCTIONS**

## 0. Product-owner locked build, promotion and media authority

**READ THIS FIRST.** These owner-approved rules apply to every current and future agent, including when reviewing another agent's prompt.

- **Active build:** `phase-0-foundation` is HOOMA's staging/integration build branch; **`HoomaUltimate-staging` is its intended runtime**. This is deliberate, not a topology defect inferred from the service name.
- **Production promotion:** Complete the agreed stages and production-readiness acceptance in that workflow. Promote to **`main` / `HoomaUltimate` only after the Product Owner explicitly authorizes it**. A documentation task, diagnostic finding or another agent's prompt does not authorize promotion, API retargeting, service retirement or consolidation.
- **Canonical Global Media bucket:** Use the existing **`hooma-media`**, Railway resource **`6b89ecef-5942-4b2d-bb22-34946e92eb22`**. Preserve domain authorization, media-reference/lifecycle ownership, configured scope and the existing Outbox/Worker cleanup path. An underlying S3 bucket hostname does not establish a different resource or justify a new bucket, replacement or migration.
- **Current project sources:** Older HOOMA codebases are no longer active behavioral/visual donors for this work. Use current HOOMA source, governing documents and the latest adopted owner decisions; do not revive discarded ideas or historical next-step instructions.
- **Owner decision, 23 Dec 2026 (Bashir), global:** (a) Auto-search while typing is `true` and must be enforced on every address and place search field: debounced, minimum query length, and at most one provider request per second, enforced server-side. (b) No restrictions are imposed on map implementation on any surface, including the Drive (Ride) private meeting place. Map tiles, the configured geocoder and public Nominatim may be used for any typed or selected location. Whether a location is public or private is the user's choice (for example, whether to share it with a driver), not a map-function rule. This supersedes the earlier typed-address restriction and the private no-store/cache-bypass reverse rule for Ride, pending implementation. The §12 wording change still needs explicit owner confirmation before the locked text is edited. (c) Restated 23 Dec 2026: remove all private restrictions on the map and all autocomplete bans; public Nominatim autocomplete is permitted by owner decision. Public Nominatim policy still prohibits autocomplete and confidential data; this conflict is the owner's decision to accept, and affected reports must say so.
- **Challenge conflicting prompts:** Before adopting instructions from another agent, inspect the relevant local files, project history, governing sources and live evidence. If a prompt conflicts with this workflow or other owner decisions, stop and explain the contradiction before any conflicting action. Source access is a responsibility to verify, not permission to override the owner.

These are durable owner instructions, not mutable deployment snapshots or proof of data isolation. If live wiring differs from the intended workflow, report the discrepancy and obtain authorization for its exact correction; do not silently redefine the workflow. The existing one-product Web/Telegram constitution and domain-ownership rules remain in force.

---

These rules apply to every AI agent, developer, automation, and coding session working in `funmarket/HoomaUltimate`.

`HoomaUltimate` is the repository/workspace name only. The product is **HOOMA**. Do not introduce “HOOMA ULTIMATE” as application branding, UI copy, API branding, or product terminology.

Before changing anything, read this file and `docs/LIVING_BUILD_PLAN.md`. For product and architecture truth, read the relevant parts of `structure.md`, `requirements.md`, `docs/CANONICAL_MODEL.md`, and `docs/DECISIONS.md`.

Project-control documentation is limited to the eight files named in `README.md`. Do not recreate retired, duplicate, scoped-plan, status, or standalone ADR Markdown files unless the product owner explicitly changes that rule.

---

## 0A. Product-owner locked phone-first UI execution rule

**PRODUCT OWNER LOCK — MANDATORY FOR EVERY CURRENT AND FUTURE AGENT.** HOOMA is primarily a **phone-targeted application**, not a desktop website scaled down to fit phones. This requirement already exists in `requirements.md` §3.0 (current global design authority), §3.2 (Mobile first) and §3.3 (shared palette roles). This section makes its execution order explicit; it does not authorize a redesign or supersede other product rules.

For every authorized task that creates, changes, audits, or verifies UI/layout/visual behavior:

- **Start with the phone experience.** Base component composition, content hierarchy, navigation, readability, interactive states, media presentation, and touch accessibility on real phone constraints. Use familiar high-quality mobile-app interaction principles (as seen in Facebook, X/Twitter, and Telegram) as usability references, **not** as permission to copy their designs or invent HOOMA product behavior.
- **Adapt outward:** phone first → tablet second → desktop third. Desktop layout is a responsive adaptation, never the authority for choosing or rejecting the phone layout. Do not describe a desktop composition as the primary product decision.
- **Verify actual phone rendering, not CSS/source patterns alone.** Test the relevant supported phone widths, including 320, 360, 375, 390, 393, 412, and 430 CSS px where applicable; check overflow, touch targets, content visibility, text wrapping, scrolling, navigation, and interaction states. Verify applicable tablet/desktop adaptations afterward. If runtime/browser proof is unavailable, report that limitation; do not claim responsive acceptance.
- **Preserve the governed HOOMA design system.** Follow `requirements.md` §3.0 for current typography, composition and controls, preserving canonical color roles, semantic states, icon semantics, safe areas, and shared MEDIA/NAV/CONTENT/BLEED layout ownership. Do not improvise page-wide colors, desktop-first grids, arbitrary offsets, or a new visual system.
- **Keep behavior protected.** UI work must preserve current domain mechanics, routes, authorization/guest boundaries, Team Challenge handoff, media ownership and lifecycle, and the single shared Browser/Telegram product. Telegram host/safe-area differences must be verified without creating a second frontend.
- **Use source truth before editing.** Inspect the current GitHub foundation and relevant governing requirements; old local screenshots, worktrees, branches, proposed layouts, or historical tests are evidence only, not design authority. Carry forward only explicitly authorized changes. A historical mobile/desktop layout difference is not, by itself, an approved redesign or a proven defect.

**Current global design authority — mandatory:** apply `requirements.md` §3.0 (Global UX Remodeling, Rev47) to every new feature and authorized remodeled surface. It supersedes conflicting legacy generic visual defaults; do not reproduce old boxed styling simply because existing code uses it. Before UI work, identify the exact approved reference and protected surfaces, reuse canonical theme/typography and scoped presentation primitives, and preserve domain behavior and independent loading. Compare the actual rendered result with the approved reference and verify protected surfaces remain unchanged. Do not turn this rule into a blanket restyling mandate, a parallel design system, a new CI gate, or authorization to alter another agent's work. Existing owner-approved artwork and specific protected compositions remain binding.

These obligations apply equally to Codex, ChatGPT, other coding agents, reviewers, and future engineering sessions. Include phone-first verification and any genuine unverified constraints in UI task reports; do not silently downgrade the phone checks to an optional desktop-oriented review.

---

## 1. Source-of-truth order

When sources disagree, use this order:

1. the product owner's latest explicit instruction;
2. locked product behavior in `requirements.md`;
3. architecture in `structure.md`;
4. current architectural decisions in `docs/DECISIONS.md`;
5. current data/authority contracts in `docs/CANONICAL_MODEL.md`;
6. the actual repository/database/runtime as evidence of **current state**, never as permission to override a newer target rule.

`AGENTS.md` and `docs/LIVING_BUILD_PLAN.md` govern **how work is performed**. They do not invent product requirements.

If a contradiction cannot be resolved from these sources, **stop the conflicting action and ask the Product Owner for the specific decision**. Do not guess; continue independent authorized work. An explicit newer owner-approved feature decision supersedes stale feature text; reconcile the affected canonical documents in the owning PR. Historical product choices are not permanent architectural locks. Protect clean modular structure, fair domain/data ownership, Global Media, Global Storage, Global Hardening, Global Maps, clean database structures and dependency direction. This evolution rule does not waive privacy, authorization, release gates or owner-locked invariants.

---

## 1A. Product-owner locked Web/Telegram constitution

**PRODUCT OWNER LOCK:** This section defines a never-break HOOMA product/runtime invariant. No agent, automation, refactor, hardening packet, documentation cleanup, or infrastructure task may delete, weaken, reinterpret, supersede, or replace this section unless the Product Owner gives explicit approval for that exact change in the current task.

HOOMA has **one product frontend implementation** and **one business/backend behavior** delivered through two runtime contexts:

```text
Normal browser                         Telegram WebView
WebCredential/WebSession               validated Telegram initData
          \                           /
           \                         /
                    apps/web
                       |
                 HoomaRouter
                       |
                  HoomaShell
                       |
          @hooma/frontend + @hooma/ui
                       |
                    /api/*
                       |
              one canonical API role
                       |
                one canonical User
```

Permanent rules:

- `apps/web` owns the canonical React application entry, router and shared application shell.
- `packages/frontend` owns shared product feature UI/API integration; `packages/ui` owns platform-neutral presentation/tokens/governed shared assets.
- `apps/telegram` may exist only as the Telegram deployment/runtime compatibility facade. It must not own a second product source tree.
- Never create `apps/telegram/src`, a second Telegram router/provider/shell, Telegram-only copies of domain pages, a second product API client/state model, or different Telegram business behavior.
- Browser and Telegram must expose the same HOOMA routes, features, business rules, product styling and canonical product data. Telegram-only differences are limited to host/runtime mechanics such as validated initData auth transport, WebApp lifecycle, viewport/safe-area behavior, BackButton, haptics/native integration and other explicit Telegram host capabilities.
- Web and Telegram use distinct authentication transports but resolve to the same canonical HOOMA User. Credential conflict must fail closed; never create parallel Web/Telegram user authorities.
- Shared product/brand assets have one governed source. Do not maintain Telegram binary copies merely because Telegram is a delivery surface.
- Production Web and Telegram must traverse the same explicitly configured canonical API authority for that environment. Runtime authority is proved by actual traffic/data/resource ownership, never inferred from a Railway service name.
- Exactly one runtime owner per Telegram bot/environment may perform replaceable external bot configuration such as the Mini App menu URL.
- Production canonical origins/API targets must be explicit and fail closed when missing. Localhost development defaults and silent fallback to a staging-labelled/legacy service are not valid production authority.
- A compatibility redirect may preserve an old Telegram URL, but it must redirect into the canonical Web `/telegram` entry and must never become a second product implementation.

## 2. Pre-build gate (proportionate)

Before the first edit of a task, do the checks that the task's size and risk call for. A one-line correction needs a fraction of what a schema change does, but none of these may be skipped when they apply:

1. Confirm repository and branch, and note the current branch HEAD.
2. Read the governing sources that concern the subject (not every document in full).
3. Trace the issue from its actual source through the layers it touches (see §3).
4. Search for the existing owner first: routes, services, repositories, models, components, hooks, stores, styles, tests, migrations, scripts and documentation. **Original canonical implementation first**: extend or fix the existing owner; never add a parallel implementation.
5. Identify the authoritative source that should change, and keep the task boundary narrow. Work one issue at a time unless the product owner asks for parallel scope.
6. Re-check the branch before writing and before pushing. If it moved, inspect the incoming changes; they only block you when they overlap your files or concept (see §6).
7. Identify which authoritative documents the task affects.

Inspection is for understanding the code you are about to change. Do not repeat an audit that the repository or a prior report already established; cite it and continue.

No edit is allowed merely because a symptom is visible in the frontend.

---

## 3. Trace from source, not from symptoms

For backend/data behavior, inspect the applicable chain:

`UI / client -> contract -> HTTP route -> auth/authz -> application service/domain policy -> repository port -> infrastructure repository -> Prisma schema/migration -> PostgreSQL/Redis/storage -> Railway runtime/config`

For UI behavior, inspect the applicable chain:

`data/state -> trigger/lifecycle -> component -> parent/layout hierarchy -> shared component/hook/provider -> CSS/layout/positioning -> responsive/mobile/Telegram behavior`

For authentication, inspect Web and Telegram transports separately while preserving one canonical HOOMA User.

For production defects, source inspection alone may be insufficient. Inspect real logs, environment configuration, database state, or deployment evidence when they are relevant and available.

---

## 4. Root-cause rules

Mandatory:

- Fix the authoritative source, not a downstream symptom.
- No patching around broken architecture.
- No arbitrary z-index escalation, hardcoded offsets, duplicate state, duplicate API clients, duplicate role systems, duplicate tables, or shadow models to make a symptom disappear.
- No silent compatibility layer for a pre-release mistake unless the product owner explicitly requires backward compatibility.
- No fake or partial implementation may be presented as complete.
- No production mock data.
- No guessed IDs, dates, places, users, roles, URLs, credentials, or business state.
- No hardcoded secrets, Telegram bot credentials, database credentials, or environment-specific service URLs when configuration belongs in environment variables.
- No frontend-only authorization for protected behavior.
- No direct production-database patch used as a substitute for a correct migration/source fix.
- Do not use `prisma db push` as a substitute for governed migration work.
- CI verifies the repository; CI must not commit, push, or repair source files.
- Use permanent regression tests in the existing test structure. Do not create disposable `test.ts`/scratch test files and leave them behind.

When a shared component/service/domain is the source, fix it there instead of overriding every consumer.

---

## 5. Domain, scalability, and dependency discipline

Every durable product concept must have one clean canonical domain. Domain ownership is an operational scalability rule, not just a folder preference: clean boundaries keep queries, transactions, caches, authorization, frontend state, deployment work, and future scaling independently understandable as HOOMA grows to many users.

Mandatory:

- One authoritative owner per concept.
- Reuse existing domain services and shared resources instead of creating parallel implementations.
- Preserve explicit one-way dependency direction and avoid circular dependencies.
- A lower-level canonical domain must not import a higher-level product domain merely to make one workflow convenient.
- Cross-domain workflows use explicit application ports/orchestrators while the owning domain retains its own business and persistence authority.
- Cross-domain consumers depend on the narrowest sufficient consumer-specific application capability/port; do not inject a complete foreign application service when a smaller capability satisfies the need.
- Application/domain code in one domain must not import another domain's infrastructure implementation; bootstrap/composition wiring may connect owner-provided implementations to explicit ports.
- A domain must not directly mutate another domain's canonical persistence. Shared transaction or atomicity requirements do not transfer ownership; use an owner-controlled transaction-capable boundary.
- An orchestrator may coordinate multiple domains but must not absorb their business rules, authorization, repositories, or canonical persistence ownership.
- Do not create a universal cross-domain service, repository, permissions gateway, or generic business owner. Shared primitives are allowed; shared business ownership is not.
- Do not create a second canonical service, persistence owner, parallel business model, or source of truth for an existing responsibility.
- Keep HTTP/transport concerns out of domain/application policy.
- Keep Prisma/database-specific behavior in infrastructure/repository boundaries.
- Keep authorization server-side and capability-specific.
- **Modular monolith is permitted and is the current architecture**: one deployable API with domain modules, one Worker, one Web application. Domain boundaries are enforced inside it by ownership, one-way dependencies and narrow ports, not by splitting deployables. The "no monolithic authorities" rule below forbids cross-domain catch-alls, not a single deployable.
- **Fair domain ownership**: a concept belongs to the domain whose invariants define it, regardless of which feature first needed it. A consuming domain may own the composition and presentation of a workflow (for example Drive owns Ride authorization, projections and composition) while the provider domain keeps its data and rules (for example Global Maps owns the renderer, GPS, geocoding and routing; Whistle owns messaging). Neither side absorbs the other's authority, and a domain is not blocked from delivering because a neighbour has not.
- Keep PostgreSQL as durable business truth, Redis as transient infrastructure where designed, and object storage for media bytes.
- Never persist Whistle body content in PostgreSQL, logs, analytics, audit metadata, outbox payloads, notifications, URLs, or query strings.
- Global App Admin is `PLATFORM_ADMIN`; scoped Team/Community/product roles must not be renamed to generic Admin.
- Public browsing stays public where product rules require it; authentication belongs at protected-action/private-data boundaries.

### No monolithic authorities

Do **not** create or expand monolithic files, scripts, services, repositories, clients, contracts, state stores, controllers, components, or catch-all modules that own unrelated domains.

Examples of forbidden direction include:

- one contract file that becomes the authority for Places + Pitch + Platform Admin + another product;
- one application service that mixes public reads, owner writes, moderation, unrelated domain policy, and persistence orchestration;
- one repository that becomes the persistence owner for unrelated domain tables merely because the tables are relationally connected;
- one frontend API client/store that becomes the gateway for unrelated products;
- one large migration/repair/normalization script that changes several independent domains at once;
- a generic `shared`, `common`, `management`, `platform`, or `utils` module used to hide unclear ownership.

A script must be single-purpose and bounded. A domain may share genuinely generic primitives, but shared code must not become a second business owner or a dumping ground.

When a file/module is growing across multiple domain responsibilities, stop and identify the owning domains before adding more code. Split by ownership at the authoritative boundary instead of adding another conditional branch to the catch-all.

Performance and user experience must be considered at the domain boundary. Avoid architectures that force unrelated data to load, validate, lock, cache, or rerender together when the user only needs one product flow.

---

## 6. Parallel-agent / concurrency boundary

Unless the product owner explicitly instructs otherwise, **never interfere with another agent's active work**.

That means:

- Do not revert, delete, “clean up,” rename, move, or rewrite another agent's files because you disagree with the direction.
- Do not fight another writer by repeatedly re-applying changes.
- Do not force-push, hard-reset, or move a shared branch backward.
- Do not overwrite a non-fast-forward update.
- Do not modify unrelated files while “already in the area.”
- Do not adopt another agent's task without being asked.

Independent authorized agents continue productive work in parallel. A moved HEAD is normal, not a stop signal. Before you commit or push:

1. fetch the new HEAD and inspect the incoming commits and diff;
2. if they are unrelated to your files and concept, rebuild or merge your change on the new HEAD without altering the incoming work and continue;
3. if they overlap your task or the ownership is unclear, stop that write and report the conflict.

A non-fast-forward rejection is a safety signal, not a reason to force the update.

---

## 7. Change discipline and living documentation

Every implementation should be the smallest complete source-level change that solves the assigned issue.

Before adding a new file/model/endpoint/store/component/script, prove an equivalent authoritative implementation does not already exist.

When changing schema or contracts, inspect and reconcile all consumers. When changing a shared API, inspect Web and Telegram consumers. When changing authorization, inspect every route/service path that uses the affected policy.

Do not opportunistically refactor unrelated code in the same task.

Documentation is part of the implementation and must stay alive with the source. **Every task must audit which documents it affects and update only those authoritative documents before completion.** Do not touch a document whose subject the task did not change. A task that changes product behavior, architecture, canonical data ownership, migrations, runtime topology, routes, authorization, or implementation state is not complete while its governing documentation still describes the old state.

Use the existing authoritative document for the subject instead of creating a new overlapping status/architecture file:

- product behavior -> `requirements.md`;
- repository/domain architecture -> `structure.md`;
- canonical data/authority -> `docs/CANONICAL_MODEL.md`;
- architectural decisions -> `docs/DECISIONS.md`;
- execution discipline -> `AGENTS.md` / `docs/LIVING_BUILD_PLAN.md`;
- durable implementation history/evidence -> `progress.md`.

Do not duplicate an authoritative document just to record the same truth in another place. Canonical project documents describe durable product, architecture, authority, execution rules, and durable progress; they must not embed mutable branch/PR/SHA/CI/deployment snapshots or execution roadmaps as current truth.

Before consequential work, inspect the live repository and relevant runtime evidence directly. In-flight work may be inspected as evidence, but it does not override the eight canonical documents or become current product truth merely because it exists in a branch or pull request.

---

## 8. Verification is part of the implementation

Run the verification that proves the changed slice and its regression risk, using the lowest sufficient level (see the ladder in `docs/LIVING_BUILD_PLAN.md`). Prefer a few meaningful permanent regression tests at the real boundary (authorization, persistence, concurrency, contract) over broad or duplicated suites, and reuse existing tests and fixtures. Depending on scope, this can include:

- typecheck/build;
- focused unit/regression tests;
- real PostgreSQL integration tests;
- real Redis integration tests;
- migration validate/status/deploy against disposable or intended infrastructure;
- API read-back;
- Web/Telegram route behavior;
- Railway build/deploy/health/log evidence;
- production smoke verification when explicitly appropriate and safe;
- documentation/source consistency review for the changed domain.

Never say “fixed,” “working,” “deployed,” “complete,” or “DONE” beyond what the evidence proves.

If a check cannot be run, state exactly what remains unverified.

---

## 9. Mandatory completion report

Every finished task report must include the following. Scale the detail to the task: a small correction needs a few exact lines per item, not a long document, but no item may be omitted or replaced by an unsupported claim.

- **Issue / root cause** — what was actually wrong.
- **Source trace** — which layers were inspected and why the chosen source is authoritative.
- **Changed files** — exact file list.
- **Documentation updated** — exact governing/current-state docs changed, or an explicit statement that the task was audited and no document required a change.
- **Commit / branch head** — exact SHA when repository changes were made.
- **Proof** — tests, builds, logs, migration checks, runtime evidence, documentation consistency, or other concrete verification.
- **Not verified / remaining risk** — explicit gaps; never hide them.
- **Implementation score: X/10** — evidence-based using the rubric in `docs/LIVING_BUILD_PLAN.md`.
- **Next issue** — state that it was not started unless the product owner explicitly requested continuation.

No vague “everything looks good” reports.

---

## 10. Stop conditions

Stop and report instead of improvising when:

- requirements conflict and the sources above cannot resolve it;
- the correct source cannot be identified;
- another agent is actively modifying overlapping work and ownership is unclear;
- a destructive migration/data operation is required but not authorized;
- required infrastructure or access is genuinely unavailable and cannot be reproduced locally;
- runtime evidence contradicts the expected architecture;
- the only apparent solution is a workaround rather than a source fix;
- implementing the request would require inventing missing product behavior;
- the only way forward appears to require creating another cross-domain monolith or duplicate source of truth.

Ordinary solvable engineering mechanics are not stop conditions: installing dependencies, starting a disposable local PostgreSQL/Redis, regenerating the Prisma client or built packages, merging a moved branch, or rerunning a failing job. Solve them and continue.

Stopping with evidence is correct engineering. Guessing is not. Idling over a solvable step is not either.

---

## 11. Authorization boundaries — freeze unsafe merges, not productive work

Ordinary in-scope implementation, corrections, tests, documentation, branches and draft pull requests by an authorized agent do not need repeated approval. Do not re-ask for permission that the current task already grants, and do not stop other agents' independent work because one change is waiting.

The following need explicit Product Owner (or owner-delegated coordinator) authorization and are never inferred from a task, a report or another agent's prompt:

- merging, and promotion to `main` / `HoomaUltimate`;
- applying a migration to, or otherwise writing to, a hosted database;
- changing Railway service, environment-variable or deployment configuration;
- destructive branch, data or resource operations, API retargeting, and service retirement or consolidation.

When one of these is pending, freeze that action only. Preserve the accepted candidate (do not move an accepted head without cause), keep working on other in-scope tasks, and prepare the procedure, evidence and rollback so authorization can be acted on immediately. A coordinating agent assigned by the owner keeps ownership of shared CI reconciliation; do not edit unrelated shared tests inside a feature change. A successful retry of a flaky job is not a root-cause resolution, and a failure reproduced on the base branch shows only that it predates the candidate.

---

## 11A. Permanent delivery and replacement rules

- **Original canonical implementation first**; then reuse, replace, reconcile and clean. No duplicated implementations or competing authorities.
- **Replacing a mechanism** means migrating every affected consumer, verifying the replacement and removing confirmed superseded code in the same delivery. Do not leave a parallel old path.
- **One authority each:** Global Theme (appearance tokens), Global Media (`hooma-media`), Maps foundation (no Google geographic dependency). Domains consume them and never carry private copies.
- **Product worlds load independently:** each loads only its own queries, providers and shared capabilities; no unrelated initialization, polling, locks or rerenders.
- **Newer explicit owner decisions supersede obsolete product text** but never unrelated architecture, security or privacy rules; record the supersession in the owning documents and keep the historical decision.
- **Complete the delivery cycle** (inspect, change, verify, report) without unnecessary approval loops; consequential operations still need the authorization in §11. Keep tests lean and meaningful, and report only evidence-backed completion.

## 12. Preserved product-owner invariants

Reconciling working rules never weakens these locked invariants: one product frontend and API behavior shared by Browser and Telegram (§1A); phone-first UI (§0A); the canonical Global Media bucket and its lifecycle (§0); server-side authorization and privacy boundaries for account and message data, including no Whistle body persistence (map and location privacy is not a locked invariant: the owner decision of 23 Dec 2026 removed private map and location restrictions, and public or private is the user's choice); and zero Google geographic dependency — geographic functionality uses the approved OpenStreetMap and driving stack, enforced mechanically by `scripts/architecture-check.mjs`.
