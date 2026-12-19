# Set up orca-connect (instructions for an AI agent)

You are an AI agent (Claude Code, Claude Desktop, Codex, or similar). Someone pasted you this page and asked you to "set this up for me". They are probably not technical. Do everything you can yourself, and walk them through only the steps marked **PERSON**, using the exact words given.

**What this is.** `orca-connect` is an unofficial, community-made connector. It lets an AI agent talk to the person's own bots in [Orca](https://github.com/stablyai/orca) (an app for running coding agents) through the `orca` command-line tool on their computer. It is not made or endorsed by the Orca team. It has no accounts and no tracking.

**Rules for you**
- Default to **read-only mode** (`--read-only`). It lets you see bots, read chats and list automations, but not message bots or run automations. Only turn it off if the person says they want that.
- Never print, log, commit or paste the access token anywhere except where a step below says to give it to the person.
- Never make anything public, and do not post or message anyone. Nothing here needs it.
- Run each command yourself. Do not ask the person to type commands unless you cannot run them.
- If a step fails, find the row in [If something goes wrong](#if-something-goes-wrong) before you ask the person anything.
- Keep what you say to the person short and plain. No jargon.

## Step 0. Choose the path

- **Local (default, no tunnel).** The AI runs on the same computer as Orca: Claude Code, Claude Desktop, Codex. Do Steps 1 to 5.
- **Remote.** The person wants claude.ai in a browser, or Claude on a phone, to reach their bots. Do Steps 1 to 3, then jump to [Remote](#remote-claudeai-on-the-web-or-phone). Remote is riskier, so only do it if they ask for it.

If you cannot tell, use Local.

## Step 1. Check prerequisites

Run:

```sh
node -v
```

- Prints `v18` or higher: good.
- Command not found or older than 18: **PERSON** — say: *"I need a free tool called Node.js first. Please open https://nodejs.org, download the LTS version, install it like any app, then tell me when it's done."* (macOS with Homebrew: you can run `brew install node` yourself.) Then run `node -v` again.

Orca itself:

```sh
orca status --json
```

(If `orca` is not found, also try `/Applications/Orca.app/Contents/Resources/bin/orca status --json`.)

- Shows `"reachable": true`: good.
- Command not found: Orca is not installed. **PERSON** — say: *"This needs the Orca app, which I can't install for you. Please get it from https://github.com/stablyai/orca, open it once, and tell me when you can see its window."*
- Found but not reachable: **PERSON** — say: *"Please open the Orca app and wait until it has finished loading. Tell me when it's open."*

## Step 2. Install

```sh
curl -fsSL https://raw.githubusercontent.com/Rajeev-SG/orca-connect/main/install.sh | sh
```

This puts the connector in `~/.orca-connect`. It needs no admin rights and changes nothing else. If `curl | sh` is blocked in your environment, use `npx -y orca-connect install` (same result), or clone the repo and run `ORCA_CONNECT_SRC=<the clone> sh install.sh`.

Below, `$OC` stands for `node $HOME/.orca-connect/app/bin/orca-connect.js`. Shell variables often do not survive between your commands, so write the full command out each time if yours do not. (`install` also adds a shortcut `~/.local/bin/orca-connect`, but it is not on PATH by default, so use the full command.)

## Step 3. Check it can see Orca

```sh
$OC doctor
```

All lines should say `PASS`. If a line says `FAIL`, it prints a `fix:` line. Do what it says (that may be a **PERSON** step from Step 1), then run `doctor` again.

Then prove the connector works end to end. This starts it the way an AI app would and calls two tools:

```sh
$OC selftest --read-only
```

You want three `PASS` lines, including `orca_status: runtime ready` and `orca_bot_list: N bot(s)`. Tell the person how many bots you found and their names.

If it says 0 bots: **PERSON** — say: *"I can reach Orca but it has no bots yet. Please create one in the Orca app (the Bots section), then tell me."*

## Step 4. Register with the AI app (Local path)

Ask the person this one question, in these words, once (if they do not answer or have already said, use look-only): *"Should your AI only be able to look at your bots and read their chats (safe, recommended), or also send messages to them? I'll pick look-only unless you tell me otherwise."*

Use `--read-only` unless they asked for more. Replace `<client>` with the one you are running in (or the one they use):

```sh
$OC register claude-code --read-only      # Claude Code
$OC register claude-desktop --read-only   # Claude Desktop app
$OC register codex --read-only            # Codex CLI
```

If you are not sure which apps they have, register the one you are running in. (If Claude Desktop is not installed yet, `register claude-desktop` still writes its settings file, but tell the person it only takes effect once they install and open Claude Desktop.) If the `claude` or `codex` command is not installed, or you cannot run shell commands, use `--print` to get the exact text to add, and tell the person where to put it.

Confirm it took: `claude mcp list` or `codex mcp list` should show `orca-connect`. The command prints `NEEDS THE PERSON` when the app must restart.

## Step 5. Make the person's AI app pick it up

The new connector shows up only after the app restarts.

- **Claude Code:** **PERSON** — say: *"Setup is done. Please close this chat and start a new one (type `/exit` or open a new terminal tab and run `claude`). Then ask: 'list my Orca bots'."*
- **Claude Desktop:** **PERSON** — say: *"Almost done. Please quit Claude completely (Cmd+Q on Mac, not just close the window), open it again, and ask: 'list my Orca bots'. If it asks permission to use Orca Connect, choose Allow."*
- **Codex:** **PERSON** — say: *"Please start a new Codex session and ask: 'list my Orca bots'. If it asks permission, choose Allow."*

Permission prompts are normal and are the person's choice. Do not try to bypass them.

If you are still running in a session that already loaded the connector (you can see `orca_status` as a tool), call `orca_status` and then `orca_bot_list` now and report the result. Otherwise your `selftest` in Step 3 is the proof; say so honestly.

**Done (Local).** Tell the person, in one or two sentences: it works, you can only look (or can also message, if they chose that), and that nothing leaves their computer.

## Remote (claude.ai on the web or phone)

**Say this to the person first, in these words:** *"This opens a private web address that lets Claude on the internet reach your Orca bots. Anyone who gets both the address and the secret key could read your bots' chats, and could message your bots as you if we turn that on. I'll keep it look-only, I won't show the key anywhere except to you, and you can switch it off any time by closing the tunnel window. Do you want to go ahead?"* Continue only if they say yes.

1. Make a secret key (stored in a file only the person can read):
   ```sh
   $OC token
   ```
2. Start the remote server in the background (e.g. `nohup $OC http --read-only --port 4399 > /tmp/orca-connect.log 2>&1 &`, or in its own terminal tab), **read-only** unless they asked otherwise:
   ```sh
   $OC http --read-only --port 4399
   ```
   It refuses to start without a key, and it rejects any request that lacks the key.
3. Open a tunnel the same way, in the background or a second tab, and read its address from the output (a public https address that points at the server). Pick the first that works:
   - **Cloudflare quick tunnel (no sign-in):** `$OC tunnel cloudflare` (needs `cloudflared`; on macOS `brew install cloudflared`). It prints `https://<random>.trycloudflare.com`. Keep it running. The address changes each time you restart it.
   - **Tailscale Funnel:** `$OC tunnel tailscale`. **PERSON** — if Tailscale asks to sign in or enable Funnel, say: *"A Tailscale page needs you to sign in and switch on 'Funnel'. I'll open it. Please click through, then tell me when you're done."*
4. Get the connector address (this prints the key inside the address, so show it only to the person, never in a repo or log):
   ```sh
   $OC url https://<the-tunnel-address>
   ```
5. Prove the key is enforced, and that it works:
   ```sh
   curl -s -o /dev/null -w "%{http_code}\n" -X POST https://<tunnel>/mcp -d '{}'          # must print 401
   curl -s -X POST "<the connector address from step 4>" -H 'content-type: application/json' -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'   # must list tools
   ```
6. **PERSON** — say, with the address ready to copy: *"Last step is yours, because it's in your Claude account. In your browser go to claude.ai, open Settings, then Connectors, then 'Add custom connector'. Name it 'Orca'. Paste this address into the URL box and press Add. Then start a new chat, click the tools icon, make sure Orca is on, and ask 'list my Orca bots'. Tell me what you see."* (Menu names can differ slightly by plan; Team and Enterprise workspaces may need an admin to allow custom connectors.)

Remote only works while the computer is awake with Orca open and the server and tunnel running. Tell the person that.

## If something goes wrong

| What you see | Likely cause | What to do |
|---|---|---|
| `node: command not found` or Node older than 18 | Node.js missing | **PERSON** installs Node from nodejs.org (Step 1), then retry |
| `The orca command-line tool was not found` | Orca not installed, or `orca` not on PATH | If Orca is installed, set `ORCA_BIN` to its full path (Mac: `/Applications/Orca.app/Contents/Resources/bin/orca`) and rerun `register`; else **PERSON** installs Orca |
| `orca status` fails or `reachable: false` | Orca app is closed or still loading | **PERSON** opens Orca and waits for it to load |
| `doctor`: `Bots visible` FAIL | No bots yet | **PERSON** creates a bot in Orca |
| `No bot named X` | Name typed differently | Call `orca_bot_list` and use the name exactly as shown |
| `read-only mode` message when sending | You registered with `--read-only` | Expected. Only if the person wants sending: rerun `register` without `--read-only`, restart the app |
| Connector not visible after registering | App not restarted | **PERSON** fully quits and reopens the app (Step 5) |
| Claude Desktop shows a red error for the connector | Wrong path or Node moved | Rerun `$OC register claude-desktop`, restart the app; check `~/Library/Logs/Claude/` |
| `claude` / `codex` command not found when registering | That app's CLI is not installed | Use `--print` and add the entry by hand, or register the app you do have |
| `claude_desktop_config.json is not valid JSON` | The person's config file is broken | Nothing was changed. Show them the file path; fix or remove the bad part, then retry |
| `An access token ... is required` | Remote mode started without a key | Run `$OC token`, then start `http` again |
| Remote call returns `401` | Missing or wrong key (this is the protection working) | Use the address from `$OC url`; if the key was reset, rebuild the address |
| `cloudflared is not installed` | Tunnel tool missing | `brew install cloudflared`, or use Tailscale |
| Tunnel address stopped working | Quick tunnels change when restarted | Run `$OC url` with the new address and update the connector in claude.ai |
| claude.ai says it cannot connect | Server or tunnel not running, computer asleep | Check `curl https://<tunnel>/health` returns `ok`, then restart the server and tunnel |
| `Address already in use` | Port 4399 is taken | Use `--port 4400` on both `http` and `tunnel` |

If none of these match, run `$OC doctor --json` and read the output before telling the person anything.
