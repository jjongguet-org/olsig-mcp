#!/usr/bin/env node
/**
 * CLI entrypoint for the Olsig Public Intelligence MCP stdio bridge and offline calculators.
 *
 * Usage:
 *   olsig-mcp [--endpoint https://olsig.io/mcp]
 *   olsig-mcp --local
 *   OLSIG_MCP_URL=https://olsig.io/mcp olsig-mcp
 */

import { createLocalStdioServer } from "../src/local-calculators.mjs";
import { DEFAULT_ENDPOINT, createStdioBridge } from "../src/server.mjs";

const VERSION = "1.4.0";

function printHelp() {
  process.stderr.write(
    [
      `olsig-mcp v${VERSION} — stdio bridge & offline calculators for Olsig Public Intelligence MCP`,
      "",
      "Usage:",
      "  olsig-mcp [--endpoint <url>]",
      "  olsig-mcp --local",
      "",
      "Options:",
      `  --endpoint <url>  Upstream Streamable HTTP MCP URL (default: ${DEFAULT_ENDPOINT})`,
      "                    Also configurable via OLSIG_MCP_URL environment variable.",
      "  --local           Run offline zero-network stdio MCP mode with 5 deterministic calculators",
      "                    (ev_calculator, kelly_sizer, brier_score, vig_remover, bayes_updater).",
      "  -h, --help        Show this help message and exit.",
      "  -v, --version     Show version and exit.",
      "",
    ].join("\n"),
  );
}

function parseArgs(argv) {
  let endpoint = process.env.OLSIG_MCP_URL || DEFAULT_ENDPOINT;
  let endpointExplicit = false;
  let local = false;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "-h" || arg === "--help") {
      return { action: "help" };
    }
    if (arg === "-v" || arg === "--version") {
      return { action: "version" };
    }
    if (arg === "--local") {
      local = true;
      continue;
    }
    if (arg === "--endpoint") {
      const next = argv[i + 1];
      if (!next) {
        throw new Error("--endpoint requires a URL argument.");
      }
      endpoint = next;
      endpointExplicit = true;
      i += 1;
      continue;
    }
    if (arg.startsWith("--endpoint=")) {
      endpoint = arg.slice("--endpoint=".length);
      endpointExplicit = true;
      continue;
    }
    throw new Error(`Unknown argument: ${arg}`);
  }
  if (local && endpointExplicit) {
    throw new Error("--local cannot be combined with --endpoint.");
  }
  if (local) {
    return { action: "local" };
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

  let server;
  try {
    server =
      parsed.action === "local"
        ? createLocalStdioServer({ version: VERSION })
        : createStdioBridge({ endpoint: parsed.endpoint });
  } catch (err) {
    process.stderr.write(`[olsig-mcp] ${err instanceof Error ? err.message : String(err)}\n`);
    process.exit(1);
  }

  const onSignal = () => {
    server.stop();
    process.exit(0);
  };
  process.once("SIGINT", onSignal);
  process.once("SIGTERM", onSignal);

  await server.start();
}

main().catch((err) => {
  process.stderr.write(`[olsig-mcp] Fatal error: ${err instanceof Error ? err.message : String(err)}\n`);
  process.exit(1);
});
