---
name: extract-rules
description: Procedure and format for extracting business rules from code, database and tests, with file:line evidence. Use it when cataloging the rules of a module.
---

# Extract business rules

## What a rule is
A statement about the system's behavior that matters to the business and can be checked with a
test. Examples of the shape:
- "A deal can only be in one of the stages configured in `dealStages`."
- "When a company is deleted, its contacts are left without a company (they are not deleted)."
- "An overdue task shows up on the dashboard with a late indicator."

Not rules: styling details, variable names, component structure.

## Search order
1. Deterministic analysis: `Grep` for domain constants, validators, `required`, `defaultValue`,
   filters, state transitions.
2. Database: schema, `check`, triggers, views, RLS policies.
3. Data provider: transformations before reading or writing.
4. Framework: behavior the code gets without writing it (kind `implicit`, source `framework`).
5. Existing tests: they confirm intent; use them as additional evidence.

## Format
Follow `rules.schema.json`, next to this file. IDs are `R-<MODULE>-<nn>`, for example `R-DEALS-03`.
Evidence is always `path/relative/to/the/repo:line` or `path:start-end`.
Write `statement` in the `language` set in `.spec-archaeologist.json`; keys and enum values stay in English.

## Confidence
- `0.9–1.0`: the rule is written literally in the code or the database.
- `0.6–0.8`: deduced from several pieces that agree.
- `< 0.6`: inferred; needs human review and goes to the risk list.
