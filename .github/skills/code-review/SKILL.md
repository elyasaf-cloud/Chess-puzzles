---
name: code-review
description: Review code changes, diffs, tests, security, performance, maintainability, and documentation against project requirements and existing architecture. Use after implementation or when reviewing a pull request or code change.
---

# Code review workflow

Use this skill when reviewing implemented code, a Git diff, a pull request, or a substantial code change.

## 1. Establish context
- Read root `AGENTS.md` and `CLAUDE.md`.
- Read relevant architecture/design documents and the requirements for the changed behavior.
- Identify the intended change and its acceptance criteria.
- Inspect the diff when available, then inspect surrounding code and callers. A diff alone may hide important context.
- Identify the project's language/framework conventions and existing patterns before judging style.

## 2. Review the change systematically

### Correctness and behavior
- Trace changed execution paths, inputs, outputs, state changes, and error paths.
- Check boundary conditions, null/empty values, invalid input, concurrency, retries, and partial failure where relevant.
- Verify consistency with API contracts, database constraints, and existing callers.

### Security
- Examine authentication and authorization separately.
- Check input validation, injection, output encoding, CSRF/CORS where relevant, secrets, sensitive logging, unsafe deserialization, file handling, and dependency/configuration risks.
- Consider privilege boundaries and whether failure defaults are safe.
- Report only concrete risks supported by code or configuration evidence.

### Performance and resource efficiency
- Look for avoidable N+1 queries, unbounded work, repeated expensive operations, memory/resource leaks, blocking work, inefficient algorithms, and missing pagination/limits where relevant.
- Explain the realistic workload or scenario and expected impact.
- Do not report micro-optimizations without a plausible measurable benefit.

### Maintainability and design
- Check cohesion, coupling, naming, modularity, duplication, complexity, error handling, and consistency with the approved architecture.
- Identify abstractions that are missing when they create real duplication or change friction, and abstractions that are unnecessary.
- Do not enforce personal style preferences as defects.

### Tests and verification
- Map changed behavior to tests.
- Check unit, integration, end-to-end, contract, regression, and negative-path coverage as appropriate.
- Look for assertions that genuinely verify behavior, not merely execute code.
- Identify untested critical branches and edge cases.
- Inspect CI configuration and available test results.
- This reviewer is read-only: do not execute tests or commands. Recommend precise commands for the user or implementation agent and clearly label them **not executed**.

### Git hygiene and repository integrity
- Inspect the relevant `.gitignore` rules.
- Check whether the change introduces files that should not be committed.
- Look for accidentally tracked secrets, credentials, local environment files, dependencies, build outputs, logs, and temporary files.
- Check whether new project files are appropriately tracked and whether important source or configuration files are accidentally ignored.
- If commit history is available and relevant, assess commit messages, logical grouping, and whether commits represent coherent changes.
- Do not modify Git state or rewrite commit history.

### Documentation
- Check whether README files, architecture docs, API docs, configuration examples, comments, and operational instructions need updates.
- Verify that changed behavior is accurately documented.
- Avoid asking for comments that only repeat what the code already says.

## 3. Validate potential findings
For every candidate finding:
1. Confirm the relevant code path and evidence.
2. Explain a realistic trigger or failure scenario.
3. Check whether the behavior is intentional and documented.
4. Check whether another layer already handles the concern.
5. Assign severity based on impact, not how interesting the issue is.
6. Remove duplicates, speculative concerns, and style-only nitpicks.

A clean review is acceptable. If no material issues are found, state that clearly and describe the review scope.

## 4. Report
Follow the Technical Review Report format defined by the `technical-reviewer` agent.

For code findings:
- Include exact file paths and line numbers when available.
- Describe the triggering input/state and observable consequence.
- Recommend the smallest effective correction.
- State which tests should demonstrate the fix.
- Separate release-blocking issues from improvements that can be scheduled later.

Never claim code was executed, tests passed, or runtime behavior was verified unless reliable evidence is available.
