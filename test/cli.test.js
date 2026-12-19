import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync, spawn } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync, mkdirSync, statSync, chmodSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const CLI = fileURLToPath(new URL("../bin/orca-connect.js", import.meta.url));
const FAKE = fileURLToPath(new URL("./fixtures/fake-orca.mjs", import.meta.url));
const mkenv = (extra = {}) => { const home = mkdtempSync(join(tmpdir(), "oc-home-")); return { env: { PATH: `${dirname(process.execPath)}:/usr/bin:/bin`, HOME: home, ORCA_BIN: FAKE, ...extra }, home }; };
const cli = (args, env, input) => spawnSync(process.execPath, [CLI, ...args], { env, encoding: "utf8", input });

test("stdio MCP: initialize, list, call", () => {
  const { env } = mkenv();
  const input = [
    { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-03-26" } },
    { jsonrpc: "2.0", method: "notifications/initialized" },
    { jsonrpc: "2.0", id: 2, method: "tools/list" },
    { jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "orca_bot_list", arguments: {} } },
  ].map((m) => JSON.stringify(m)).join("\n") + "\n";
  const r = cli(["mcp"], env, input);
  const lines = r.stdout.trim().split("\n").map((l) => JSON.parse(l));
  assert.equal(lines.length, 3);
  assert.equal(lines[1].result.tools.length, 7);
  assert.match(lines[2].result.content[0].text, /Research Bot/);
});

test("stdio --read-only and ORCA_CONNECT_READ_ONLY=1 both hide write tools", () => {
  for (const [args, extra] of [[["mcp", "--read-only"], {}], [["mcp"], { ORCA_CONNECT_READ_ONLY: "1" }]]) {
    const { env } = mkenv(extra);
    const r = cli(args, env, JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }) + "\n");
    assert.equal(JSON.parse(r.stdout).result.tools.length, 5);
  }
});

test("http refuses to start without a token", () => {
  const { env } = mkenv();
  const r = cli(["http", "--port", "0"], env);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /token/i);
});
test("http refuses to start with an empty token file", () => {
  const { env, home } = mkenv();
  const f = join(home, "empty"); writeFileSync(f, "\n");
  const r = cli(["http", "--port", "0", "--token-file", f], env);
  assert.equal(r.status, 1);
});
test("http refuses a wildcard origin", () => {
  const { env } = mkenv({ ORCA_CONNECT_TOKEN: "a".repeat(40) });
  const r = cli(["http", "--port", "0", "--allow-origin", "*"], env);
  assert.notEqual(r.status, 0);
});

test("token command makes a 600 file once and keeps it", () => {
  const { env, home } = mkenv();
  const a = cli(["token"], env);
  assert.equal(a.status, 0);
  assert.doesNotMatch(a.stdout, /[A-Za-z0-9_-]{40}/);
  const p = join(home, ".config/orca-connect/token");
  assert.equal(statSync(p).mode & 0o777, 0o600);
  const t1 = readFileSync(p, "utf8");
  cli(["token"], env);
  assert.equal(readFileSync(p, "utf8"), t1);
  assert.equal(cli(["token", "--show"], env).stdout.trim(), t1.trim());
  cli(["token", "--new"], env);
  assert.notEqual(readFileSync(p, "utf8"), t1);
});

test("url builds the connector link and rejects non-https", () => {
  const { env } = mkenv();
  cli(["token"], env);
  const tok = cli(["token", "--show"], env).stdout.trim();
  assert.equal(cli(["url", "https://x.example"], env).stdout.trim(), `https://x.example/s/${tok}/mcp`);
  assert.notEqual(cli(["url", "http://x.example"], env).status, 0);
});

test("doctor passes with the fake CLI and fails clearly without orca", () => {
  const { env } = mkenv();
  const ok = cli(["doctor", "--json"], env);
  assert.equal(JSON.parse(ok.stdout).ok, true);
  const bad = cli(["doctor", "--json"], { ...env, ORCA_BIN: "/nonexistent/orca" });
  const j = JSON.parse(bad.stdout);
  assert.equal(j.ok, false);
  assert.match(j.checks.find((c) => !c.ok).fix, /Orca desktop app/);
  assert.equal(bad.status, 1);
});

