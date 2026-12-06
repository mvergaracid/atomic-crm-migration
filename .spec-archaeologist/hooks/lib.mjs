// Shared helpers for the spec-archaeologist hooks.
// The same scripts run in Claude Code and GitHub Copilot: this module normalizes the input,
// reads the project configuration and blocks using the mechanism each tool understands.
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";

export const CONFIG_FILE = ".spec-archaeologist.json";

export const DEFAULT_CONFIG = {
  reference: [], // code that defines the correct behavior: read-only (set by init or onboarding)
  output: "archaeology", // map, rules, UML and onboarding documents
  target: null, // migrated code (for example, the Angular app)
  metrics: "metrics", // token log
  language: "en", // language of the documents written for people
};

// Copilot hooks are tagged with SA_RUNTIME=copilot (written by the installer).
export const RUNTIME = process.env.SA_RUNTIME === "copilot" ? "copilot" : "claude";

function parseIfString(value) {
  if (typeof value !== "string") return value || {};
  try {
    return JSON.parse(value);
  } catch {
    return { command: value };
  }
}

// Always returns the same shape, whether it comes from Claude Code (snake_case) or Copilot (camelCase).
export function readInput() {
  let raw = {};
  try {
    raw = JSON.parse(readFileSync(0, "utf8") || "{}");
  } catch {
    raw = {};
  }
  return {
    raw,
    event: raw.hook_event_name || raw.hookEventName || process.env.SA_EVENT || "",
    tool: raw.tool_name || raw.toolName || "",
    params: parseIfString(raw.tool_input ?? raw.toolArgs),
    session: raw.session_id || raw.sessionId || "",
    cwd: raw.cwd || "",
    transcript: raw.agent_transcript_path || raw.transcript_path || raw.transcriptPath || "",
    agent: raw.agent_type || raw.agentType || raw.agent_id || raw.agentId || "",
    stopHookActive: Boolean(raw.stop_hook_active ?? raw.stopHookActive),
  };
}

export function projectRoot(input) {
  return process.env.CLAUDE_PROJECT_DIR || input.cwd || process.cwd();
}

export function loadConfig(root) {
  const file = path.join(root, CONFIG_FILE);
  let own = {};
  if (existsSync(file)) {
    try {
      own = JSON.parse(readFileSync(file, "utf8"));
    } catch {
      block(`${CONFIG_FILE} is not valid JSON.`);
    }
  }
  const config = { ...DEFAULT_CONFIG, ...own };
  config.reference = [].concat(config.reference || []).map((r) => r.replace(/\/+$/, ""));
  return config;
}

export function relativePath(root, file) {
  if (!file) return "";
  const abs = path.isAbsolute(file) ? file : path.join(root, file);
  return path.relative(root, path.resolve(abs));
}

export function isInside(rel, folder) {
  return rel === folder || rel.startsWith(folder + "/");
}

// File path of a tool call, using the parameter names of both tools.
export function filePathOf(params) {
  return params.file_path || params.notebook_path || params.path || params.filePath || params.file || "";
}

// Does the tool write files? Exact names for Claude Code; for Copilot, by pattern
// (its tool names are not confirmed in the documentation: see docs/03-plan.html).
export function isWriteTool(tool) {
  if (["Edit", "Write", "MultiEdit", "NotebookEdit"].includes(tool)) return true;
  return /edit|write|create|str_replace|insert|apply_patch|delete|remove|rename|move/i.test(tool);
}

export function isShellTool(tool) {
  return tool === "Bash" || /bash|shell|terminal|powershell|exec|run_in/i.test(tool);
}

// Blocks the action.
// Claude Code: exit code 2 with the reason on stderr, which is shown to the model.
// Copilot: on preToolUse, JSON with permissionDecision "deny" on stdout; on other events,
// a non-zero exit with the reason on stderr.
export function block(message, event = "") {
  const text = `[spec-archaeologist] ${message}`;
  if (RUNTIME === "copilot" && /^pre_?tool_?use$/i.test(event)) {
    process.stdout.write(JSON.stringify({ permissionDecision: "deny", permissionDecisionReason: text }) + "\n");
    process.exit(0);
  }
  process.stderr.write(text + "\n");
  process.exit(2);
}
