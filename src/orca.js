// Finds the Orca CLI at run time and runs it. Nothing here is specific to one person or machine.
import { spawn, spawnSync } from "node:child_process";
import { existsSync, accessSync, constants } from "node:fs";
import { join, delimiter } from "node:path";
import { homedir } from "node:os";

const isExec = (p) => {
  try { accessSync(p, constants.X_OK); return true; } catch { return false; }
};

/** Return the path of the `orca` CLI, or null. ORCA_BIN wins, then PATH, then well-known install spots. */
export function findOrca(env = process.env) {
  if (env.ORCA_BIN) return isExec(env.ORCA_BIN) ? env.ORCA_BIN : null;
  const home = env.HOME || homedir();
  const dirs = (env.PATH || "").split(delimiter).filter(Boolean);
  const names = process.platform === "win32" ? ["orca.cmd", "orca.exe", "orca"] : ["orca"];
  for (const d of dirs) for (const n of names) if (isExec(join(d, n))) return join(d, n);
  const known = [
    "/Applications/Orca.app/Contents/Resources/bin/orca",
    join(home, "Applications/Orca.app/Contents/Resources/bin/orca"),
    "/opt/homebrew/bin/orca",
    "/usr/local/bin/orca",
    join(home, ".local/bin/orca"),
  ];
  return known.find((p) => existsSync(p) && isExec(p)) || null;
}

export const NOT_FOUND =
  "The `orca` command-line tool was not found. Install and open the Orca desktop app, then make sure `orca` is on PATH (or set ORCA_BIN to its full path).";

/** Run the Orca CLI; resolves to [ok, text]. Never throws. */
export function runOrca(args, { timeout = 30000, bin = findOrca() } = {}) {
  return new Promise((resolve) => {
    if (!bin) return resolve([false, NOT_FOUND]);
    let out = "";
    let err = "";
    let done = false;
    const finish = (v) => { if (!done) { done = true; clearTimeout(timer); resolve(v); } };
    let child;
    try {
      child = spawn(bin, args, { stdio: ["ignore", "pipe", "pipe"] });
    } catch (e) {
      return resolve([false, String(e.message || e)]);
    }
    const timer = setTimeout(() => { child.kill("SIGKILL"); finish([false, `orca timed out after ${timeout / 1000}s`]); }, timeout);
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (err += d));
    child.on("error", (e) => finish([false, String(e.message || e)]));
    child.on("close", (code) => {
      out = out.trim(); err = err.trim();
      if (code !== 0) finish([false, err || out || `orca exited with code ${code}`]);
      else finish([true, out || err || "{}"]);
    });
  });
}

export function nodeMajor() {
  return Number(process.versions.node.split(".")[0]);
}

export function which(cmd, env = process.env) {
  const r = spawnSync(process.platform === "win32" ? "where" : "which", [cmd], { encoding: "utf8", env });
  return r.status === 0 ? r.stdout.split("\n")[0].trim() : null;
}