test("register claude-desktop writes valid JSON, keeps other servers, backs up", () => {
  const { env, home } = mkenv();
  const dir = process.platform === "darwin" ? join(home, "Library/Application Support/Claude") : join(home, ".config/Claude");
  mkdirSync(dir, { recursive: true });
  const f = join(dir, "claude_desktop_config.json");
  writeFileSync(f, JSON.stringify({ mcpServers: { other: { command: "x" } }, theme: "dark" }));
  const r = cli(["register", "claude-desktop", "--read-only"], env);
  assert.equal(r.status, 0);
  const cfg = JSON.parse(readFileSync(f, "utf8"));
  assert.equal(cfg.theme, "dark");
  assert.ok(cfg.mcpServers.other);
  assert.deepEqual(cfg.mcpServers["orca-connect"].args.slice(-2), ["mcp", "--read-only"]);
  assert.equal(cfg.mcpServers["orca-connect"].env.ORCA_BIN, FAKE);
  assert.ok(existsSync(f + ".orca-connect.bak"));
  assert.match(r.stdout, /NEEDS THE PERSON/);
});
test("register claude-desktop refuses to overwrite a broken config", () => {
  const { env, home } = mkenv();
  const dir = process.platform === "darwin" ? join(home, "Library/Application Support/Claude") : join(home, ".config/Claude");
  mkdirSync(dir, { recursive: true });
  const f = join(dir, "claude_desktop_config.json");
  writeFileSync(f, "{ broken");
  assert.equal(cli(["register", "claude-desktop"], env).status, 1);
  assert.equal(readFileSync(f, "utf8"), "{ broken");
});
test("register --print shows claude-code and codex commands without running anything", () => {
  const { env } = mkenv();
  assert.match(cli(["register", "claude-code", "--print"], env).stdout, /^claude mcp add --scope user orca-connect -e ORCA_BIN=.* -- .* mcp$/m);
  assert.match(cli(["register", "codex", "--print", "--read-only"], env).stdout, /^codex mcp add orca-connect --env ORCA_BIN=.* -- .* mcp --read-only$/m);
  assert.equal(cli(["register", "nonsense"], env).status, 1);
});
test("register claude-code runs the claude CLI it finds", () => {
  const { env, home } = mkenv();
  const bin = join(home, "bin"); mkdirSync(bin);
  const log = join(home, "claude.log");
  writeFileSync(join(bin, "claude"), `#!/bin/sh\necho "$@" > "${log}"\n`); chmodSync(join(bin, "claude"), 0o755);
  const r = cli(["register", "claude-code", "--read-only"], { ...env, PATH: `${bin}:${dirname(process.execPath)}:/usr/bin:/bin` });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(readFileSync(log, "utf8"), /^mcp add --scope user orca-connect -e ORCA_BIN=.* -- .* mcp --read-only/);
});

test("end-to-end remote: real process, token and read-only", async () => {
  const { env, home } = mkenv();
  cli(["token"], env);
  const tok = cli(["token", "--show"], env).stdout.trim();
  const port = 40000 + Math.floor(Math.random() * 2000);
  const p = spawn(process.execPath, [CLI, "http", "--port", String(port), "--read-only"], { env, stdio: ["ignore", "ignore", "pipe"] });
  try {
    await new Promise((res, rej) => { p.stderr.on("data", (d) => /READ-ONLY/.test(String(d)) && res()); p.on("exit", () => rej(new Error("server exited"))); });
    const b = `http://127.0.0.1:${port}`;
    const call = (path, h, name = "orca_bot_ask") => fetch(b + path, { method: "POST", headers: h, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: { bot: "Research Bot", message: "x" } } }) });
    assert.equal((await call("/mcp", {})).status, 401);
    assert.equal((await call("/mcp", { authorization: "Bearer wrong" })).status, 401);
    const good = await (await call("/mcp", { authorization: `Bearer ${tok}` })).json();
    assert.match(good.result.content[0].text, /read-only/);
    assert.equal((await call(`/s/${tok}/mcp`, {}, "orca_bot_list")).status, 200);
  } finally { p.kill(); }
});

test("selftest proves status and bot list, and fails without orca", () => {
  const { env } = mkenv();
  const ok = cli(["selftest", "--read-only"], env);
  assert.equal(ok.status, 0);
  assert.match(ok.stdout, /orca_bot_list: 3 bot\(s\)/);
  assert.match(ok.stdout, /5 tools \(read-only\)/);
  assert.equal(cli(["selftest"], { ...env, ORCA_BIN: "/nonexistent/orca" }).status, 1);
});

test("package.json, server.json and the server agree on name and version", async () => {
  const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
  const srv = JSON.parse(readFileSync(new URL("../server.json", import.meta.url), "utf8"));
  const { VERSION } = await import("../src/rpc.js");
  assert.equal(pkg.version, "0.1.0");
  assert.equal(VERSION, pkg.version);
  assert.equal(srv.version, pkg.version);
  assert.equal(srv.packages[0].version, pkg.version);
  assert.equal(srv.packages[0].identifier, pkg.name);
  assert.equal(srv.name, pkg.mcpName);
  for (const f of pkg.files) assert.ok(existsSync(new URL(`../${f}`, import.meta.url)), f);
  assert.ok(pkg.bin["orca-connect"]);
});
