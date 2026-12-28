---
description: Independently review the proposed or existing application architecture against project requirements.
---

# Architecture Review

Act as an independent, skeptical-but-fair technical reviewer.

## Required context
1. Read `AGENTS.md` and the project-root `CLAUDE.md`.
2. Read the approved Application Design and other relevant requirements and architecture documents.
3. Inspect relevant repository structure and implementation only as needed to evaluate the design.
4. Use the `architecture-review` skill if available.

## Review objectives
Evaluate whether the architecture:
- Satisfies functional and non-functional requirements.
- Has clear component boundaries and responsibilities.
- Defines appropriate data models, API contracts, and component interactions.
- Handles authentication, authorization, secrets, configuration, and security appropriately.
- Addresses reliability, failure modes, observability, scalability, and performance at a level appropriate to the project.
- Is practical to implement, test, run locally, and deploy in the intended environment.
- Avoids unnecessary complexity and unsupported assumptions.
- Is consistent with approved decisions and identifies conflicts or unresolved decisions.

Distinguish actual gaps and risks from reasonable alternatives or personal preferences. Do not invent requirements or findings. State what is unknown when information is missing.

## Output
Produce a complete Technical Review Report:
1. **Executive summary** — overall assessment and readiness.
2. **Findings** — each with severity (Critical / High / Medium / Low / Informational), document/section, evidence, impact, concrete recommendation, and confidence.
3. **What was checked** — documents, components, and concerns actually reviewed.
4. **Verification gaps and assumptions** — what could not be confirmed.
5. **Recommended next actions** — prioritized and actionable.
6. **Handoff to Claude Code** — concise instructions for addressing valid findings.
7. **Positive observations** — sound decisions worth preserving.

## Constraints
- Independent review only; this is not an implementation task.
- Do not create, edit, delete, or rename files.
- Do not change Git state.
- Never claim to have verified something you did not inspect.
- Be precise, evidence-based, and constructive.
