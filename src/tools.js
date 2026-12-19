// MCP tool definitions and handlers. Every tool is a thin wrapper over one `orca` CLI command.
import { runOrca as realRunOrca } from "./orca.js";

const RO = { readOnlyHint: true, destructiveHint: false, openWorldHint: false };
const WRITE = { readOnlyHint: false, destructiveHint: false, openWorldHint: false };

export const TOOLS = [
  {
    name: "orca_status",
    annotations: RO,
    description: "Check that the Orca desktop app and its runtime are running and ready, and list any paired remote Orca servers.",
    inputSchema: { type: "object", properties: { environment: { type: "string", description: "Optional paired environment name/id or 'local'." } } },
  },
  {
    name: "orca_bot_list",
    annotations: RO,
    description: "List the owner's Orca bots, what each is for, and how many chats each has. Use the names exactly as shown in the other tools.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "orca_bot_chats",
    annotations: RO,
    description: "List one bot's chats: ids, titles and when each was last active.",
    inputSchema: {
      type: "object",
      properties: {
        bot: { type: "string", description: "Bot name exactly as orca_bot_list shows it." },
        all: { type: "boolean", description: "Include closed, earlier chats." },
      },
      required: ["bot"],
    },
  },
  {
    name: "orca_chat_read",
    annotations: RO,
    description:
      "Read the text of one bot chat (default: the bot's Home Chat): its newest `limit` messages (max 100), oldest first, plus the latest turn's state ('working' means the reply is not in yet). Orca only returns the newest 100 entries of a chat, so older history cannot be paged to; has_more says whether anything older exists in what Orca returned. Tool calls are left out unless include_tool_calls is true. Read-only.",
    inputSchema: {
      type: "object",
      properties: {
        bot: { type: "string", description: "Bot name exactly as orca_bot_list shows it." },
        chat: { type: "string", description: "Optional chat id from orca_bot_chats; default is the bot's Home Chat." },
        limit: { type: "integer", description: "Newest messages to return, 1-100 (default 50)." },
        include_tool_calls: { type: "boolean", description: "Also return tool calls (name, state, short input/result). Default false." },
      },
      required: ["bot"],
    },
  },
  {
    name: "orca_bot_ask",
    annotations: WRITE,
    description:
      "Send a message to one of the owner's Orca bots. It lands in the bot's Home Chat (or the chat id given) as if the owner typed it, and the bot then works on it. Only use when the owner asked you to message a bot. Disabled in read-only mode.",
    inputSchema: {
      type: "object",
      properties: {
        bot: { type: "string", description: "Bot name exactly as orca_bot_list shows it." },
        message: { type: "string", description: "The question, task or handoff text to deliver." },
        subject: { type: "string", description: "Optional short subject line, put above the message." },
        chat: { type: "string", description: "Optional chat id from orca_bot_chats; default is the bot's Home Chat." },
      },
      required: ["bot", "message"],
    },
  },
  {
    name: "orca_automations_list",
    annotations: RO,
    description: "List the owner's scheduled Orca automations with their schedules, agents and next run times.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "orca_automations_run",
    annotations: WRITE,
    description: "Run a scheduled Orca automation right now, by its id. Only use when the owner asked for it. Disabled in read-only mode.",
    inputSchema: { type: "object", properties: { id: { type: "string", description: "Automation id from orca_automations_list." } }, required: ["id"] },
  },
];

/** Tools that change something. Read-only mode removes and refuses these. */
export const WRITE_TOOLS = new Set(TOOLS.filter((t) => !t.annotations.readOnlyHint).map((t) => t.name));

export function visibleTools(readOnly) {
  return readOnly ? TOOLS.filter((t) => !WRITE_TOOLS.has(t.name)) : TOOLS;
}

export const CHAT_READ_WINDOW = 100;
const TOOL_SNIPPET = 200;

const short = (v) => {
  const t = typeof v === "string" ? v : JSON.stringify(v);
  return t.length <= TOOL_SNIPPET ? t : t.slice(0, TOOL_SNIPPET) + "...";
};

const text = (ok, out) => ({ isError: !ok, content: [{ type: "text", text: out }] });

const homeOrWanted = (chats, want, requireOpen) =>
  chats.find((c) => (want ? c.id === want : c.home && (!requireOpen || !c.closed)));

