// Copies the agent-facing files into docs/ so GitHub Pages serves them at stable URLs.
import { copyFileSync } from "node:fs";
for (const f of ["AGENT_SETUP.md", "llms.txt", "install.sh"]) copyFileSync(new URL(`../${f}`, import.meta.url), new URL(`../docs/${f}`, import.meta.url));
console.log("docs synced");
