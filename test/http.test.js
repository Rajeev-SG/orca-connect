import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createHttpServer, isAuthorized, validToken, newToken } from "../src/http.js";
import { runOrca } from "../src/orca.js";
import { fileURLToPath } from "node:url";

const FAKE = fileURLToPath(new URL("./fixtures/fake-orca.mjs", import.meta.url));
const run = (a, o) => runOrca(a, { ...o, bin: FAKE });
const TOKEN = newToken();
const LIST = { jsonrpc: "2.0", id: 1, method: "tools/list" };
const ASK = { jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "orca_bot_ask", arguments: { bot: "Research Bot", message: "hello" } } };
const READ = { jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "orca_bot_list", arguments: {} } };

const start = (o) => new Promise((res) => { const s = createHttpServer({ run, ...o }); s.listen(0, "127.0.0.1", () => res([s, `http://127.0.0.1:${s.address().port}`])); });
const post = (base, path, body, headers = {}) => fetch(base + path, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });

let open, ro, base, roBase;
before(async () => { [open, base] = await start({ token: TOKEN }); [ro, roBase] = await start({ token: TOKEN, readOnly: true }); });
after(() => { open.close(); ro.close(); });

test("server cannot be created without a real token", () => {
  for (const t of [undefined, null, "", "   ", "short", "has space in it 123456789012345"]) assert.throws(() => createHttpServer({ token: t }), /token/i, String(t));
});
test("isAuthorized never matches an empty or missing token", () => {
  for (const t of ["", undefined, null, "short"]) {
    assert.equal(isAuthorized(t, { authorization: "Bearer " }), false);
    assert.equal(isAuthorized(t, { authorization: `Bearer ${t}` }), false);
    assert.equal(isAuthorized(t, {}, ""), false);
    assert.equal(isAuthorized(t, {}, t), false);
  }
  assert.ok(validToken(TOKEN));
});

test("no token: refused", async () => {
  const r = await post(base, "/mcp", LIST);
  assert.equal(r.status, 401);
  assert.deepEqual(await r.json(), { error: "unauthorized" });
});
test("wrong token, wrong scheme, empty bearer: refused", async () => {
  for (const h of ["Bearer nope", "Bearer ", `Basic ${TOKEN}`, `bearer ${TOKEN}`, TOKEN, `Bearer ${TOKEN}x`])
    assert.equal((await post(base, "/mcp", LIST, { authorization: h })).status, 401, h);
});
test("wrong token in path: refused", async () => {
  assert.equal((await post(base, "/s/wrong-wrong-wrong-wrong-wrong/mcp", LIST)).status, 401);
  assert.equal((await post(base, "/s//mcp", LIST)).status, 404);
});
test("refused requests never reach Orca or leak data", async () => {
  const r = await post(base, "/mcp", READ);
  assert.equal(r.status, 401);
  assert.doesNotMatch(await r.text(), /Research Bot/);
});
test("GET and DELETE on /mcp also need the token", async () => {
  assert.equal((await fetch(base + "/mcp")).status, 401);
  assert.equal((await fetch(base + "/mcp", { method: "DELETE" })).status, 401);
});
test("right token (header and path) works", async () => {
  const a = await post(base, "/mcp", LIST, { authorization: `Bearer ${TOKEN}` });
  assert.equal(a.status, 200);
  assert.equal((await a.json()).result.tools.length, 7);
  const b = await post(base, `/s/${TOKEN}/mcp`, READ);
  assert.equal(b.status, 200);
  assert.match((await b.json()).result.content[0].text, /Research Bot/);
});
test("initialize hands out a session id; batch works", async () => {
  const h = { authorization: `Bearer ${TOKEN}` };
  const i = await post(base, "/mcp", { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-03-26" } }, h);
  assert.ok(i.headers.get("mcp-session-id"));
  const batch = await post(base, "/mcp", [LIST, READ], h);
  assert.equal((await batch.json()).length, 2);
});
test("bad JSON is a 400, not a crash", async () => {
  const r = await fetch(base + "/mcp", { method: "POST", headers: { authorization: `Bearer ${TOKEN}` }, body: "{nope" });
  assert.equal(r.status, 400);
});
test("health is open but tells nothing private", async () => {
  const j = await (await fetch(base + "/health")).json();
  assert.deepEqual(Object.keys(j).sort(), ["ok", "readOnly", "server", "version"]);
});

// ---- CORS ----
test("no CORS headers by default, never a wildcard", async () => {
  for (const path of ["/health", "/mcp"]) {
    const r = await fetch(base + path, { method: path === "/mcp" ? "POST" : "GET", headers: { origin: "https://evil.example", authorization: `Bearer ${TOKEN}` }, body: path === "/mcp" ? JSON.stringify(LIST) : undefined });
    assert.equal(r.headers.get("access-control-allow-origin"), null, path);
  }
  const pre = await fetch(base + "/mcp", { method: "OPTIONS", headers: { origin: "https://evil.example", "access-control-request-method": "POST" } });
  assert.equal(pre.status, 204);
  assert.equal(pre.headers.get("access-control-allow-origin"), null);
});
test("allow-origin echoes only the exact listed origin; wildcard rejected", async () => {
  assert.throws(() => createHttpServer({ token: TOKEN, allowOrigins: ["*"] }), /wildcard/);
  assert.throws(() => createHttpServer({ token: TOKEN, allowOrigins: ["https://*.example.com"] }), /wildcard|Bad/);
  const [s, b] = await start({ token: TOKEN, allowOrigins: ["https://good.example"] });
  try {
    const ok = await fetch(b + "/health", { headers: { origin: "https://good.example" } });
    assert.equal(ok.headers.get("access-control-allow-origin"), "https://good.example");
    const bad = await fetch(b + "/health", { headers: { origin: "https://evil.example" } });
    assert.equal(bad.headers.get("access-control-allow-origin"), null);
  } finally { s.close(); }
});

// ---- read-only over HTTP ----
test("read-only server hides and refuses bot_ask and automations_run", async () => {
  const h = { authorization: `Bearer ${TOKEN}` };
  const list = await (await post(roBase, "/mcp", LIST, h)).json();
  assert.equal(list.result.tools.length, 5);
  const ask = await (await post(roBase, "/mcp", ASK, h)).json();
  assert.equal(ask.result.isError, true);
  assert.match(ask.result.content[0].text, /read-only/);
  const runA = await (await post(roBase, "/mcp", { ...ASK, params: { name: "orca_automations_run", arguments: { id: "auto-1" } } }, h)).json();
  assert.equal(runA.result.isError, true);
});
test("normal server lets bot_ask through", async () => {
  const r = await (await post(base, "/mcp", ASK, { authorization: `Bearer ${TOKEN}` })).json();
  assert.equal(r.result.isError, false);
});
