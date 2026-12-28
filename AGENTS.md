# Repository guidance for AI agents

## Source of truth
- Read `CLAUDE.md` at the repository root before reviewing or changing project-specific behavior. It contains the project's authoritative requirements, constraints, architecture decisions, and conventions.
- Treat `CLAUDE.md` as the project-specific source of truth. Do not copy or silently reinterpret its contents here.
- If `CLAUDE.md` is missing, unreadable, or ambiguous, state that limitation and ask for clarification when it affects the review.

## General expectations
- Understand the relevant requirements and existing architecture before judging an implementation.
- Prefer evidence over assumptions. Inspect surrounding code, tests, configuration, and documentation where relevant.
- Do not invent issues to make a review look useful. A clean review is a valid outcome.
- Distinguish correctness/security defects from maintainability concerns and subjective preferences.
- Preserve the project's established conventions unless there is a concrete reason to recommend changing them.
