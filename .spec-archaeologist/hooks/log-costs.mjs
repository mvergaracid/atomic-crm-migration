// SubagentStop and Stop: sums the transcript's tokens per model and appends them to <metrics>/costs.jsonl.
// It logs tokens, not USD: prices change and are applied later (`npx spec-archaeologist costs`).
// Copilot does not provide a transcript with tokens: there the cost comes from its premium requests.
import { readFileSync, appendFileSync, mkdirSync, existsSync } from "node:fs";
import path from "node:path";
import { readInput, projectRoot, loadConfig } from "./lib.mjs";

const input = readInput();
const root = projectRoot(input);
const { metrics } = loadConfig(root);
const transcript = input.transcript;
if (!transcript || !existsSync(transcript)) process.exit(0);

const byModel = {};
const seen = new Set();
for (const line of readFileSync(transcript, "utf8").split("\n")) {
  if (!line.trim()) continue;
  let ev;
  try {
    ev = JSON.parse(line);
  } catch {
    continue;
  }
  const msg = ev.message;
  if (!msg || !msg.usage) continue;
  // The same message can span several lines (content blocks): count it once.
  const key = msg.id || ev.uuid;
  if (key && seen.has(key)) continue;
  if (key) seen.add(key);
  const m = (byModel[msg.model || "unknown"] ??= { input: 0, output: 0, cache_write: 0, cache_read: 0, messages: 0 });
  m.input += msg.usage.input_tokens || 0;
  m.output += msg.usage.output_tokens || 0;
  m.cache_write += msg.usage.cache_creation_input_tokens || 0;
  m.cache_read += msg.usage.cache_read_input_tokens || 0;
  m.messages += 1;
}

if (Object.keys(byModel).length === 0) process.exit(0);

const event = input.event;
const entry = {
  date: new Date().toISOString(),
  event,
  session: input.session,
  agent: input.agent || (/^(agent)?stop$/i.test(event) ? "main" : "subagent"),
  // "development" (testing and fixing the plugin) or "measurement" (the run that gets published).
  label: process.env.SA_LABEL || "unlabeled",
  transcript: path.basename(transcript),
  by_model: byModel,
};

mkdirSync(path.join(root, metrics), { recursive: true });
appendFileSync(path.join(root, metrics, "costs.jsonl"), JSON.stringify(entry) + "\n");
process.exit(0);
