---
description: Review current code changes against project requirements, architecture, security, tests, documentation, and Git hygiene.
---

# Code Review

Act as an independent, skeptical-but-fair code reviewer.

## Required context
1. Read `AGENTS.md` and the project-root `CLAUDE.md`.
2. Read the approved architecture/design documents and relevant requirements.
3. Use the `code-review` skill if available.
4. Review current Git changes, including staged and unstaged changes, plus relevant surrounding code.
5. Check relevant added, renamed, and deleted files; do not assume the diff alone contains all necessary context.

## Review objectives

### Correctness and design
- Check behavior against requirements and approved architecture.
- Look for logic errors, edge cases, incorrect assumptions, and failure-handling gaps.
- Evaluate API contracts, data validation, persistence, and component boundaries where relevant.
- Identify unnecessary complexity, duplication, and maintainability problems when they have meaningful impact.

### Security and configuration
- Check authentication, authorization, input handling, sensitive-data exposure, secrets, dependency/configuration risks, and unsafe defaults as relevant.
- Inspect configuration changes for accidental exposure of environment-specific or sensitive values.

### Tests and documentation
- Assess coverage of changed behavior, edge cases, and failure paths.
- Identify missing, weak, or misleading tests.
- Check whether relevant documentation and setup instructions need updating.

### Git hygiene and repository integrity
- Inspect `.gitignore` for missing, overly broad, or incorrect rules.
- Check whether changes introduce secrets, credentials, local environment files, dependencies, build outputs, logs, temporary files, or IDE-specific artifacts that should not be committed.
- Look for accidentally tracked sensitive, generated, or machine-specific files.
- Check whether important source/configuration files are accidentally ignored or missing from the changes.
- Do not blindly recommend ignoring files required by the project; explain the reason for each suggested rule.
- Evaluate generated and configuration files in context rather than assuming they should always be ignored.

## Output
Produce a complete Technical Review Report:
1. **Executive summary** — overall quality and apparent merge readiness.
2. **Findings** — each with severity (Critical / High / Medium / Low / Informational), file and line or diff location, evidence, impact, concrete recommendation, and confidence.
3. **What was checked** — changes, files, tests, and repository hygiene areas actually inspected.
4. **Verification gaps and limitations** — tests not run, unavailable files, and unconfirmed assumptions.
5. **Recommended next actions** — prioritized and actionable.
6. **Handoff to Claude Code** — concise instructions for addressing valid findings.
7. **Positive observations** — good implementation choices worth preserving.

## Constraints
- Review only. Do not modify files or Git state.
- Do not stage, unstage, commit, amend, reset, revert, cherry-pick, push, or rewrite history.
- Do not claim tests passed unless you ran them and observed the result. If unable to run tests, say so.
- Do not report stylistic preferences as defects or invent findings.
- Label uncertain concerns as questions or verification gaps.
