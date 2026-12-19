#!/usr/bin/env node
import { parseArgs } from "node:util";
import { spawn, spawnSync } from "node:child_process";
import { cpSync, mkdirSync, symlinkSync, existsSync, readFileSync, unlinkSync, lstatSync, readlinkSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { homedir } from "node:os";
import { runStdio, VERSION } from "../src/rpc.js";
import { createHttpServer, validToken } from "../src/http.js";
import { findOrca, runOrca, nodeMajor, which } from "../src/orca.js";
import { readToken, ensureTokenFile, tokenPath, installDir } from "../src/config.js";
import { register, CLIENTS } from "../src/register.js";

const HELP = `orca-connect ${VERSION} (unofficial community project, not made by the Orca team)

Usage: orca-connect <command> [options]

  selftest [--read-only]          Start the connector like a client would and call orca_status and orca_bot_list
  doctor [--json]                 Check Node, the Orca CLI, the Orca app and your bots
  install                         Copy this package to ~/.orca-connect and add an \`orca-connect\` shortcut
  register <client> [--read-only] [--print]
                                  Add the connector to a client: ${CLIENTS.join(" | ")}
  mcp [--read-only]               Run as a local MCP server over stdio (what clients launch)
  token [--show] [--new]          Create/show the access token for remote mode (file is chmod 600)
  http [--port 4399] [--host 127.0.0.1] [--read-only] [--token-file P] [--allow-origin ORIGIN]
                                  Run the remote (HTTP) server. Refuses to start without a token.
  tunnel <cloudflare|tailscale> [--port 4399]
                                  Open a public HTTPS tunnel to the remote server and print the connector URL
  url <https://tunnel-host>       Print the full connector URL (with the token) for a tunnel host

Read-only mode turns off orca_bot_ask and orca_automations_run. Set ORCA_CONNECT_READ_ONLY=1 to force it.`;

const opts = {
  "read-only": { type: "boolean" }, print: { type: "boolean" }, json: { type: "boolean" }, show: { type: "boolean" }, new: { type: "boolean" },
  port: { type: "string" }, host: { type: "string" }, "token-file": { type: "string" }, "allow-origin": { type: "string", multiple: true }, help: { type: "boolean", short: "h" },
};
let parsed;
try { parsed = parseArgs({ allowPositionals: true, options: opts }); }
catch (e) { console.error(e.message + "\n\n" + HELP); process.exit(2); }
const { values: v, positionals: [cmd, arg] } = parsed;
const readOnly = Boolean(v["read-only"]) || process.env.ORCA_CONNECT_READ_ONLY === "1";
const out = (s) => process.stdout.write(s + "\n");

async function doctor() {
  const checks = [];
  const add = (name, ok, detail, fix) => checks.push({ name, ok, detail, ...(ok ? {} : { fix }) });
  add("Node.js 18 or newer", nodeMajor() >= 18, process.versions.node, "Install Node.js 18+ from https://nodejs.org");
  const bin = findOrca();
  add("Orca CLI found", Boolean(bin), bin || "not found", "Install the Orca desktop app (https://github.com/stablyai/orca) and open it once; then make sure `orca` is on PATH, or set ORCA_BIN to its full path.");
  let running = false;
  if (bin) {
    const [ok, text] = await runOrca(["status", "--json"], { bin });
    let state = ""; try { const r = JSON.parse(text).result; running = Boolean(ok && r?.runtime?.reachable); state = r?.runtime?.state || ""; } catch { /* keep going */ }
    add("Orca app running and reachable", running, running ? `runtime ${state}` : (text || "").slice(0, 200), "Open the Orca desktop app and wait for it to finish loading, then run doctor again.");
    if (running) {
      const [ok2, t2] = await runOrca(["bot", "list", "--json"], { bin });
      let n = 0; try { n = JSON.parse(t2).result.bots.length; } catch { /* ignore */ }
      add("Bots visible", ok2 && n > 0, ok2 ? `${n} bot${n === 1 ? "" : "s"}` : t2.slice(0, 200), "Create at least one bot in Orca (Bots tab), then run doctor again.");
    }
  }
  const allOk = checks.every((c) => c.ok);
  if (v.json) out(JSON.stringify({ ok: allOk, checks }, null, 2));
  else {
    for (const c of checks) out(`${c.ok ? "PASS" : "FAIL"}  ${c.name}: ${c.detail}${c.ok ? "" : `\n      fix: ${c.fix}`}`);
    out(allOk ? "\nAll good." : "\nSome checks failed. See the fix lines above.");
  }
  process.exitCode = allOk ? 0 : 1;
}

async function selftest() {
  const msgs = [
    { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "selftest", version: "1" } } },
    { jsonrpc: "2.0", method: "notifications/initialized" },
    { jsonrpc: "2.0", id: 2, method: "tools/list" },
    { jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "orca_status", arguments: {} } },
    { jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "orca_bot_list", arguments: {} } },
  ];
  const r = spawnSync(process.execPath, [fileURLToPath(import.meta.url), "mcp", ...(readOnly ? ["--read-only"] : [])], { input: msgs.map((m) => JSON.stringify(m)).join("\n") + "\n", encoding: "utf8", timeout: 60000 });
  const by = {};
  for (const l of (r.stdout || "").split("\n").filter(Boolean)) { try { const j = JSON.parse(l); by[j.id] = j.result; } catch { /* ignore */ } }
  const parse = (res) => { try { return res && !res.isError ? JSON.parse(res.content[0].text).result : null; } catch { return null; } };
  const status = parse(by[3]);
  const bots = parse(by[4])?.bots;
  const tools = by[2]?.tools?.map((t) => t.name) || [];
  const rows = [
    [Boolean(tools.length), `tools/list: ${tools.length} tools${readOnly ? " (read-only)" : ""}`],
    [Boolean(status?.runtime?.reachable), `orca_status: ${status ? `runtime ${status.runtime?.state}` : (by[3]?.content?.[0]?.text || "no answer").slice(0, 160)}`],
    [Array.isArray(bots) && bots.length > 0, `orca_bot_list: ${Array.isArray(bots) ? `${bots.length} bot(s): ${bots.map((b) => b.name).join(", ")}` : (by[4]?.content?.[0]?.text || "no answer").slice(0, 160)}`],
  ];
  for (const [ok, text] of rows) out(`${ok ? "PASS" : "FAIL"}  ${text}`);
  const ok = rows.every((x) => x[0]);
  out(ok ? "\nWorking." : "\nNot working yet. Run `doctor` for the reason.");
  process.exitCode = ok ? 0 : 1;
}

