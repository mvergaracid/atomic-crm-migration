---
name: generate-uml
description: How to produce Mermaid UML diagrams (class, state, sequence) traceable to verified business rules. Use it when documenting a system or a module.
---

# Generate traceable UML

## Diagrams and when
| Diagram | When | Source |
|---|---|---|
| `classDiagram` | Always, one per module | Types, SQL schema, relationships in `map.json` |
| `stateDiagram-v2` | Entities with a status or stage | Transition rules |
| `sequenceDiagram` | Key use cases (create, move stage, close) | UI → data provider → database |

## Straight lines, no curves (mandatory)
Relationships are drawn with **straight segments, never splines**. That way, when the diagram grows
or is rearranged, the lines stay straight and readable instead of bending into curves.

Every `.mmd` starts with this directive, exactly:

```
%%{init: {"flowchart": {"curve": "linear"}}}%%
```

In Mermaid 11 every box-and-arrow diagram (class, state, flowchart, entity-relationship) takes its
line shape from `flowchart.curve`, even when it is not a `flowchart`. Allowed values: `linear`
(default: straight segments) or `step` (right angles, orthogonal style). Never `basis`, `natural`,
`cardinal`, `catmullRom`, `monotoneX/Y` or `bump`, which draw curves.
Sequence diagrams already use straight lines and need nothing else.

## Conventions
- First line: the straight-line directive. Second line: `%% rules: R-..., R-...`.
- In state diagrams, label each transition with its rule: `Lead --> Won : R-DEALS-04`.
- Names in the system's domain language; clarifications in notes, in the configured `language`.
- Nothing without backing in a verified rule or in `map.json`.

## Where they are shown
The `.mmd` files are the source. For people, `OUT/index.html` embeds them with `<pre class="mermaid">`.

## Validation
The `validate-outputs` hook rejects the file if the straight-line directive is missing (or uses a
curve), if the rules line is missing or if the diagram type is not valid.
