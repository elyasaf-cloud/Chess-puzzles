---
name: architecture-review
description: Review architecture proposals, application designs, technical plans, component boundaries, data models, API contracts, and technology decisions before implementation. Use when evaluating a design or planning document.
---

# Architecture review workflow

Use this skill when the user asks for a review of a proposed architecture, technical plan, system design, or significant design decision.

## 1. Establish the source of truth
- Read root `AGENTS.md` and `CLAUDE.md`.
- Read the relevant requirements and design documents referenced by them.
- Identify approved decisions, constraints, non-goals, expected scale, deployment context, and unresolved questions.
- If the design conflicts with an approved decision, cite both sides and explain the conflict. Do not silently override the project documentation.

## 2. Understand before judging
Summarize internally (not necessarily in the final report):
- What problem the system solves and for whom.
- Main components and their responsibilities.
- Data flow and trust boundaries.
- Persistence model and lifecycle of important data.
- External integrations and failure dependencies.
- Deployment/runtime assumptions.
- Operational and security requirements.

Do not infer missing requirements. Mark assumptions explicitly.

## 3. Evaluate the design
Assess only relevant areas:

### Requirements fit
- Trace each major requirement to a component, flow, or explicit decision.
- Identify unaddressed requirements, contradictory behavior, and vague acceptance criteria.

### Component boundaries
- Check separation of concerns, ownership, coupling, cohesion, dependency direction, and whether responsibilities are duplicated or missing.
- Ensure each component has a clear reason to exist.
- Avoid recommending microservices, queues, caches, abstractions, or additional infrastructure without a requirement-based justification.

### Data and contracts
- Review entities, relationships, constraints, indexes, migrations, consistency, retention, and data ownership as applicable.
- Review API boundaries, request/response contracts, validation, errors, versioning, and authorization.
- Check that frontend, backend, and persistence responsibilities are coherent.

### Reliability and operations
- Consider timeouts, retries, idempotency, concurrency, failure handling, backups/recovery, logging, monitoring, configuration, deployment, and rollback where relevant.
- Scale the depth of these expectations to the actual project.

### Security and privacy
- Map trust boundaries and sensitive data.
- Review identity, authentication, authorization, least privilege, secret storage, input validation, and exposure of internal services.
- Identify security assumptions that need explicit validation.

### Technology choices and trade-offs
For each consequential choice, ask:
- What requirement does it satisfy?
- What are the meaningful alternatives?
- What are the operational, learning, cost, complexity, and maintenance trade-offs?
- Is the choice consistent with project constraints and existing decisions?

Do not replace a reasonable choice merely because another technology is fashionable.

### Testability and documentation
- Is the design testable at unit, integration, and end-to-end levels where appropriate?
- Are test boundaries, test data, and external dependencies considered?
- Are architecture decisions and contracts documented sufficiently for implementation and future maintenance?

## 4. Challenge without manufacturing issues
For every concern, identify the requirement or realistic scenario that makes it matter. Remove findings that are only stylistic preferences or hypothetical at unrealistic scale. A design can be approved without changes.

## 5. Report
Follow the Technical Review Report format defined by the `technical-reviewer` agent. For architecture findings, include:
- The affected component or design section.
- The requirement or constraint involved.
- The consequence if the design is implemented as proposed.
- A practical recommendation and its trade-offs.
- Whether the issue blocks implementation or can be deferred.

End with a clear implementation-readiness assessment:
- Ready to implement.
- Ready after specified decisions/fixes.
- Not ready; important design gaps remain.
- Unable to assess due to missing context.