function install() {
  const src = dirname(dirname(fileURLToPath(import.meta.url)));
  const dest = join(installDir(), "app");
  if (src !== dest) {
    mkdirSync(dest, { recursive: true });
    for (const f of ["bin", "src", "package.json", "SECURITY.md", "LICENSE", "README.md", "AGENT_SETUP.md", "llms.txt"]) if (existsSync(join(src, f))) cpSync(join(src, f), join(dest, f), { recursive: true });
  }
  const bindir = join(process.env.HOME || homedir(), ".local/bin");
  mkdirSync(bindir, { recursive: true });
  const link = join(bindir, "orca-connect");
  const target = join(dest, "bin/orca-connect.js");
  try { if (lstatSync(link, { throwIfNoEntry: false }) && readlinkSync(link) !== target) unlinkSync(link); } catch { /* not a symlink: leave it */ }
  if (!existsSync(link)) symlinkSync(target, link);
  out(`Installed to ${dest}`);
  out(`Shortcut: ${link} (add ${bindir} to PATH if it is not there)`);
  out(`Next: node ${target} doctor`);
}

async function http() {
  const token = readToken(v["token-file"]);
  if (!validToken(token)) { console.error("No access token found. Run `orca-connect token` first (remote mode never runs without one)."); process.exit(1); }
  const port = Number(v.port || 4399);
  const host = v.host || "127.0.0.1";
  const server = createHttpServer({ token, readOnly, allowOrigins: v["allow-origin"] || [] });
  server.listen(port, host, () => process.stderr.write(`orca-connect remote server on http://${host}:${port}/mcp (token required, ${readOnly ? "READ-ONLY" : "can message your bots"})\n`));
}

