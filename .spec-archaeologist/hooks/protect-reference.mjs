// PreToolUse: the reference code ("reference" folders in .spec-archaeologist.json) is read-only.
// It is the version that defines the correct behavior; changing it would invalidate the migration.
import { readInput, projectRoot, loadConfig, relativePath, isInside, filePathOf, isWriteTool, isShellTool, block } from "./lib.mjs";

const input = readInput();
const root = projectRoot(input);
const { reference } = loadConfig(root);
const event = input.event || "PreToolUse";
const { tool, params } = input;

const protectedFolder = (rel) => reference.find((r) => isInside(rel, r));

if (isWriteTool(tool)) {
  const rel = relativePath(root, filePathOf(params));
  const folder = rel && protectedFolder(rel);
  if (folder) {
    block(`"${rel}" is inside "${folder}", the reference code, which is read-only. Write to the output folder or the migration target instead.`, event);
  }
}

if (isShellTool(tool)) {
  // Heredoc bodies are data, not commands: `cat > out.html <<'EOF'` followed by HTML that mentions
  // src/... must not count as writing to src/. Only the command lines are analyzed.
  const cmd = stripHeredocBodies(String(params.command || params.cmd || params.script || ""));
  const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  for (const folder of reference) {
    const f = escape(folder);
    const touchesReference = new RegExp(`(^|[\\s"'=/])${f}(/|\\s|$)`).test(cmd);
    if (!touchesReference) continue;
    // Reads and commands that start the system are allowed (npm, make, npx supabase, git log/diff/show).
    const writes =
      /(^|[;&|]\s*)(rm|mv|cp|tee|truncate)\s/.test(cmd) ||
      /\bsed\s+(-[a-zA-Z]*i|--in-place)/.test(cmd) ||
      new RegExp(`[^0-9&]>{1,2}\\s*["']?[^\\s&|]*${f}(/|\\s|$)`).test(cmd) ||
      /\bgit\s+(-C\s+\S+\s+)?(commit|checkout|reset|clean|restore|stash|apply|am|rebase|merge|push)\b/.test(cmd);
    if (writes) block(`The command would modify "${folder}", the reference code, which is read-only.`, event);
  }
}

process.exit(0);

function stripHeredocBodies(command) {
  const lines = command.split("\n");
  const kept = [];
  let terminator = null;
  for (const line of lines) {
    if (terminator) {
      if (line.trim() === terminator) terminator = null;
      continue;
    }
    kept.push(line);
    const m = line.match(/<<-?\s*(['"]?)([A-Za-z_][A-Za-z0-9_]*)\1/);
    if (m) terminator = m[2];
  }
  return kept.join("\n");
}
