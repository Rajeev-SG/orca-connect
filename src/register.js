// Register this connector with an MCP client. `print` mode only shows what would be done.
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync, existsSync, mkdirSync, copyFileSync } from "node:fs";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { findOrca, which } from "./orca.js";
import { claudeDesktopConfigPath } from "./config.js";

export const CLIENTS = ["claude-code", "claude-desktop", "codex"];
export const SERVER_NAME = "orca-connect";
export const cliPath = () => fileURLToPath(new URL("../bin/orca-connect.js", import.meta.url));

/** The command an MCP client should launch. Absolute paths, because GUI apps do not inherit your shell PATH. */
/** A Homebrew Cellar path breaks on `brew upgrade`; prefer the stable symlink next to it. */
export function stableNode(p = process.execPath) {
  const m = /^(.*)\/Cellar\/node[^/]*\/[^/]+\/bin\/node$/.exec(p);
  const alt = m && `${m[1]}/bin/node`;
  return alt && existsSync(alt) ? alt : p;
}

export function serverCommand({ readOnly = false, env = process.env } = {}) {
  const orca = findOrca(env);
  return {
    command: stableNode(),
    args: [cliPath(), "mcp", ...(readOnly ? ["--read-only"] : [])],
    env: orca ? { ORCA_BIN: orca } : {},
  };
}

export function register(client, { readOnly = false, print = false, env = process.env } = {}) {
  if (!CLIENTS.includes(client)) return { ok: false, message: `Unknown client ${client}. Use one of: ${CLIENTS.join(", ")}.` };
  const spec = serverCommand({ readOnly, env });
  const envFlags = Object.entries(spec.env);

  if (client === "claude-desktop") {
    const file = claudeDesktopConfigPath(env);
    const entry = { command: spec.command, args: spec.args, ...(envFlags.length ? { env: spec.env } : {}) };
    if (print) return { ok: true, message: `Add this under "mcpServers" in ${file}:\n${JSON.stringify({ [SERVER_NAME]: entry }, null, 2)}` };
    let cfg = {};
    if (existsSync(file)) {
      const raw = readFileSync(file, "utf8");
      try { cfg = raw.trim() ? JSON.parse(raw) : {}; } catch { return { ok: false, message: `${file} is not valid JSON; fix or remove it, then run this again. Nothing was changed.` }; }
      copyFileSync(file, `${file}.orca-connect.bak`);
    } else mkdirSync(dirname(file), { recursive: true });
    cfg.mcpServers = { ...(cfg.mcpServers || {}), [SERVER_NAME]: entry };
    writeFileSync(file, JSON.stringify(cfg, null, 2) + "\n");
    return { ok: true, message: `Added "${SERVER_NAME}" to ${file}. Quit and reopen Claude Desktop to load it.`, needsPerson: "Quit and reopen Claude Desktop (Cmd+Q, then open it again)." };
  }

  const bin = client === "claude-code" ? "claude" : "codex";
  const args = client === "claude-code"
    ? ["mcp", "add", "--scope", "user", SERVER_NAME, ...envFlags.flatMap(([k, v]) => ["-e", `${k}=${v}`]), "--", spec.command, ...spec.args]
    : ["mcp", "add", SERVER_NAME, ...envFlags.flatMap(([k, v]) => ["--env", `${k}=${v}`]), "--", spec.command, ...spec.args];
  const shown = [bin, ...args].map((a) => (/[^\w@%+=:,./-]/.test(a) ? JSON.stringify(a) : a)).join(" ");
  if (print) return { ok: true, message: shown };
  if (!which(bin, env)) return { ok: false, message: `The \`${bin}\` command was not found. Run this yourself where ${bin} is installed:\n${shown}` };
  const r = spawnSync(bin, args, { encoding: "utf8", env });
  if (r.status !== 0) return { ok: false, message: `\`${bin} mcp add\` failed: ${(r.stderr || r.stdout || "").trim()}\nCommand was: ${shown}` };
  return { ok: true, message: `Registered with ${client}. ${(r.stdout || "").trim()}`.trim(), needsPerson: `Start a new ${client === "codex" ? "Codex" : "Claude Code"} session so it loads the connector.` };
}
