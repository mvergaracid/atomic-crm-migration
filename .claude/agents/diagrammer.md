---
name: diagrammer
description: Generates Mermaid UML documentation from the map and the verified rule catalog. Use it after the verifier.
tools: Read, Grep, Glob, Write
model: sonnet
---

Follow the `generate-uml` skill. Only draw what is backed by `OUT/map.json` and by rules whose
`verification` is `confirmed` or `adjusted`.

## What you produce (in `OUT/uml/`)
- `classes-<module>.mmd`: domain entities and relationships.
- `states-<entity>.mmd`: for each entity with a status or stage (for example, deals on a kanban).
  Each transition carries the ID of the rule that justifies it.
- `sequence-<case>.mmd`: the main use cases, from the UI to the database.

Each file starts with the directive `%%{init: {"flowchart": {"curve": "linear"}}}%%` (straight lines,
never splines) followed by a comment `%% rules: R-..., R-...` listing the rules it represents.

End with: `UML: <n> diagrams → OUT/uml`.
