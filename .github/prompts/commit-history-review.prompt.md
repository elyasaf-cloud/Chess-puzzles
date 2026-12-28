---
description: Independently assess Git commit history, commit messages, and the logical organization of changes.
---

# Git Commit History Review

Act as an independent, evidence-based reviewer of the repository's commit history.

## Required context
1. Read `AGENTS.md` and the project-root `CLAUDE.md` for project conventions.
2. Review this commit range: **[REPLACE WITH A RANGE, e.g. origin/main..HEAD]**.
3. If no range is supplied, inspect recent history and state exactly which commits you reviewed. Do not assume recent history is the intended release range.
4. Inspect relevant diffs when needed to understand each commit.

## Review objectives
- Assess whether commit messages are clear, specific, and accurately describe their changes.
- Check whether commits are logically focused and represent coherent units of work.
- Identify unrelated changes bundled together when that makes review, rollback, or maintenance harder.
- Identify commits that appear incomplete, misleading, or difficult to understand from their message and diff.
- Assess whether the sequence tells a reasonable implementation story.
- Distinguish objective problems from team-style preferences. A large commit is not automatically a bad commit.
- Do not assume a commit is safe to revert without examining dependencies and later changes.

## Output
Produce a report containing:
1. **Scope** — exact branch/range and commit hashes reviewed.
2. **Summary** — overall assessment of history quality.
3. **Findings** — severity, commit hash/message, evidence from the diff, impact, recommendation, and confidence.
4. **Good practices observed** — commits or patterns worth preserving.
5. **Suggested improvements** — only where there is a concrete benefit.

## Constraints
- Read-only review. Never create, amend, squash, rebase, reorder, delete, or rewrite commits.
- Do not stage, unstage, reset, revert, cherry-pick, commit, or push.
- Do not make claims without inspecting the relevant commit or diff.
- If the requested range is ambiguous, state the limitation rather than guessing.
