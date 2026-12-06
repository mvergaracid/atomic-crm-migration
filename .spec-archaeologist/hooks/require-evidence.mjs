// Stop (Claude Code) / agentStop (Copilot): does not let the agent finish while the output folder
// has rules without evidence or discarded rules without a reason.
import { readFileSync, readdirSync, existsSync } from "node:fs";
import path from "node:path";
import { readInput, projectRoot, loadConfig, block } from "./lib.mjs";

const input = readInput();
// Avoid a loop: if the agent is already continuing because of this hook, do not block again.
if (input.stopHookActive) process.exit(0);

const root = projectRoot(input);
const { output } = loadConfig(root);
const base = path.join(root, output);
if (!existsSync(base)) process.exit(0);

// Look for rules.json in the output folder and its direct subfolders.
const files = [path.join(base, "rules.json")];
for (const d of readdirSync(base, { withFileTypes: true })) {
  if (d.isDirectory()) files.push(path.join(base, d.name, "rules.json"));
}

const problems = [];
for (const file of files.filter(existsSync)) {
  const rel = path.relative(root, file);
  let doc;
  try {
    doc = JSON.parse(readFileSync(file, "utf8"));
  } catch {
    problems.push(`${rel} is not valid JSON`);
    continue;
  }
  for (const r of doc.rules || []) {
    if (!Array.isArray(r.evidence) || r.evidence.length === 0) problems.push(`${r.id}: no evidence`);
    if (r.verification === "discarded" && !r.reason) problems.push(`${r.id}: discarded without a reason`);
  }
}

if (problems.length) {
  block(`Before finishing, fix the rule catalog:\n- ${problems.slice(0, 20).join("\n- ")}`, input.event || "Stop");
}
process.exit(0);
