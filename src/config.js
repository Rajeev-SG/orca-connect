import { homedir, platform } from "node:os";
import { join, dirname } from "node:path";
import { mkdirSync, readFileSync, writeFileSync, existsSync, chmodSync } from "node:fs";
import { newToken, validToken } from "./http.js";

export const configDir = (env = process.env) => join(env.XDG_CONFIG_HOME || join(env.HOME || homedir(), ".config"), "orca-connect");
export const tokenPath = (env = process.env) => join(configDir(env), "token");
export const installDir = (env = process.env) => join(env.ORCA_CONNECT_HOME || join(env.HOME || homedir(), ".orca-connect"));

export function readToken(file, env = process.env) {
  const fromEnv = (env.ORCA_CONNECT_TOKEN || "").trim();
  if (fromEnv) return fromEnv;
  const p = file || tokenPath(env);
  return existsSync(p) ? readFileSync(p, "utf8").trim() : "";
}

/** Create the token file (mode 600) if it is missing or unusable. Returns its path. */
export function ensureTokenFile(env = process.env) {
  const p = tokenPath(env);
  if (!validToken(existsSync(p) ? readFileSync(p, "utf8") : "")) {
    mkdirSync(dirname(p), { recursive: true, mode: 0o700 });
    writeFileSync(p, newToken() + "\n", { mode: 0o600 });
    chmodSync(p, 0o600);
  }
  return p;
}

export const claudeDesktopConfigPath = (env = process.env) => {
  const home = env.HOME || homedir();
  if (platform() === "darwin") return join(home, "Library/Application Support/Claude/claude_desktop_config.json");
  if (platform() === "win32") return join(env.APPDATA || join(home, "AppData/Roaming"), "Claude/claude_desktop_config.json");
  return join(env.XDG_CONFIG_HOME || join(home, ".config"), "Claude/claude_desktop_config.json");
};
