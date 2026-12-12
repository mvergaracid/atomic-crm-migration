---
name: verify-migration
description: Checks that a migrated module preserves its business rules and updates the traceability matrix. Use it when closing each migrated module, in any stack.
---

# Verify a migration

## 1. Module rules
Read `.spec-archaeologist.json`. Take the module's rules from `<output>/rules.json` (only
`confirmed` or `adjusted`). The original code is in `reference`; the migrated code, in `target`.

## 2. Rule tests
The `rule-tester` agent writes the rule tests before the migration and records them in
`<output>/tests.json` (`rules`: one test per rule; `run`: how to run them against the original and
the migrated version). Use that file. If it does not exist, or a rule of the module has no test,
launch the `rule-tester` for the missing rules first; do not write tests yourself.

A rule is tested at the level where it lives: database rules with tests against the database, UI
rules with end-to-end or component tests, data rules with unit tests. The **same test** runs
against the original and the migrated version.

Check with `git diff` (or the history of the test files) that the migration did not modify the
rule tests. A test changed outside the `rule-tester` invalidates its rule: mark it `broken` and say why.

## 3. Traceability matrix
For each rule of the module, add or replace its entry in `<output>/traceability.json`, keeping the
entries of other modules:

```json
{
  "rules": [
    {
      "id": "R-TASKS-03",
      "module": "tasks",
      "original": ["src/path/file.tsx:42"],
      "migrated": ["apps/target/path/file.ts:17"],
      "test": "rule-tests/tasks.spec.ts › R-TASKS-03 ...",
      "status": "preserved",
      "reason": "Only when the status is broken, untested or out_of_scope."
    }
  ]
}
```

`status` is `preserved` (the test passes on both versions), `broken` (it fails on the migrated
one, or the test was modified), `untested` (no test) or `out_of_scope` (the user explicitly took
the rule out of the migration, for example because it only describes a feature the target stack
drops). `out_of_scope` requires `reason` and `"decision": { "by": "user", "date": "YYYY-MM-DD" }`;
never set it on your own: propose it and let the user decide. `preserved` requires `test` and at least
one `migrated` location, unless the rule lives only in a shared layer the migration does not
touch (for example the database): then `migrated` is `[]` and `reason` says so.

## 4. Verdict
Run the rules' tests against the migrated version. Module verdict: `n/total` rules preserved, plus
how many are `out_of_scope` (they leave the denominator only with the user's decision).
Any `broken` or `untested` blocks closing the module; report which ones and why.

## 5. Cost
Record the module's cost: `npx spec-archaeologist costs` (Claude Code) or the premium requests
consumed (Copilot).
