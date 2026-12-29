import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const dist = resolve(root, "dist");
const tscBin = resolve(root, "node_modules", ".bin", "tsc");

execFileSync(tscBin, ["-p", "tsconfig.json"], {
  cwd: root,
  stdio: "inherit",
});

rmSync(dist, { recursive: true, force: true });
mkdirSync(dist, { recursive: true });

for (const entry of readdirSync(root)) {
  if (entry.endsWith(".html")) {
    cpSync(resolve(root, entry), resolve(dist, entry));
  }
}

cpSync(resolve(root, "assets"), resolve(dist, "assets"), { recursive: true });
mkdirSync(resolve(dist, "js"), { recursive: true });
cpSync(resolve(root, "js", "build"), resolve(dist, "js", "build"), {
  recursive: true,
});
cpSync(
  resolve(root, "js", "page-transitions.js"),
  resolve(dist, "js", "page-transitions.js"),
);

const releasesPath = resolve(root, "RELEASES.md");
if (existsSync(releasesPath)) {
  cpSync(releasesPath, resolve(dist, "RELEASES.md"));
  cpSync(releasesPath, resolve(dist, "releases.md"));
}
