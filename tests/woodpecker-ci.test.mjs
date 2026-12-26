/**
 * Woodpecker CI v3.21.0 dual-run pipeline contract tests (JJO-5612).
 * Uses Node.js stdlib only to preserve olsig-mcp's zero-dependency guarantee.
 */

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");
const WP_CI_PATH = path.join(REPO_ROOT, ".woodpecker/ci.yaml");
const GHA_CI_PATH = path.join(REPO_ROOT, ".github/workflows/ci.yml");

const SECRET_PATTERNS = [
  /\bgh[pousr]_[A-Za-z0-9]{20,}\b/,
  /\bgithub_pat_[A-Za-z0-9_]{20,}\b/,
  /\bsk-[A-Za-z0-9_-]{20,}\b/,
  /\bAKIA[0-9A-Z]{16}\b/,
  /\b(?:OLSIG_PUBLIC_API_KEY|OLSIG_ADMIN_TOKEN|WP_GIT_DEPLOY_TOKEN)\s*[:=]\s*['"]?[A-Za-z0-9._-]{12,}/i,
];

/**
 * Minimal fail-closed parser for the Woodpecker workflow YAML subset
 * (top-level labels, when list, steps list with image/environment/commands block scalars).
 */
function parseWoodpeckerCi(raw) {
  const lines = raw.split(/\r?\n/);
  const doc = { labels: {}, when: [], steps: [] };
  let section = null;
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim() || /^\s*#/.test(line)) {
      i += 1;
      continue;
    }
    assert.equal(/^\t/.test(line), false, `tab indentation forbidden at line ${i + 1}`);

    const indent = line.length - line.trimStart().length;
    const trimmed = line.trim();

    if (indent === 0) {
      if (trimmed === "labels:") {
        section = "labels";
      } else if (trimmed === "when:") {
        section = "when";
      } else if (trimmed === "steps:") {
        section = "steps";
      } else {
        assert.fail(`unexpected top-level YAML key at line ${i + 1}: ${trimmed}`);
      }
      i += 1;
      continue;
    }

    if (section === "labels") {
      const m = trimmed.match(/^([A-Za-z0-9_-]+):\s*(.+)$/);
      assert.ok(m, `invalid labels entry at line ${i + 1}: ${trimmed}`);
      doc.labels[m[1]] = m[2].replace(/^['"]|['"]$/g, "");
      i += 1;
      continue;
    }

    if (section === "when") {
      if (trimmed.startsWith("- ")) {
        const entry = {};
        const rest = trimmed.slice(2).trim();
        const m = rest.match(/^([A-Za-z0-9_-]+):\s*(.+)$/);
        assert.ok(m, `invalid when list entry at line ${i + 1}: ${trimmed}`);
        entry[m[1]] = m[2].replace(/^['"]|['"]$/g, "");
        doc.when.push(entry);
      } else {
        assert.ok(doc.when.length > 0, `orphan when property at line ${i + 1}`);
        const m = trimmed.match(/^([A-Za-z0-9_-]+):\s*(.+)$/);
        assert.ok(m, `invalid when property at line ${i + 1}: ${trimmed}`);
        doc.when[doc.when.length - 1][m[1]] = m[2].replace(/^['"]|['"]$/g, "");
      }
      i += 1;
      continue;
    }

    if (section === "steps") {
      if (indent === 2 && trimmed.startsWith("- ")) {
        const step = { commands: [] };
        const m = trimmed.slice(2).trim().match(/^([A-Za-z0-9_-]+):\s*(.+)$/);
        assert.ok(m, `invalid step header at line ${i + 1}: ${trimmed}`);
        step[m[1]] = m[2].replace(/^['"]|['"]$/g, "");
        doc.steps.push(step);
        i += 1;
        continue;
      }

      const step = doc.steps[doc.steps.length - 1];
      assert.ok(step, `orphan step property at line ${i + 1}`);

      if (indent === 4 && trimmed === "environment:") {
        step.environment = {};
        i += 1;
        while (i < lines.length) {
          const envLine = lines[i];
          if (!envLine.trim() || /^\s*#/.test(envLine)) {
            i += 1;
            continue;
          }
          const envIndent = envLine.length - envLine.trimStart().length;
          if (envIndent <= 4) break;
          const m = envLine.trim().match(/^([A-Za-z0-9_]+):\s*(.+)$/);
          assert.ok(m, `invalid environment entry at line ${i + 1}: ${envLine}`);
          step.environment[m[1]] = m[2].replace(/^['"]|['"]$/g, "");
          i += 1;
        }
        continue;
      }

      if (indent === 4 && trimmed === "commands:") {
        i += 1;
        while (i < lines.length) {
          const cmdLine = lines[i];
          if (!cmdLine.trim() || /^\s*#/.test(cmdLine)) {
            i += 1;
            continue;
          }
          const cmdIndent = cmdLine.length - cmdLine.trimStart().length;
          if (cmdIndent <= 4) break;
          const cmdTrim = cmdLine.trim();
          if (cmdTrim === "- |") {
            const parentIndent = cmdIndent;
            i += 1;
            let blockIndent = null;
            const buf = [];
            while (i < lines.length) {
              const bl = lines[i];
              if (!bl.trim()) {
                buf.push("");
                i += 1;
                continue;
              }
              const blIndent = bl.length - bl.trimStart().length;
              if (blIndent <= parentIndent) break;
              if (blockIndent === null) blockIndent = blIndent;
              buf.push(bl.slice(blockIndent));
              i += 1;
            }
            step.commands.push(`${buf.join("\n")}\n`);
            continue;
          }
          if (cmdTrim.startsWith("- ")) {
            step.commands.push(cmdTrim.slice(2).trim());
            i += 1;
            continue;
          }
          assert.fail(`unexpected commands line at ${i + 1}: ${cmdLine}`);
        }
        continue;
      }

      if (indent === 4) {
        const m = trimmed.match(/^([A-Za-z0-9_-]+):\s*(.+)$/);
        assert.ok(m, `invalid step field at line ${i + 1}: ${trimmed}`);
        step[m[1]] = m[2].replace(/^['"]|['"]$/g, "");
        i += 1;
        continue;
      }

      assert.fail(`unexpected indentation in steps at line ${i + 1}: ${line}`);
    }
  }

  return doc;
}

test(".woodpecker/ci.yaml dual-run schema, labels, when triggers, and CI parity hold", () => {
  assert.ok(fs.existsSync(WP_CI_PATH), "missing .woodpecker/ci.yaml");
  assert.ok(fs.existsSync(GHA_CI_PATH), ".github/workflows/ci.yml must remain intact for dual-run");

  const raw = fs.readFileSync(WP_CI_PATH, "utf8");
  const doc = parseWoodpeckerCi(raw);

  assert.deepEqual(doc.labels, {
    platform: "linux/arm64",
    tier: "ci",
  });

  assert.deepEqual(doc.when, [
    { event: "pull_request", branch: "main" },
    { event: "push", branch: "main" },
    { event: "manual" },
  ]);

  assert.deepEqual(
    doc.steps.map((s) => s.name),
    ["validate-manifests-and-python-smoke", "node-tests-and-stdio-smoke", "docker-build"],
  );

  for (const step of doc.steps) {
    assert.equal(
      Object.prototype.hasOwnProperty.call(step, "depends_on"),
      false,
      `ci.yaml step ${step.name} must run in parallel without depends_on`,
    );
    assert.ok(step.commands.length >= 1, `step ${step.name} must define commands`);
  }

  const pyStep = doc.steps.find((s) => s.name === "validate-manifests-and-python-smoke");
  assert.equal(pyStep.image, "python:3.12-slim");
  const pyScript = pyStep.commands.join("\n");
  for (const token of [
    "server.json",
    "https://static.modelcontextprotocol.io/schemas/2025-12-11/server.schema.json",
    "io.olsig/public-intelligence",
    "glama.json",
    "package.json",
    "README.md",
    "py_compile examples/client.py",
    "examples/client.py",
    "127.0.0.1",
  ]) {
    assert.ok(pyScript.includes(token), `validate-manifests-and-python-smoke missing token: ${token}`);
  }

  const nodeStep = doc.steps.find((s) => s.name === "node-tests-and-stdio-smoke");
  assert.equal(nodeStep.image, "node:22-alpine");
  const nodeScript = nodeStep.commands.join("\n");
  for (const token of [
    "node --check src/server.mjs",
    "node --check bin/olsig-mcp.mjs",
    "node --check examples/client.mjs",
    "OLSIG_SKIP_LIVE_TEST=1 npm test",
    "examples/client.mjs",
    "bin/olsig-mcp.mjs",
    "notifications/initialized",
    "olsig-public-mcp",
  ]) {
    assert.ok(nodeScript.includes(token), `node-tests-and-stdio-smoke missing token: ${token}`);
  }

  const dockerStep = doc.steps.find((s) => s.name === "docker-build");
  assert.equal(dockerStep.image, "moby/buildkit:v0.34.0-rootless");
  assert.equal(
    dockerStep.environment?.BUILDKIT_ADDR,
    "tcp://buildkitd-ci.arc-buildkit-ci.svc.cluster.local:1234",
  );
  const dockerScript = dockerStep.commands.join("\n");
  for (const token of [
    'buildctl --addr "$BUILDKIT_ADDR" build',
    "--frontend dockerfile.v0",
    "--local context=.",
    "--local dockerfile=.",
    "--opt platform=linux/amd64",
    "for attempt in 1 2 3",
  ]) {
    assert.ok(dockerScript.includes(token), `docker-build missing token: ${token}`);
  }
});

test(".woodpecker/ci.yaml forbids apt-get, from_secret, privilege overrides, and plaintext secrets", () => {
  const raw = fs.readFileSync(WP_CI_PATH, "utf8");

  assert.equal(raw.includes("apt-get"), false, "ci.yaml must never invoke apt-get (egress-proxy blocks deb.debian.org)");
  assert.equal(raw.includes("from_secret"), false, "ci.yaml must not declare from_secret");
  assert.equal(
    raw.includes("${"),
    false,
    "ci.yaml must avoid ${...} template syntax (Woodpecker v3.21.0 compile-time envsubst intercepts ${...})",
  );

  for (const forbidden of [
    /^\s*privileged\s*:/m,
    /^\s*volumes\s*:/m,
    /^\s*devices\s*:/m,
    /^\s*network_mode\s*:/m,
    /^\s*backend_options\s*:/m,
  ]) {
    assert.equal(forbidden.test(raw), false, `ci.yaml must not declare forbidden key matching ${forbidden}`);
  }

  for (const pat of SECRET_PATTERNS) {
    assert.equal(pat.test(raw), false, `ci.yaml matched possible plaintext secret pattern ${pat}`);
  }
});

test(".woodpecker/ci.yaml step commands pass POSIX sh -n syntax check", () => {
  const raw = fs.readFileSync(WP_CI_PATH, "utf8");
  const doc = parseWoodpeckerCi(raw);

  for (const step of doc.steps) {
    const script = step.commands.join("\n");
    const res = spawnSync("sh", ["-n"], { input: script, encoding: "utf8" });
    assert.equal(res.error, undefined, `failed to execute sh -n: ${res.error}`);
    assert.equal(
      res.status,
      0,
      `step ${step.name} failed sh -n syntax check:\n${res.stderr}`,
    );
  }
});
