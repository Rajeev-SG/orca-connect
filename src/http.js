// Streamable-HTTP MCP server for remote use (cloud Claude connectors) behind a tunnel.
// Safety rules, all enforced here and covered by tests:
//   * No token (or a short one) = the server will not be created. There is no "open access" mode.
//   * Every /mcp request must carry the token, as `Authorization: Bearer <token>` or in the URL path `/s/<token>/mcp`.
//   * CORS is off by default; only origins you list with --allow-origin are echoed back. Never a wildcard.
import { createServer } from "node:http";
import { createHash, timingSafeEqual, randomBytes } from "node:crypto";
import { handleRpc, VERSION } from "./rpc.js";

export const MIN_TOKEN_LENGTH = 24;
const MAX_BODY = 1024 * 1024;

export const validToken = (t) => typeof t === "string" && t.trim().length >= MIN_TOKEN_LENGTH && !/\s/.test(t.trim());
export const newToken = () => randomBytes(32).toString("base64url");

const digest = (s) => createHash("sha256").update(String(s)).digest();
const sameSecret = (a, b) => timingSafeEqual(digest(a), digest(b));

/** True only when `token` is a real token and the request presents exactly it. Empty token never matches. */
export function isAuthorized(token, headers, presentedInPath) {
  if (!validToken(token)) return false;
  const auth = String(headers?.authorization ?? "");
  const m = /^Bearer (.+)$/.exec(auth);
  if (m && sameSecret(m[1], token)) return true;
  return presentedInPath != null && sameSecret(presentedInPath, token);
}

export function createHttpServer({ token, readOnly = false, allowOrigins = [], run } = {}) {
  if (!validToken(token)) throw new Error(`An access token of at least ${MIN_TOKEN_LENGTH} characters is required. Run: orca-connect token`);
  for (const o of allowOrigins) if (o === "*" || !/^https?:\/\/[^/*]+$/.test(o)) throw new Error(`Bad --allow-origin ${JSON.stringify(o)}: use an exact origin like https://example.com (no wildcard).`);
  const rpcOpts = { readOnly, run };

  return createServer(async (req, res) => {
    const origin = req.headers.origin;
    const send = (code, body, extra = {}) => {
      const data = body == null ? "" : JSON.stringify(body);
      const h = { ...extra, "Content-Length": Buffer.byteLength(data), "Cache-Control": "no-store" };
      if (body != null) h["Content-Type"] = "application/json";
      if (origin && allowOrigins.includes(origin)) {
        h["Access-Control-Allow-Origin"] = origin;
        h["Vary"] = "Origin";
        h["Access-Control-Allow-Headers"] = "Authorization, Content-Type, Accept, Mcp-Session-Id";
        h["Access-Control-Allow-Methods"] = "POST, DELETE, OPTIONS";
        h["Access-Control-Expose-Headers"] = "Mcp-Session-Id";
      }
      res.writeHead(code, h);
      res.end(data);
    };

    let path = (req.url || "").split("?")[0];
    let inPath = null;
    const pm = /^\/s\/([^/]+)(\/.*)$/.exec(path);
    if (pm) { try { inPath = decodeURIComponent(pm[1]); } catch { inPath = ""; } path = pm[2]; }

    if (req.method === "OPTIONS") return send(204, null);
    if (req.method === "GET" && path === "/health") return send(200, { ok: true, server: "orca-connect", version: VERSION, readOnly });
    if (path !== "/mcp") return send(404, { error: "not found" });
    if (!isAuthorized(token, req.headers, inPath)) return send(401, { error: "unauthorized" }, { "WWW-Authenticate": "Bearer", Connection: "close" });

    if (req.method === "DELETE") return send(204, null);
    if (req.method === "GET") return send(405, { error: "Use POST /mcp" });
    if (req.method !== "POST") return send(405, { error: "method not allowed" });

    const chunks = []; let size = 0;
    for await (const c of req) { size += c.length; if (size > MAX_BODY) return send(413, { error: "body too large" }, { Connection: "close" }); chunks.push(c); }
    let payload;
    try { payload = JSON.parse(Buffer.concat(chunks).toString("utf8")); }
    catch { return send(400, { jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }); }

    let sid = req.headers["mcp-session-id"];
    const extra = {};
    if (Array.isArray(payload)) {
      const out = (await Promise.all(payload.map((p) => handleRpc(p, rpcOpts)))).filter(Boolean);
      if (sid) extra["Mcp-Session-Id"] = sid;
      return out.length ? send(200, out, extra) : send(202, null);
    }
    if (payload?.method === "initialize" && !sid) sid = randomBytes(16).toString("hex");
    if (sid) extra["Mcp-Session-Id"] = sid;
    const resp = await handleRpc(payload, rpcOpts);
    return resp ? send(200, resp, extra) : send(202, null, extra);
  });
}
