#!/usr/bin/env node
/**
 * CLI entrypoint for the Olsig Public Intelligence MCP stdio bridge.
 *
 * Usage:
 *   olsig-mcp [--endpoint https://olsig.io/mcp]
 *   OLSIG_MCP_URL=https://olsig.io/mcp olsig-mcp
 */

import { DEFAULT_ENDPOINT, createStdioBridge } from "../src/server.mjs";

const VERSION = "1.1.0";

function printHelp() {
  process.stderr.write(
    [
      `olsig-mcp v${VERSION} — stdio bridge for Olsig Public Intelligence MCP`,
      "",
      "Usage:",
      "  olsig-mcp [--endpoint <url>]",
      "",
      "Options:",
      `  --endpoint <url>  Upstream Streamable HTTP MCP URL (default: ${DEFAULT_ENDPOINT})`,
      "                    Also configurable via OLSIG_MCP_URL environment variable.",
      "  -h, --help        Show this help message and exit.",
      "  -v, --version     Show version and exit.",
      "",
    ].join("\n"),
  );
}

function parseArgs(argv) {
  let endpoint = process.env.OLSIG_MCP_URL || DEFAULT_ENDPOINT;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "-h" || arg === "--help") {
      return { action: "help" };
    }
    if (arg === "-v" || arg === "--version") {
      return { action: "version" };
    }
    if (arg === "--endpoint") {
      const next = argv[i + 1];
      if (!next) {
        throw new Error("--endpoint requires a URL argument.");
      }
      endpoint = next;
      i += 1;
      continue;
    }
    if (arg.startsWith("--endpoint=")) {
      endpoint = arg.slice("--endpoint=".length);
      continue;
    }
    throw new Error(`Unknown argument: ${arg}`);
  }
  return { action: "run", endpoint };
}

async function main() {
  let parsed;
  try {
    parsed = parseArgs(process.argv.slice(2));
  } catch (err) {
    process.stderr.write(`[olsig-mcp] ${err instanceof Error ? err.message : String(err)}\n`);
    printHelp();
    process.exit(1);
  }

  if (parsed.action === "help") {
    printHelp();
    return;
  }
  if (parsed.action === "version") {
    process.stdout.write(`${VERSION}\n`);
    return;
  }

  let bridge;
  try {
    bridge = createStdioBridge({ endpoint: parsed.endpoint });
  } catch (err) {
    process.stderr.write(`[olsig-mcp] ${err instanceof Error ? err.message : String(err)}\n`);
    process.exit(1);
  }

  const onSignal = () => {
    bridge.stop();
    process.exit(0);
  };
  process.once("SIGINT", onSignal);
  process.once("SIGTERM", onSignal);

  await bridge.start();
}

main().catch((err) => {
  process.stderr.write(`[olsig-mcp] Fatal error: ${err instanceof Error ? err.message : String(err)}\n`);
  process.exit(1);
});
