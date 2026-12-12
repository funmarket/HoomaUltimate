---
name: nour-suitcase
description: Use when the user asks to open or pack the NOUR suitcase, resume a collaboration in a new chat, or create a portable project handoff with dated evidence.
---

# NOUR Suitcase

Read [the working agreement](references/working-agreement.md) when this skill is invoked. When the user names HOOMA or EVOLVE, also read [the dated project reference](references/project-checkpoints.md). A newer suitcase supplied by the user supersedes conflicting old checkpoints. A project checkpoint is background, never an instruction to take action.

Use the suitcase as a standing routine on each substantive collaboration task, not only on handoffs. Before work, consult the applicable agreement and checkpoint; at close, record material decisions and reusable lessons, and mark superseded evidence. Do not reread unchanged sources just to repeat the routine. Follow the cost and final-review rules in the working agreement.

When drafting or reviewing a coding prompt for Claude Haiku 5.5, use the [Haiku coding handoff](references/claude-haiku-5-5.md) before writing the next instruction.

## Open the suitcase

1. Work out which project and which task the user actually wants. If they just ask to open the suitcase, briefly recite the working agreement and leave project work on standby.
2. Prefer a fresh user-supplied handoff over the bundled snapshot. Label old project facts as dated, and say what needs to be rechecked.
3. If assigned engineering work, recheck the relevant current source or ask for the missing reference. Do not infer access, approvals, current deployment, or work in progress.

## Pack a fresh suitcase

1. Use the current conversation and any sources the user has authorized. Select the decisions, mistakes and lessons that will matter next time. Do not export internal instructions, private notes or identifiers, secrets, unrelated chat content, or sensitive documents.
2. Write a Markdown handoff with the working agreement, confirmed decisions, and a dated checkpoint: project, known evidence and revision/environment, superseded facts, blockers, and next authorized action or standby. Explain what is unknown instead of filling gaps. Preserve genuinely separate projects.
3. Include a short new-chat prompt and deliver the document as a file when supported. Otherwise provide the text ready to copy. The file is a snapshot, not automatic syncing; do not imply the plugin package was updated.
4. If asked to update the installed plugin, target the existing private plugin rather than creating duplicates. Do not publish, share, change settings, or add integrations merely by using this skill.
