#!/usr/bin/env node
/**
 * Stdlib-only smoke client for the hosted Olsig Public Intelligence MCP server.
 * Zero auth, zero API keys, zero external dependencies (Node 20+ native fetch).
 *
 * Usage: node examples/client.mjs
 */

const ENDPOINT = process.env.OLSIG_MCP_URL || "https://olsig.io/mcp";

async function rpc(id, method, params = {}) {
  const res = await fetch(ENDPOINT, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
    },
    body: JSON.stringify({ jsonrpc: "2.0", id, method, params }),
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`${method} failed with HTTP ${res.status}: ${body.slice(0, 300)}`);
  }

  const data = await res.json();
  if (data.error) {
    throw new Error(`${method} JSON-RPC error: ${JSON.stringify(data.error)}`);
  }
  return data.result;
}

async function main() {
  const init = await rpc(1, "initialize", {
    protocolVersion: "2025-03-26",
    capabilities: {},
    clientInfo: { name: "olsig-mcp-example-mjs", version: "1.5.0" },
  });
  console.log("initialize:", init.serverInfo?.name, init.serverInfo?.version, init.protocolVersion);

  const toolsResult = await rpc(2, "tools/list");
  const toolNames = (toolsResult.tools || []).map((t) => t.name);
  console.log(`tools/list (${toolNames.length}):`, toolNames.join(", "));
  if (toolNames.length !== 22) {
    throw new Error(`Expected 22 tools, got ${toolNames.length}`);
  }
  if (!toolNames.includes("analyze_macro_impact")) {
    throw new Error("Expected composite tool analyze_macro_impact");
  }
  if (!toolNames.includes("get_fresh_wallet_clusters")) {
    throw new Error("Expected anomaly radar tool get_fresh_wallet_clusters");
  }
  if (!toolNames.includes("get_prediction_arena")) {
    throw new Error("Expected arena tool get_prediction_arena");
  }
  if (!toolNames.includes("get_live_shocks")) {
    throw new Error("Expected shock radar tool get_live_shocks");
  }

  const resourcesResult = await rpc(3, "resources/list");
  const resourceUris = (resourcesResult.resources || []).map((r) => r.uri);
  console.log(`resources/list (${resourceUris.length}):`, resourceUris.join(", "));
  if (resourceUris.length !== 4) {
    throw new Error(`Expected 4 resources, got ${resourceUris.length}`);
  }

  const promptsResult = await rpc(4, "prompts/list");
  const promptNames = (promptsResult.prompts || []).map((p) => p.name);
  console.log(`prompts/list (${promptNames.length}):`, promptNames.join(", "));
  if (promptNames.length !== 4) {
    throw new Error(`Expected 4 prompts, got ${promptNames.length}`);
  }

  const callResult = await rpc(5, "tools/call", {
    name: "get_live_signals",
    arguments: { limit: 3, lang: "en" },
  });
  let payload = callResult.structuredContent;
  if (!payload || typeof payload !== "object") {
    const text = callResult.content?.[0]?.text || "";
    const sep = text.lastIndexOf("\n\n");
    if (sep === -1) {
      throw new Error(`Unexpected get_live_signals text payload: ${text.slice(0, 200)}`);
    }
    payload = JSON.parse(text.slice(sep + 2));
  }
  const signals = payload.signals || [];
  console.log(`get_live_signals: returned ${signals.length} signal(s) (policy ${payload.governance_policy_version})`);
  for (const s of signals) {
    console.log(`  - [${s.source}] ${s.title} (${s.metric})`);
  }
  if (signals.length === 0) {
    throw new Error("Expected at least 1 live signal from get_live_signals");
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
