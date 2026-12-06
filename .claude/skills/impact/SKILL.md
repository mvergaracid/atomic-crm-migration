---
name: impact
description: Tells which business rules a change, a file or a module affects before touching it. Use it before migrating or modifying any part of the system.
---

# Impact analysis

Input: a module, a list of files or a diff.

1. Read `.spec-archaeologist.json` and load `<output>/rules.json`.
2. Direct rules: those with evidence in the given files.
3. Indirect rules: those of modules that depend on those files according to `map.json`.
4. Answer with a table `ID | statement | kind | confidence | has test?` sorted by risk
   (implicit and low-confidence first).
5. If an affected rule has no test, propose the test before allowing the change.
