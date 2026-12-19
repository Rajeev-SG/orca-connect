# Security

orca-connect is an unofficial community project. It is a thin bridge: every tool runs one `orca` command on your own computer and returns the result. It has no accounts, no analytics and makes no network calls of its own.

## What each mode exposes

| Mode | Who can reach it | What they can do |
|---|---|---|
| **Local** (`orca-connect mcp`) | Only the AI app you registered it with, on your computer, over stdio | Everything the tools allow, subject to that app's own permission prompts |
| **Local, read-only** (`--read-only`) | Same | List bots, read chats, list automations. Cannot message bots or run automations |
| **Remote** (`orca-connect http`) | Anyone who has **both** your tunnel address **and** your access token | Same as above. **Anyone with the address and token can read your bots' chats and, unless read-only, message your bots as you** |

Treat the token like a password. The connector address printed by `orca-connect url` contains the token (claude.ai custom connectors have no field for a header), so do not paste it into chats, issues, screenshots or repos.

## Built-in protections

- Remote mode **will not start without a token** of at least 24 characters, and a request with a missing, empty, wrong or differently-formatted token gets `401` before anything is read or run. Tokens are compared in constant time.
- **CORS is off.** No `Access-Control-Allow-Origin` header is sent unless you list an exact origin with `--allow-origin`; a wildcard is rejected at startup.
- Read-only mode removes `orca_bot_ask` and `orca_automations_run` from the tool list **and** refuses them if called by name.
- The server binds to `127.0.0.1` by default. The tunnel is what makes it reachable from outside, and closing the tunnel switches remote access off.
- Tool arguments are passed to the `orca` CLI as separate arguments, never through a shell.
- The token file is created with mode 600 in `~/.config/orca-connect/`. Rotate it with `orca-connect token --new`.

## Limits you should know about

- A tunnel provider (Cloudflare, Tailscale) can see traffic metadata. Cloudflare quick tunnels (`trycloudflare.com`) are unauthenticated public URLs whose only protection is the token.
- The token travels in the URL path for claude.ai. Tunnel and proxy logs may record URL paths. Rotate the token if you think it leaked.
- Chats you read go to whichever AI service you connect. Don't connect bots whose chats you would not show that service.

## Reporting a problem

Open a GitHub issue for anything that is not sensitive. For a vulnerability, use GitHub's private "Report a vulnerability" button on the repository's Security tab.
