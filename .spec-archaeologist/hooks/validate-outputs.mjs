// PostToolUse: validates rules.json and Mermaid diagrams as soon as they are written to the output folder.
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { readInput, projectRoot, loadConfig, relativePath, isInside, filePathOf, block } from "./lib.mjs";

const input = readInput();
const root = projectRoot(input);
const { output } = loadConfig(root);
const event = input.event || "PostToolUse";
const rel = relativePath(root, filePathOf(input.params));
if (!rel || !isInside(rel, output)) process.exit(0);
const abs = path.join(root, rel);
if (!existsSync(abs)) process.exit(0);

const errors = [];

if (path.basename(rel) === "rules.json") {
  let doc;
  try {
    doc = JSON.parse(readFileSync(abs, "utf8"));
  } catch (e) {
    block(`${rel} is not valid JSON: ${e.message}`, event);
  }
  const rules = Array.isArray(doc.rules) ? doc.rules : [];
  if (!doc.system || !doc.commit) errors.push("missing 'system' and/or 'commit'");
  const ids = new Set();
  for (const r of rules) {
    const id = r.id || "(no id)";
    if (!/^R-[A-Z0-9]+-\d{2,}$/.test(r.id || "")) errors.push(`${id}: invalid id format (R-MODULE-nn)`);
    if (ids.has(r.id)) errors.push(`${id}: duplicate id`);
    ids.add(r.id);
    for (const field of ["module", "statement", "kind", "source"]) if (!r[field]) errors.push(`${id}: missing '${field}'`);
    if (!["explicit", "implicit"].includes(r.kind)) errors.push(`${id}: 'kind' must be explicit or implicit`);
    if (typeof r.confidence !== "number" || r.confidence < 0 || r.confidence > 1) errors.push(`${id}: 'confidence' must be between 0 and 1`);
    if (!Array.isArray(r.evidence) || r.evidence.length === 0) errors.push(`${id}: no evidence`);
    else for (const ev of r.evidence) if (!/^[^:]+:\d+(-\d+)?$/.test(ev)) errors.push(`${id}: evidence '${ev}' is not in file:line format`);
    if (r.verification === "discarded" && !r.reason) errors.push(`${id}: discarded rule without 'reason'`);
  }
}

// Known rule IDs, to check that the migration files only reference rules of the catalog.
function catalogIds() {
  const file = path.join(root, output, "rules.json");
  if (!existsSync(file)) return null;
  try {
    return new Set((JSON.parse(readFileSync(file, "utf8")).rules || []).map((r) => r.id));
  } catch {
    return null;
  }
}

function parseJson() {
  try {
    return JSON.parse(readFileSync(abs, "utf8"));
  } catch (e) {
    block(`${rel} is not valid JSON: ${e.message}`, event);
  }
}

if (path.basename(rel) === "traceability.json") {
  const doc = parseJson();
  const known = catalogIds();
  if (!Array.isArray(doc.rules)) errors.push("missing 'rules' array");
  for (const t of doc.rules || []) {
    const id = t.id || "(no id)";
    if (known && !known.has(t.id)) errors.push(`${id}: not in rules.json`);
    if (!t.module) errors.push(`${id}: missing 'module'`);
    if (!["preserved", "broken", "untested", "out_of_scope"].includes(t.status)) {
      errors.push(`${id}: 'status' must be preserved, broken, untested or out_of_scope`);
    }
    // Only the user can take a rule out of the migration; an agent cannot use it to dodge a hard rule.
    if (t.status === "out_of_scope" && (!t.decision || t.decision.by !== "user" || !t.decision.date)) {
      errors.push(`${id}: 'out_of_scope' needs a user decision: "decision": { "by": "user", "date": "YYYY-MM-DD" }`);
    }
    // The core guarantee of the migration: a rule is preserved only if a test proves it.
    if (t.status === "preserved" && !t.test) errors.push(`${id}: 'preserved' without a test; use 'untested'`);
    if (t.status === "preserved" && (!Array.isArray(t.migrated) || t.migrated.length === 0) && !t.reason) {
      errors.push(`${id}: 'preserved' without a migrated location; give one or a 'reason'`);
    }
    if (t.status !== "preserved" && !t.reason) errors.push(`${id}: '${t.status}' without a 'reason'`);
  }
}

if (path.basename(rel) === "plan.json") {
  const doc = parseJson();
  const known = catalogIds();
  if (!doc.module) errors.push("missing 'module'");
  if (!Array.isArray(doc.steps) || doc.steps.length === 0) errors.push("missing 'steps'");
  for (const s of doc.steps || []) {
    const id = `step ${s.id ?? "(no id)"}`;
    for (const field of ["title", "instructions"]) if (!s[field]) errors.push(`${id}: missing '${field}'`);
    if (!Array.isArray(s.rules)) errors.push(`${id}: 'rules' must be a list (can be empty for skeleton steps)`);
    else if (known) for (const r of s.rules) if (!known.has(r)) errors.push(`${id}: rule ${r} is not in rules.json`);
    if (!["pending", "done", "blocked"].includes(s.status)) errors.push(`${id}: 'status' must be pending, done or blocked`);
    if (s.status === "blocked" && !s.reason) errors.push(`${id}: blocked without a 'reason'`);
  }
}

if (rel.endsWith(".mmd")) {
  const lines = readFileSync(abs, "utf8").split("\n").map((l) => l.trim()).filter(Boolean);
  const header = [];
  for (const l of lines) {
    if (!l.startsWith("%%")) break;
    header.push(l);
  }
  // Straight lines: the directive must set flowchart.curve to linear or step (never splines).
  const directive = header.find((l) => l.startsWith("%%{"));
  const curve = directive && (directive.match(/"curve"\s*:\s*"([^"]+)"/) || [])[1];
  if (!curve) errors.push(`missing straight-line directive: %%{init: {"flowchart": {"curve": "linear"}}}%%`);
  else if (!["linear", "step"].includes(curve)) errors.push(`curve "${curve}" draws curves; use "linear" or "step"`);
  if (!header.some((l) => /^%% rules:/.test(l))) errors.push("missing '%% rules: R-..., ...' line");
  const type = lines.find((l) => !l.startsWith("%%")) || "";
  if (!/^(classDiagram|stateDiagram-v2|stateDiagram|sequenceDiagram|flowchart|erDiagram)\b/.test(type)) {
    errors.push(`unknown diagram type: '${type}'`);
  }
}

if (errors.length) block(`${rel} has problems:\n- ${errors.slice(0, 20).join("\n- ")}`, event);
process.exit(0);
