import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

// Connection settings shared by every rule test. They are read from the
// environment so the same suite can judge the original app and the migrated
// one. Defaults target the local Supabase started with `make start`; when
// SUPABASE_SERVICE_ROLE_KEY is not exported, it is read from `supabase status`.

const statusOutput = (): string => {
  // The CLI talks to docker and can be slow or fail once on a busy machine: retry.
  let lastError: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return execFileSync("npx", ["supabase", "status", "-o", "env"], {
        encoding: "utf8",
        stdio: ["ignore", "pipe", "ignore"],
        timeout: 60_000,
      });
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError;
};

const readServiceKeyFromCli = (): string => {
  const out = statusOutput();
  const match = out.match(/^SERVICE_ROLE_KEY="?([^"\n]+)"?$/m);
  if (!match) {
    throw new Error(
      "Set SUPABASE_SERVICE_ROLE_KEY (could not read it from `supabase status`)",
    );
  }
  return match[1];
};

// Playwright starts a fresh worker after every failed test, and the CLI can take
// minutes on a loaded machine, so the key is kept in a local file once read.
const keyFile = join(process.cwd(), "rule-tests", ".cache", "service-key");

const readCachedKey = (): string | undefined => {
  try {
    return readFileSync(keyFile, "utf8").trim() || undefined;
  } catch {
    return undefined;
  }
};

const resolveServiceKey = (): string => {
  const cached = readCachedKey();
  if (cached) return cached;
  const key = readServiceKeyFromCli();
  mkdirSync(dirname(keyFile), { recursive: true });
  writeFileSync(keyFile, key, { mode: 0o600 });
  return key;
};

let cachedServiceKey: string | undefined;

export const env = {
  supabaseUrl: process.env.SUPABASE_URL ?? "http://127.0.0.1:54321",
  anonKey:
    process.env.SUPABASE_ANON_KEY ??
    "sb_publishable_ACJWlzQHlZjBrEguHvfOxg_3BJgxAaH",
  get serviceKey(): string {
    cachedServiceKey ??=
      process.env.SUPABASE_SERVICE_ROLE_KEY ?? resolveServiceKey();
    return cachedServiceKey;
  },
  baseUrl: process.env.BASE_URL ?? "http://localhost:5173",
  adapter: process.env.APP_ADAPTER ?? "react",
};
