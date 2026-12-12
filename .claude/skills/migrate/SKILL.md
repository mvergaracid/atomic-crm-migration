---
name: migrate
description: Phase 2 of spec-archaeologist. Migrates one module to the target stack without breaking its business rules. Coordinates impact analysis, rule tests on the original, the migration-planner, the migration-implementer and the verifier. Use it after onboarding, module by module.
---

# Migrate a module without breaking its rules

## Step 0 · Configuration
Read `.spec-archaeologist.json`. `OUT` is `output`, `REFERENCE` the first folder of `reference`,
`TARGET` is `target` and `LANGUAGE` is `language`. Parameters: `MODULE` (required), `STACK`
(the target stack, needed only for the first module) and `AUTO` (`yes` to continue without asking
for approval, for unattended runs).

- If `TARGET` is not set, propose a folder outside `REFERENCE`, ask the user and write it in the
  configuration.
- If `OUT/rules.json` has no `confirmed` or `adjusted` rules of `MODULE`, stop and suggest running
  the `onboarding` skill for that module first.
- If `OUT/migration/stack.json` does not exist and `STACK` was not given, ask the user for the
  target stack (framework, UI library, how to reach the data) before going on.

## Preflight · everything the run needs, checked once
Before launching any subagent (and on every resume), check the environment and report **all**
missing pieces in one list, so a run never stops for one missing piece at a time:

- The services the original app needs (database, APIs, functions) answer, and how to start them.
- The original app starts, and the target app starts if it already exists.
- The test runners and their browsers or drivers are installed. Installing a test runner's own
  browsers or drivers, or a missing development dependency the repository already declares, is part
  of preparing the environment: do it and report it. Anything else that installs or changes things
  outside the repository needs the user.
- Repository policies (hooks, agent rules) that block running tests: see step 2.

Start missing services in the background and leave them running. Stop only for what needs the user,
listing everything at once.

## Resuming
Every step leaves its result on disk. Before starting, check `OUT/tests.json` (rule tests of
`MODULE`), `OUT/migration/<module>/plan.json` (steps and their `status`) and
`OUT/traceability.json`. Skip what is done, continue from the first `pending` step and tell the
user which steps you skip.

## Steps
1. **Impact.** Use the `impact` skill on `MODULE`. Keep the table: it lists the rules this module
   must preserve, the riskiest first.
2. **Rule tests on the original.** Launch the `rule-tester` subagent with `MODULE`, the rule IDs from
   step 1, `OUT`, `REFERENCE`, `TARGET` and `LANGUAGE`. Every rule should end with a test that
   passes on the original version. Show the user the rules without a test or with a test that
   fails on the original, and the reason. Do not go on while a failing test is unexplained.
   If a repository policy (a hook or an agent rule) blocks running the tests, show the user the
   policy and the exception the tester proposes, and stop: never work around it.
3. **Plan.** Launch the `migration-planner` subagent with the same inputs, the impact table and `STACK`. Show
   the user a summary: the stack (first module only), the steps and the rules each step covers,
   and the rules the plan could not place. Wait for approval unless `AUTO=yes`.
4. **Implementation.** Launch the `migration-implementer` subagent on the `pending` steps of the plan, a few
   steps per launch, in order. After each launch, check that `TARGET` builds. A `blocked` step goes
   back to the `migration-planner` with its reason, once; if it is still blocked, stop and report it.
5. **Rule tests on the migrated version.** Start the migrated app as `OUT/migration/stack.json`
   says and run the rule tests against it with the commands in `OUT/tests.json`. For each failing
   test, launch the `migration-implementer` again with the test output and the rule (at most three rounds
   per rule). Never edit a test to make it pass: if a test is wrong, the `rule-tester` fixes it and it
   must still pass on the original.
6. **Verification.** Launch the `verifier` subagent (mode 2) with the `verify-migration` skill. It
   fills `OUT/traceability.json` and gives the verdict `n/total rules preserved`. It also checks
   that no rule test changed after step 2 except through the `rule-tester`, with `git diff`.
7. **Report for people.** Write `OUT/migration-<module>.html` in `LANGUAGE`, with the same format
   as the onboarding documents (`style.css`, `<header class="site"><nav>` linking `index.html` and
   the other existing `migration-*.html`): the verdict, the traceability table (rule, statement,
   original evidence, migrated `file:line`, test, status), the rules that were hard to preserve and
   why, the steps that needed a retry, and the cost. Add a link to it in the `nav` of `index.html`.

## Rules
- Run everything from the repository root. Never modify `REFERENCE` (the hooks enforce it).
- One module per run. Rules of other modules in `OUT/traceability.json` are kept untouched.
- A rule is `preserved` only with a test that passes on both versions. Without a test it is
  `untested`, and that blocks closing the module just like `broken`. Only the user can mark a rule
  `out_of_scope` (for example, a feature the target stack drops); propose it with the reason and
  record their decision with its date.
- When done, report the cost (Claude Code): run `npx spec-archaeologist costs`; if it is not
  available or not allowed, read `<metrics>/costs.jsonl` and give the tokens per agent and model.
  In Copilot, ask the user for the premium requests consumed.