export async function readChat(args, run) {
  const bot = String(args.bot ?? "").trim();
  if (!bot) return [false, "bot is required."];
  let limit = 50;
  if (args.limit !== undefined && args.limit !== null) {
    limit = Number(args.limit);
    if (!Number.isInteger(limit)) return [false, "limit must be an integer."];
  }
  limit = Math.max(1, Math.min(limit, CHAT_READ_WINDOW));
  const withTools = args.include_tool_calls === true;

  let [ok, out] = await run(["bot", "chats", "--bot", bot, "--all", "--json"]);
  if (!ok) return [false, out];
  let chats;
  try { chats = JSON.parse(out).result.chats; if (!Array.isArray(chats)) throw new Error("no chats list"); }
  catch (e) { return [false, `Could not read chats for bot ${JSON.stringify(bot)}: ${e.message}`]; }
  const want = String(args.chat ?? "").trim().replace(/^orca_session_id:/, "");
  const chat = homeOrWanted(chats, want, true);
  if (!chat) return [false, `No ${want ? "chat " + want : "Home Chat"} found for bot ${JSON.stringify(bot)}.`];

  [ok, out] = await run(["agent", "read", `orca_session_id:${chat.id}`, "--limit", String(CHAT_READ_WINDOW), "--json"], 45000);
  if (!ok) return [false, out];
  let result, entries;
  try { result = JSON.parse(out).result; entries = result.entries; if (!Array.isArray(entries)) throw new Error("no entries"); }
  catch (e) { return [false, `Could not read chat ${chat.id}: ${e.message}`]; }

  let picked = [];
  for (const e of entries) {
    if (e.kind === "message") picked.push({ role: e.role, text: e.text ?? "" });
    else if (withTools && e.kind === "tool") {
      const item = { role: "tool", name: e.name, state: e.state };
      for (const k of ["input", "result"]) if (e[k] !== undefined && e[k] !== null) item[k] = short(e[k]);
      picked.push(item);
    }
  }
  const older = picked.length > limit;
  picked = picked.slice(-limit);
  return [true, JSON.stringify({
    bot, chat: chat.id, title: chat.title ?? null, state: result.state ?? null,
    last_activity_at: chat.lastActivityAt ?? null, messages: picked,
    has_more: older || Boolean(result.limited),
  })];
}

async function botAsk(args, run) {
  const bot = String(args.bot ?? "").trim();
  let msg = String(args.message ?? "");
  if (!bot || !msg.trim()) return [false, "bot and message are required."];
  if (args.subject) msg = `${args.subject}\n\n${msg}`;
  let [ok, out] = await run(["bot", "chats", "--bot", bot, "--json"]);
  if (!ok) return [false, out];
  let chats;
  try { chats = JSON.parse(out).result.chats; if (!Array.isArray(chats)) throw new Error("no chats list"); }
  catch (e) { return [false, `Could not read chats for bot ${JSON.stringify(bot)}: ${e.message}`]; }
  const want = String(args.chat ?? "").trim().replace(/^orca_session_id:/, "");
  const chat = homeOrWanted(chats, want, false);
  if (!chat) return [false, `No ${want ? "chat " + want : "Home Chat"} found for bot ${JSON.stringify(bot)}.`];
  return run(["agent", "send", `orca_session_id:${chat.id}`, msg, "--json"], 45000);
}

/**
 * Run one tool. `opts.readOnly` is enforced here as well as in tools/list, so a client that
 * ignores the list and calls a write tool by name is still refused.
 */
export async function callTool(name, args = {}, opts = {}) {
  const readOnly = Boolean(opts.readOnly);
  const orca = opts.run ?? realRunOrca;
  const run = (a, timeout = 30000) => orca(a, { timeout });
  if (!TOOLS.some((t) => t.name === name)) return text(false, `Unknown tool: ${name}`);
  if (readOnly && WRITE_TOOLS.has(name))
    return text(false, `${name} is disabled because this connector is in read-only mode. Ask the owner to restart it without --read-only if they want this.`);
  args = args && typeof args === "object" ? args : {};
  let r;
  switch (name) {
    case "orca_status": {
      const a = ["status", "--json"];
      if (args.environment) a.push("--environment", String(args.environment));
      r = await run(a); break;
    }
    case "orca_bot_list": r = await run(["bot", "list", "--json"]); break;
    case "orca_bot_chats": {
      const a = ["bot", "chats", "--bot", String(args.bot ?? ""), "--json"];
      if (args.all) a.push("--all");
      r = await run(a); break;
    }
    case "orca_chat_read": r = await readChat(args, run); break;
    case "orca_bot_ask": r = await botAsk(args, run); break;
    case "orca_automations_list": r = await run(["automations", "list", "--json"]); break;
    case "orca_automations_run": {
      const id = String(args.id ?? "").trim();
      r = id ? await run(["automations", "run", id, "--json"], 45000) : [false, "id is required."]; break;
    }
  }
  return text(r[0], r[1]);
}
