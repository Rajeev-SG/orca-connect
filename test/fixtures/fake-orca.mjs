#!/usr/bin/env node
// A pretend `orca` CLI with dummy bots and chats, for tests, demos and screenshots. No real data.
import { appendFileSync } from "node:fs";
const a = process.argv.slice(2);
if (process.env.FAKE_ORCA_LOG) appendFileSync(process.env.FAKE_ORCA_LOG, JSON.stringify(a) + "\n");
const ok = (result) => console.log(JSON.stringify({ id: "x", ok: true, result }));
const BOTS = [
  { id: "bot-research", name: "Research Bot", agent: "claude", paused: false, linked: [], specialty: "Reads papers and summarises them", chats: { count: 2, home: true } },
  { id: "bot-ops", name: "Ops Bot", agent: "codex", paused: false, linked: [], specialty: "Keeps the weekly report tidy", chats: { count: 1, home: true } },
  { id: "bot-writer", name: "Writer Bot", agent: "claude", paused: true, linked: [], specialty: "Drafts blog posts", chats: { count: 1, home: true } },
];
const CHATS = {
  "Research Bot": [
    { id: "chat-r-home", title: "Home", home: true, closed: false, lastActivityAt: 1760000000000 },
    { id: "chat-r-2", title: "Quantum paper digest", home: false, closed: false, lastActivityAt: 1760000900000 },
  ],
  "Ops Bot": [{ id: "chat-o-home", title: "Home", home: true, closed: false, lastActivityAt: 1760000500000 }],
  "Writer Bot": [{ id: "chat-w-home", title: "Home", home: true, closed: false, lastActivityAt: 1759990000000 }],
};
const ENTRIES = {
  "chat-r-home": [
    { kind: "message", role: "user", text: "Can you summarise the three newest papers on solar cell efficiency?" },
    { kind: "tool", name: "WebSearch", state: "completed", input: "solar cell efficiency 2026", result: "12 results" },
    { kind: "message", role: "assistant", text: "Done. Paper 1 reports 33.9% on a perovskite-silicon tandem cell. Paper 2 focuses on cheaper manufacturing. Paper 3 is a review. Want the full notes?" },
    { kind: "message", role: "user", text: "Yes, put the notes in a doc." },
  ],
  "chat-r-2": [{ kind: "message", role: "user", text: "Digest the quantum paper." }, { kind: "message", role: "assistant", text: "Here is the digest..." }],
  "chat-o-home": [{ kind: "message", role: "assistant", text: "Weekly report is ready." }],
  "chat-w-home": [],
};
const bot = a[a.indexOf("--bot") + 1];
if (a[0] === "status") ok({ target: { kind: "local" }, app: { running: true }, runtime: { state: "ready", reachable: true, appVersion: "0.0.0-fake" } });
else if (a[0] === "bot" && a[1] === "list") ok({ bots: BOTS });
else if (a[0] === "bot" && a[1] === "chats") {
  if (!CHATS[bot]) { console.error(`No bot named ${bot}`); process.exit(1); }
  ok({ chats: CHATS[bot] });
} else if (a[0] === "agent" && a[1] === "read") ok({ entries: ENTRIES[a[2].replace("orca_session_id:", "")] ?? [], limited: false, state: "done" });
else if (a[0] === "agent" && a[1] === "send") ok({ sent: true });
else if (a[0] === "automations" && a[1] === "list") ok({ automations: [{ id: "auto-1", name: "Weekly report", enabled: true, rrule: "FREQ=WEEKLY", nextRunAt: 1760100000000 }] });
else if (a[0] === "automations" && a[1] === "run") ok({ started: a[2] });
else { console.error("fake orca: unsupported " + a.join(" ")); process.exit(1); }