async function tunnel() {
  const port = String(v.port || 4399);
  if (arg === "cloudflare") {
    if (!which("cloudflared")) { console.error("cloudflared is not installed. Install it (macOS: brew install cloudflared), then run this again."); process.exit(1); }
    const p = spawn("cloudflared", ["tunnel", "--no-autoupdate", "--url", `http://127.0.0.1:${port}`], { stdio: ["ignore", "ignore", "pipe"] });
    let buf = "";
    p.stderr.on("data", (d) => {
      buf += d;
      const m = /https:\/\/[a-z0-9-]+\.trycloudflare\.com/.exec(buf);
      if (m && !tunnel.shown) { tunnel.shown = true; out(`Tunnel is up: ${m[0]}\nNow run: orca-connect url ${m[0]}\nLeave this window open; closing it closes the tunnel.`); }
    });
    process.on("SIGINT", () => { p.kill(); process.exit(0); });
    p.on("exit", (c) => process.exit(c ?? 0));
  } else if (arg === "tailscale") {
    if (!which("tailscale")) { console.error("tailscale is not installed or not on PATH."); process.exit(1); }
    const r = spawnSync("tailscale", ["funnel", "--bg", port], { encoding: "utf8" });
    out((r.stdout || "") + (r.stderr || ""));
    out("Find your https://<machine>.<tailnet>.ts.net address above (or run `tailscale funnel status`), then run: orca-connect url <that address>");
    process.exitCode = r.status ?? 1;
  } else { console.error("Usage: orca-connect tunnel <cloudflare|tailscale>"); process.exit(2); }
}

function url() {
  const token = readToken(v["token-file"]);
  if (!validToken(token)) { console.error("No access token yet. Run `orca-connect token` first."); process.exit(1); }
  if (!/^https:\/\/[^/\s]+$/.test(arg || "")) { console.error("Give the https tunnel address, e.g. orca-connect url https://example.trycloudflare.com"); process.exit(2); }
  out(`${arg}/s/${token}/mcp`);
}

if (v.help || !cmd || cmd === "help") { out(HELP); }
else if (cmd === "doctor") await doctor();
else if (cmd === "selftest") await selftest();
else if (cmd === "install") install();
else if (cmd === "mcp") await runStdio({ readOnly });
else if (cmd === "http") await http();
else if (cmd === "tunnel") await tunnel();
else if (cmd === "url") url();
else if (cmd === "token") {
  if (v.new) { try { unlinkSync(tokenPath()); } catch { /* none yet */ } }
  const p = ensureTokenFile();
  out(v.show ? readFileSync(p, "utf8").trim() : `Token saved at ${p} (only you can read it). Use --show to print it.`);
}
else if (cmd === "register") {
  // Running from the temporary npx cache? Install first so the client config points at a stable path.
  if (/[\\/]_npx[\\/]/.test(fileURLToPath(import.meta.url))) {
    install();
    const stable = join(installDir(), "app/bin/orca-connect.js");
    const r2 = spawnSync(process.execPath, [stable, ...process.argv.slice(2)], { stdio: "inherit" });
    process.exit(r2.status ?? 1);
  }
  const r = register(arg, { readOnly, print: v.print });
  out(r.message);
  if (r.needsPerson) out(`NEEDS THE PERSON: ${r.needsPerson}`);
  process.exitCode = r.ok ? 0 : 1;
}
else { console.error(`Unknown command ${cmd}\n\n${HELP}`); process.exit(2); }
