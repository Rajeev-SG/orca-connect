// Zero-dependency checks: JS syntax, no personal data, no secrets, no wildcard CORS.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, extname } from "node:path";
import { spawnSync } from "node:child_process";

const root = new URL("..", import.meta.url).pathname;
const SKIP = new Set([".git", "node_modules", "test-results", ".tmp"]);
const TEXT = new Set([".js", ".mjs", ".json", ".md", ".html", ".css", ".sh", ".yml", ".yaml", ".txt", ".svg", ""]);
const files = [];
(function walk(d) {
  for (const n of readdirSync(d)) {
    if (SKIP.has(n)) continue;
    const p = join(d, n);
    statSync(p).isDirectory() ? walk(p) : TEXT.has(extname(p)) && files.push(p);
  }
})(root);

const problems = [];
for (const f of files.filter((f) => /\.(m?js)$/.test(f))) {
  const r = spawnSync(process.execPath, ["--check", f], { encoding: "utf8" });
  if (r.status !== 0) problems.push(`${f}: syntax error\n${r.stderr}`);
}

const BAD = [
  [/rajeev(?!-sg)/i, "personal name (only the GitHub owner slug Rajeev-SG is allowed)"],
  [/singulyr|tradehero|decoded-hq|chanel|mac-m5|mac-intel|vps-(oracle|hetzner)|phone-s22/i, "private project or machine name"],
  [/[\w.+-]+@(?!users\.noreply\.github\.com|example\.)[\w-]+\.\w{2,}/, "email address"],
  [/\/Users\/(?!you\b|<|name\b|me\b)[a-z][\w.-]*/i, "absolute home path"],
  [/\b[\w-]+\.tail[a-z0-9]+\.ts\.net\b/i, "real tailnet host"],
  [/\b(sk-[A-Za-z0-9]{20,}|ghp_[A-Za-z0-9]{30,}|github_pat_\w{20,}|AKIA[0-9A-Z]{16}|xox[bap]-[\w-]{10,})/, "secret-looking token"],
  [/Access-Control-Allow-Origin["'\s:,]+["']\*/i, "wildcard CORS"],
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, "private key"],
];
for (const f of files) {
  if (f.endsWith("scripts/lint.mjs")) continue;
  const text = readFileSync(f, "utf8");
  for (const [re, why] of BAD) {
    const m = re.exec(text);
    if (m) problems.push(`${f.replace(root, "")}: ${why}: ${m[0].slice(0, 60)}`);
  }
}
if (problems.length) { console.error(problems.join("\n")); process.exit(1); }
console.log(`lint ok: ${files.length} files checked`);
