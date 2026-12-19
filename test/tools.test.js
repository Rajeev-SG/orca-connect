import { test } from "node:test";
import assert from "node:assert/strict";
import { callTool, readChat, TOOLS, WRITE_TOOLS, visibleTools } from "../src/tools.js";
import { handleRpc } from "../src/rpc.js";
import { fileURLToPath } from "node:url";
import { runOrca } from "../src/orca.js";

const FAKE = fileURLToPath(new URL("./fixtures/fake-orca.mjs", import.meta.url));
const run = (args, { timeout } = {}) => runOrca(args, { bin: FAKE, timeout });
const call = (name, args, opts = {}) => callTool(name, args, { run, ...opts });
const json = (r) => JSON.parse(r.content[0].text);

const HOME = { id: "home-1", title: "Home", home: true, closed: false, lastActivityAt: 5 };
const OTHER = { id: "chat-2", title: "Other", home: false, closed: false, lastActivityAt: 9 };
const OLDHOME = { id: "old-home", title: "Home", home: true, closed: true };
const msgs = (n, tools = false) => {
  const o = [];
  for (let i = 0; i < n; i++) {
    o.push({ kind: "message", role: i % 2 ? "assistant" : "user", text: `msg ${i}` });
    if (tools && i % 2) o.push({ kind: "tool", name: "Bash", state: "completed", input: "x".repeat(300), result: "ok" });
  }
  return o;
};
const stub = (chats, by, { limited = false, state = "done", calls } = {}) => async (args) => {
  calls?.push(args);
  if (args[0] === "bot") return args[args.indexOf("--bot") + 1] === "Nobody" ? [false, "No bot named Nobody"] : [true, JSON.stringify({ result: { chats } })];
  if (args[0] === "agent" && args[1] === "read") return [true, JSON.stringify({ result: { entries: by[args[2].replace("orca_session_id:", "")], limited, state } })];
  throw new Error("unexpected " + args);
};
const read = async (args, chats = [HOME, OTHER, OLDHOME], by = { "home-1": msgs(5), "chat-2": msgs(3) }, o = {}) => {
  const [ok, out] = await readChat(args, stub(chats, by, o));
  return [ok, ok ? JSON.parse(out) : out];
};

test("seven tools, writes are exactly bot_ask and automations_run", () => {
  assert.equal(TOOLS.length, 7);
  assert.deepEqual([...WRITE_TOOLS].sort(), ["orca_automations_run", "orca_bot_ask"]);
});

test("tool text never names a person", () => {
  assert.doesNotMatch(JSON.stringify(TOOLS), new RegExp(["ra" + "jeev", "singu" + "lyr", "trade" + "hero"].join("|"), "i"));
  assert.match(JSON.stringify(TOOLS), /the owner/);
});

test("orca_status and orca_bot_list work against the CLI", async () => {
  assert.equal(json(await call("orca_status", {})).result.runtime.reachable, true);
  const bots = json(await call("orca_bot_list", {})).result.bots;
  assert.deepEqual(bots.map((b) => b.name), ["Research Bot", "Ops Bot", "Writer Bot"]);
});

test("bot_chats and automations_list", async () => {
  assert.equal(json(await call("orca_bot_chats", { bot: "Research Bot" })).result.chats.length, 2);
  assert.equal(json(await call("orca_automations_list", {})).result.automations[0].id, "auto-1");
});

test("unknown tool and unknown bot are errors", async () => {
  assert.equal((await call("nope", {})).isError, true);
  assert.equal((await call("orca_bot_chats", { bot: "Nobody" })).isError, true);
});

test("missing orca CLI gives a plain-words error, not a crash", async () => {
  const r = await callTool("orca_status", {}, { run: (a, o) => runOrca(a, { ...o, bin: null }) });
  assert.equal(r.isError, true);
  assert.match(r.content[0].text, /not found/);
});

test("bot_ask lands in the Home Chat, with subject", async () => {
  const calls = [];
  const r = await callTool("orca_bot_ask", { bot: "B", message: "hi", subject: "S" }, { run: async (a) => { calls.push(a); return stub([HOME, OTHER], {})(a).catch(() => [true, "{}"]); } });
  assert.equal(r.isError, false);
  const send = calls.find((c) => c[1] === "send");
  assert.deepEqual(send.slice(0, 3), ["agent", "send", "orca_session_id:home-1"]);
  assert.equal(send[3], "S\n\nhi");
});

test("bot_ask refuses empty message and unknown chat", async () => {
  assert.equal((await call("orca_bot_ask", { bot: "Research Bot", message: "  " })).isError, true);
  const r = await call("orca_bot_ask", { bot: "Research Bot", message: "x", chat: "nope" });
  assert.equal(r.isError, true);
});

