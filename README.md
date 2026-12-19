<p align="center">
  <img src="docs/shots/hero.png" alt="orca-connect website hero: 'Let your AI agent talk to your Orca bots' with a copy-link box" width="100%">
</p>

<h1 align="center">orca-connect</h1>

<p align="center"><b>Paste one link into your AI agent, say "set this up for me", and it can read and message your <a href="https://github.com/stablyai/orca">Orca</a> bots.</b></p>

<p align="center">
  <img alt="Unofficial community project" src="https://img.shields.io/badge/Orca-unofficial%20community%20project-7aa2ff">
  <img alt="Node 18+" src="https://img.shields.io/badge/node-18%2B-339933?logo=nodedotjs&logoColor=white">
  <img alt="Zero dependencies" src="https://img.shields.io/badge/dependencies-zero-30a46c">
  <img alt="Read-only mode" src="https://img.shields.io/badge/mode-read--only%20available-ffb35c">
  <img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-7aa2ff">
</p>

<p align="center">
  <a href="https://rajeev-sg.github.io/orca-connect/"><b>Website</b></a> ·
  <a href="#quick-start">Quick start</a> ·
  <a href="#how-it-works">How it works</a> ·
  <a href="#tools">Tools</a> ·
  <a href="#security">Security</a> ·
  <a href="#troubleshooting">Troubleshooting</a>
</p>

> **Unofficial.** orca-connect is a community project. It is not made, endorsed or supported by the Orca team, and it uses no Orca branding.

orca-connect is a small [MCP](https://modelcontextprotocol.io) server. It lets Claude Code, Claude Desktop, Codex, claude.ai and any other MCP client use the `orca` command-line tool that ships with Orca, so an AI agent can see your bots, read their chats and (if you allow it) message them. It has zero dependencies, no accounts and no tracking.

## For a friend who is not technical

Send them <https://rajeev-sg.github.io/orca-connect/>. They paste it into their AI agent and say **"set this up for me"**. The agent follows [AGENT_SETUP.md](AGENT_SETUP.md): it runs everything it can and tells the person, in plain words, the few things only they can do (install Orca, restart an app, click Allow).

## Features

| | |
|---|---|
| **Read a bot's chat** | `orca_chat_read` returns the newest messages oldest-first and tells you if a reply is still being written |
| **See everything** | Bots, their chats, scheduled automations, Orca's readiness |
| **Message a bot** | `orca_bot_ask` drops a task into a bot's Home Chat (turn off with read-only mode) |
| **Read-only mode** | `--read-only` removes the two tools that change things, and refuses them if called anyway |
| **Local, no tunnel** | One install command, then register with Claude Code, Claude Desktop or Codex |
| **Remote for claude.ai** | Token-protected HTTPS server plus a one-command tunnel (Cloudflare or Tailscale) |
| **Agent-led setup** | `AGENT_SETUP.md` + `llms.txt`: an AI agent can do the whole install and diagnose failures |
| **Discovers everything** | Finds the `orca` CLI, bots and Home Chats at run time. Nothing is hard-coded |

<p align="center"><img src="docs/shots/demo.png" alt="Illustration: an AI agent lists bots, reads Research Bot's chat and summarises it; next to it, the selftest output. Dummy bots only." width="90%"></p>

## Quick start

You need [Orca](https://github.com/stablyai/orca) installed and open, and Node.js 18 or newer.

```sh
# 1. install (no admin rights; puts files in ~/.orca-connect)
curl -fsSL https://raw.githubusercontent.com/Rajeev-SG/orca-connect/main/install.sh | sh

# 2. check it can see Orca
node ~/.orca-connect/app/bin/orca-connect.js doctor

# 3. register with your AI app (read-only is a good first choice)
node ~/.orca-connect/app/bin/orca-connect.js register claude-code --read-only
#   or: claude-desktop | codex      (add --print to see what it would do)

# 4. prove it works
node ~/.orca-connect/app/bin/orca-connect.js selftest --read-only
```

Restart the AI app, then ask it: *"list my Orca bots"*.

### Remote (claude.ai on the web or phone)

```sh
orca-connect token                      # creates a secret token (file readable only by you)
orca-connect http --read-only           # remote server; refuses to start without the token
orca-connect tunnel cloudflare          # prints https://<random>.trycloudflare.com (no sign-in)
orca-connect url https://<that-address> # the connector address to paste into claude.ai
```

In claude.ai: **Settings → Connectors → Add custom connector**, paste the address. Remote needs your computer awake, Orca open, and the server and tunnel running. Read the [security section](#security) first.

## How it works

```
AI agent ──MCP──▶ orca-connect ──▶ `orca` CLI ──▶ your Orca bots and chats
(Claude, Codex)   (stdio or HTTPS)   (on your computer)
```

Each tool is one `orca` command. Local mode talks over stdio, launched by your AI app. Remote mode is the same server behind HTTPS, with a token check in front of every request. orca-connect finds the `orca` CLI from `ORCA_BIN`, then `PATH`, then the usual install spots.

## Tools

| Tool | Changes things? | What it does |
|---|---|---|
| `orca_status` | no | Orca app and runtime readiness |
| `orca_bot_list` | no | Your bots |
| `orca_bot_chats` | no | A bot's chats |
| `orca_chat_read` | no | Newest ≤100 messages of a chat (Home Chat by default) |
| `orca_automations_list` | no | Scheduled automations |
| `orca_bot_ask` | **yes** | Send a message to a bot. Off in read-only mode |
| `orca_automations_run` | **yes** | Run an automation now. Off in read-only mode |

## Security

**In plain words: anyone who has your tunnel address and your token can read your bots' chats, and can message your bots as you unless the server is read-only.** Treat the token like a password; use read-only until you trust the setup; close the tunnel when you are done.

- Remote mode will not start without a token (24+ characters). A missing, empty or wrong token gets `401` before anything runs.
- CORS is off by default and never a wildcard; `--allow-origin` accepts only exact origins.
- Read-only mode hides the write tools and also refuses them if called by name.
- Binds to `127.0.0.1`; the tunnel is the only way in. No telemetry, no network calls of its own.

More in [SECURITY.md](SECURITY.md).

## Troubleshooting

Run `orca-connect doctor`; every failing line prints its fix. The full table (what you see → cause → fix) is in [AGENT_SETUP.md](AGENT_SETUP.md#if-something-goes-wrong). Common ones:

| You see | Fix |
|---|---|
| `orca command-line tool was not found` | Install and open Orca, or set `ORCA_BIN` to the full path of `orca` |
| `reachable: false` | Open the Orca app and wait for it to load |
| Connector missing in the AI app | Fully quit and reopen the app |
| `disabled ... read-only mode` | Expected; re-register without `--read-only` to allow messaging |
| `401` on the remote address | Token missing or wrong; rebuild the address with `orca-connect url` |

## Development

```sh
npm run review      # lint (syntax, personal-data and secret scan) + tests
node scripts/site-check.mjs http://localhost:8765/ out   # Playwright site check (needs playwright installed globally)
```

Tests use a fake `orca` CLI with dummy bots (`test/fixtures/fake-orca.mjs`), so they never touch real data.

## Releasing

npm and MCP Registry publishing is prepared but not done; see [RELEASING.md](RELEASING.md). It is a standalone MCP server, not an Orca plugin.

## Licence

MIT. Not affiliated with the Orca team.
