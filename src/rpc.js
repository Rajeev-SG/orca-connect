import { readFileSync } from "node:fs";
import { visibleTools, callTool } from "./tools.js";

export const VERSION = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")).version;
const SUPPORTED = ["2024-11-05", "2025-03-26", "2025-06-18"];

/** Handle one JSON-RPC message. Returns a response object, or null for notifications. */
export async function handleRpc(req, opts = {}) {
  if (!req || typeof req !== "object" || Array.isArray(req))
    return { jsonrpc: "2.0", id: null, error: { code: -32600, message: "Invalid request" } };
  const { method, id } = req;
  const params = req.params || {};
  if (id === undefined || id === null) {
    if (typeof method === "string" && method.startsWith("notifications/")) return null;
  }
  let result;
  switch (method) {
    case "initialize":
      result = {
        protocolVersion: SUPPORTED.includes(params.protocolVersion) ? params.protocolVersion : "2025-03-26",
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: "orca-connect", version: VERSION },
      };
      break;
    case "ping": result = {}; break;
    case "tools/list": result = { tools: visibleTools(opts.readOnly) }; break;
    case "tools/call": result = await callTool(params.name ?? "", params.arguments || {}, opts); break;
    default:
      return { jsonrpc: "2.0", id: id ?? null, error: { code: -32601, message: `Method not found: ${method}` } };
  }
  return { jsonrpc: "2.0", id: id ?? null, result };
}

export async function runStdio(opts = {}) {
  const { createInterface } = await import("node:readline");
  const rl = createInterface({ input: process.stdin });
  const pending = [];
  for await (const raw of rl) {
    const line = raw.trim();
    if (!line) continue;
    let req;
    try { req = JSON.parse(line); }
    catch (e) { process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32700, message: e.message } }) + "\n"); continue; }
    pending.push(handleRpc(req, opts).then((resp) => { if (resp) process.stdout.write(JSON.stringify(resp) + "\n"); }));
  }
  await Promise.all(pending);
}
