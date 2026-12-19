# Releasing (publish checklist)

Nothing here has been run. Each step publishes something public and **needs the owner's explicit approval**.
Not an Orca plugin: Orca plugins cannot start processes or open ports, and a plugin's `mcpServers` gives MCP servers *to* agents Orca launches, the opposite of what this project does.

Names: npm package `orca-connect` (free when checked, 2026-12-19), registry name `io.github.Rajeev-SG/orca-connect` (must equal `mcpName` in `package.json`).

## 0. Before any publish

```sh
npm run review                         # lint + tests (checks package.json, server.json and code agree on version)
npm pack --dry-run                     # tarball contents: bin, src, docs for agents, licence only
npm publish --dry-run                  # must end with: + orca-connect@<version>
mcp-publisher validate server.json     # brew install mcp-publisher; must say "server.json is valid"
npm pack --pack-destination /tmp/oc && npx -y --package=/tmp/oc/orca-connect-<version>.tgz orca-connect selftest --read-only   # smoke test (needs Orca running)
```

To release a new version, change the version in `package.json`, `server.json` (twice: top level and `packages[0]`) and commit; the test fails if they differ.

## 1. Publish to npm (owner approves)

```sh
npm login                              # owner signs in (password / 2FA)
npm publish                            # public access is set in package.json
npx -y orca-connect --help             # check it installs from the registry
```

## 2. Publish to the MCP Registry (owner approves, after step 1)

The registry checks that the npm package carries the matching `mcpName`, so npm comes first.

```sh
mcp-publisher login github             # owner approves the GitHub device code
mcp-publisher publish                  # reads ./server.json
curl -s "https://registry.modelcontextprotocol.io/v0/servers?search=orca-connect"   # should list it
```

## 3. After publishing

- Add `npx -y orca-connect` as the install path in `AGENT_SETUP.md` (then `node scripts/sync-docs.mjs`), keeping the curl installer as a fallback.
- Tag the release: `git tag v<version> && git push --tags`.