// ---- read-only mode ----
test("read-only hides write tools from tools/list", async () => {
  const resp = await handleRpc({ jsonrpc: "2.0", id: 1, method: "tools/list" }, { readOnly: true });
  const names = resp.result.tools.map((t) => t.name);
  assert.equal(names.length, 5);
  assert.ok(!names.includes("orca_bot_ask") && !names.includes("orca_automations_run"));
  assert.equal(visibleTools(false).length, 7);
});

test("read-only refuses bot_ask and automations_run by name and never calls orca", async () => {
  const calls = [];
  const spy = async (a) => { calls.push(a); return [true, "{}"]; };
  for (const [name, args] of [["orca_bot_ask", { bot: "B", message: "hi" }], ["orca_automations_run", { id: "auto-1" }]]) {
    const r = await callTool(name, args, { readOnly: true, run: spy });
    assert.equal(r.isError, true);
    assert.match(r.content[0].text, /read-only/);
  }
  assert.equal(calls.length, 0);
});

test("read-only still allows reads", async () => {
  const r = await call("orca_bot_list", {}, { readOnly: true });
  assert.equal(r.isError, false);
});

test("not read-only: automations_run works", async () => {
  assert.equal((await call("orca_automations_run", { id: "auto-1" })).isError, false);
});

// ---- chat read ----
test("home chat default, full text, oldest first", async () => {
  const [ok, page] = await read({ bot: "B" });
  assert.ok(ok);
  assert.equal(page.chat, "home-1");
  assert.deepEqual(page.messages.map((m) => m.text), [0, 1, 2, 3, 4].map((i) => `msg ${i}`));
  assert.equal(page.state, "done");
  assert.equal(page.has_more, false);
});
test("explicit chat with session prefix", async () => {
  const [, page] = await read({ bot: "B", chat: "orca_session_id:chat-2" });
  assert.equal(page.messages.length, 3);
});
test("long message is not cut", async () => {
  const long = "y".repeat(5000);
  const [, page] = await read({ bot: "B" }, [HOME], { "home-1": [{ kind: "message", role: "user", text: long }] });
  assert.equal(page.messages[0].text, long);
});
test("limit returns newest in order and flags has_more", async () => {
  const [, page] = await read({ bot: "B", limit: 2 });
  assert.deepEqual(page.messages.map((m) => m.text), ["msg 3", "msg 4"]);
  assert.equal(page.has_more, true);
});
test("limit capped at 100, CLI asked for 100", async () => {
  const calls = [];
  const [, page] = await read({ bot: "B", limit: 500 }, [HOME], { "home-1": msgs(150) }, { calls });
  assert.equal(page.messages.length, 100);
  assert.equal(page.messages.at(-1).text, "msg 149");
  const rc = calls.find((c) => c[1] === "read");
  assert.equal(rc[rc.indexOf("--limit") + 1], "100");
});
test("default limit 50, limit 0 becomes 1", async () => {
  assert.equal((await read({ bot: "B" }, [HOME], { "home-1": msgs(80) }))[1].messages.length, 50);
  assert.equal((await read({ bot: "B", limit: 0 }))[1].messages.length, 1);
});
test("state passthrough and CLI limited flag", async () => {
  assert.equal((await read({ bot: "B" }, undefined, undefined, { state: "working" }))[1].state, "working");
  assert.equal((await read({ bot: "B" }, undefined, undefined, { limited: true }))[1].has_more, true);
});
test("tool calls off by default, on with short input", async () => {
  const by = { "home-1": msgs(4, true) };
  assert.equal((await read({ bot: "B" }, [HOME], by))[1].messages.length, 4);
  const [, page] = await read({ bot: "B", include_tool_calls: true }, [HOME], by);
  const tools = page.messages.filter((m) => m.role === "tool");
  assert.equal(tools.length, 2);
  assert.ok(tools[0].input.length <= 203);
});
test("unknown chat is refused without reading; closed home is not default", async () => {
  const calls = [];
  const [ok, out] = await read({ bot: "B", chat: "someone-elses" }, undefined, undefined, { calls });
  assert.equal(ok, false);
  assert.ok(!calls.some((c) => c[1] === "read"));
  assert.match(out, /someone-elses/);
  assert.equal((await read({ bot: "B" }, [OLDHOME, HOME]))[1].chat, "home-1");
});
test("bad arguments and empty chat", async () => {
  assert.equal((await read({}))[0], false);
  assert.equal((await read({ bot: "B", limit: "x" }))[0], false);
  assert.deepEqual((await read({ bot: "B" }, [HOME], { "home-1": [] }))[1].messages, []);
});
test("chat_read only uses read commands", async () => {
  const calls = [];
  await read({ bot: "B" }, undefined, undefined, { calls });
  assert.deepEqual(new Set(calls.map((c) => c.slice(0, 2).join(" "))), new Set(["bot chats", "agent read"]));
});
test("end to end chat_read against the fake CLI", async () => {
  const page = json(await call("orca_chat_read", { bot: "Research Bot" }));
  assert.equal(page.messages.length, 3);
  assert.match(page.messages[0].text, /solar cell/);
});
