# Copilot repository instructions

Before any project-specific review or implementation, read the repository-root [`AGENTS.md`](../AGENTS.md) and [`CLAUDE.md`](../CLAUDE.md).

`CLAUDE.md` is the authoritative source for project requirements, architecture decisions, constraints, and conventions. `AGENTS.md` explains the shared agent guidance. Do not duplicate the contents of `CLAUDE.md` here.

For reviews, use the `technical-reviewer` custom agent when available. It is read-only and must not modify files. Use the `architecture-review` or `code-review` skill for the matching review type. If a referenced file cannot be accessed, say so rather than assuming its contents.
