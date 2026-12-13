#!/usr/bin/env node
// scripts/check-toolchain.mjs
//
// Checks that the Node.js and Bun versions on this machine match the pins that
// CI uses. CI reads .nvmrc and .bun-version, and package.json holds the same
// pins for Vercel and for `bun install`. This script catches drift before a CI
// failure does.
//
// Usage: bun run verify:toolchain

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const root = new URL("../", import.meta.url);
const pkg = JSON.parse(readFileSync(new URL("package.json", root), "utf8"));
const nvmrc = readFileSync(new URL(".nvmrc", root), "utf8").trim();
const bunPin = readFileSync(new URL(".bun-version", root), "utf8").trim();

const nodeRange = pkg.engines?.node ?? "";
const bunRange = pkg.engines?.bun ?? "";
const packageManagerBun = pkg.packageManager?.replace(/^bun@/, "") ?? "";

function parse(version) {
  return version
    .replace(/^v/, "")
    .split(".")
    .map((part) => Number.parseInt(part, 10));
}

function compare(a, b) {
  const left = parse(a);
  const right = parse(b);
  for (let i = 0; i < 3; i += 1) {
    const delta = (left[i] ?? 0) - (right[i] ?? 0);
    if (delta !== 0) {
      return delta;
    }
  }
  return 0;
}

// Supports the range shapes used in package.json: "24.22.1", "24", "24.x",
// and the comparators ">=", ">", "<=", "<" in a space-separated list.
function satisfies(version, range) {
  return range
    .split(/\s+/)
    .filter(Boolean)
    .every((part) => {
      if (part === "x" || part === "*") {
        return true;
      }
      const match = part.match(/^(>=|<=|>|<)?(.+)$/);
      if (!match) {
        return true;
      }
      const [, operator = "=", target] = match;
      if (target.includes("x") || target.includes("*")) {
        const [major, minor] = target.split(".");
        const [vMajor, vMinor] = parse(version);
        if (major !== "x" && major !== "*" && Number(major) !== vMajor) {
          return false;
        }
        return minor === "x" || minor === "*" || Number(minor) === vMinor;
      }
      const delta = compare(version, target);
      switch (operator) {
        case ">=":
          return delta >= 0;
        case ">":
          return delta > 0;
        case "<=":
          return delta <= 0;
        case "<":
          return delta < 0;
        default:
          return delta === 0;
      }
    });
}

const problems = [];

if (nvmrc !== "" && packageManagerBun === "") {
  problems.push("package.json has no packageManager field.");
}
if (packageManagerBun !== "" && bunPin !== packageManagerBun) {
  problems.push(
    `package.json pins bun@${packageManagerBun} but .bun-version says ${bunPin}.`,
  );
}
if (bunRange !== "" && !satisfies(bunPin, bunRange)) {
  problems.push(
    `engines.bun "${bunRange}" does not include the .bun-version pin ${bunPin}.`,
  );
}
if (nodeRange !== "" && !satisfies(nvmrc, nodeRange)) {
  problems.push(
    `engines.node "${nodeRange}" does not include the .nvmrc pin ${nvmrc}.`,
  );
}

const nodeVersion = process.versions.node;
let bunVersion = "";
try {
  bunVersion = execFileSync("bun", ["--version"], { encoding: "utf8" }).trim();
} catch {
  problems.push("bun is not on PATH. Install Bun from https://bun.sh/.");
}

if (nodeRange !== "" && !satisfies(nodeVersion, nodeRange)) {
  problems.push(
    `Node.js ${nodeVersion} does not satisfy engines.node "${nodeRange}" (pinned ${nvmrc}).`,
  );
}
if (bunRange !== "" && bunVersion !== "" && bunVersion !== bunPin) {
  problems.push(`Bun ${bunVersion} does not match the pin ${bunPin}.`);
}

if (problems.length > 0) {
  console.error("Toolchain check failed:");
  for (const problem of problems) {
    console.error(`- ${problem}`);
  }
  console.error(`\nUse Node.js ${nvmrc} (.nvmrc) and Bun ${bunPin} (.bun-version).`);
  process.exit(1);
}

console.log(
  `Toolchain OK: Node.js ${nodeVersion} (pinned ${nvmrc}), Bun ${bunVersion} (pinned ${bunPin}).`,
);
