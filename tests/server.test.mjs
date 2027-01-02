import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { PassThrough } from "node:stream";
import test from "node:test";
import { fileURLToPath } from "node:url";

import {
  DEFAULT_ENDPOINT,
  createStdioBridge,
  parseSseJsonRpc,
  validateEndpointUrl,
} from "../src/server.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BIN_PATH = path.resolve(__dirname, "../bin/olsig-mcp.mjs");

function collectLines(stream) {
  let buffer = "";
  stream.setEncoding("utf8");
  stream.on("data", (chunk) => {
    buffer += chunk;
  });
  return () =>
    buffer
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
}

test("validateEndpointUrl accepts https and localhost http, rejects unsafe schemes and remote http", () => {
  assert.equal(validateEndpointUrl(DEFAULT_ENDPOINT), "https://olsig.io/mcp");
  assert.equal(validateEndpointUrl("http://127.0.0.1:8080/mcp"), "http://127.0.0.1:8080/mcp");
  assert.equal(validateEndpointUrl("http://localhost:3000/mcp"), "http://localhost:3000/mcp");
  assert.equal(validateEndpointUrl("http://[::1]:3000/mcp"), "http://[::1]:3000/mcp");
  assert.equal(
    validateEndpointUrl("http://example.com/mcp", { allowLocalHttp: true }),
    "http://example.com/mcp",
  );

  assert.throws(() => validateEndpointUrl(""), /non-empty/);
  assert.throws(() => validateEndpointUrl("not-a-url"), /Invalid MCP endpoint URL/);
  assert.throws(() => validateEndpointUrl("ftp://olsig.io/mcp"), /Unsupported/);
  assert.throws(() => validateEndpointUrl("file:///etc/passwd"), /Unsupported/);
  assert.throws(() => validateEndpointUrl("http://example.com/mcp"), /Unsupported/);
});

test("parseSseJsonRpc extracts final JSON-RPC object from SSE data frames", () => {
  const sse = [
    ": heartbeat",
    "",
    "event: message",
    'data: {"jsonrpc":"2.0","id":1,"result":{"ok":true}}',
    "",
    "data: [DONE]",
    "",
  ].join("\n");
  assert.deepEqual(parseSseJsonRpc(sse), { jsonrpc: "2.0", id: 1, result: { ok: true } });
  assert.equal(parseSseJsonRpc(""), null);
});

test("stdio bridge forwards JSON-RPC, tracks protocolVersion, suppresses notification stdout, handles SSE & errors", async () => {
  const seenHeaders = [];
  const server = http.createServer(async (req, res) => {
    seenHeaders.push({
      protocol: req.headers["mcp-protocol-version"] || null,
      session: req.headers["mcp-session-id"] || null,
    });
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = JSON.parse(Buffer.concat(chunks).toString("utf8"));

    if (body.method === "initialize") {
      res.writeHead(200, {
        "Content-Type": "application/json",
        "MCP-Protocol-Version": "2025-11-25",
        "Mcp-Session-Id": "sess-test-1",
      });
      res.end(
        JSON.stringify({
          jsonrpc: "2.0",
          id: body.id,
          result: { protocolVersion: "2025-11-25", serverInfo: { name: "mock" } },
        }),
      );
      return;
    }

    if (body.method === "notifications/initialized") {
      res.writeHead(202);
      res.end();
      return;
    }

    if (body.method === "tools/list") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          jsonrpc: "2.0",
          id: body.id,
          result: { tools: [{ name: "get_live_signals" }] },
        }),
      );
      return;
    }

    if (body.method === "resources/list") {
      res.writeHead(200, { "Content-Type": "text/event-stream" });
      res.end(
        `event: message\ndata: ${JSON.stringify({
          jsonrpc: "2.0",
          id: body.id,
          result: { resources: [{ uri: "olsig://llms.txt" }] },
        })}\n\n`,
      );
      return;
    }

    if (body.method === "tools/call") {
      res.writeHead(502, { "Content-Type": "text/plain" });
      res.end("Bad Gateway");
      return;
    }

    res.writeHead(404);
    res.end();
  });

  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  const endpoint = `http://127.0.0.1:${port}/mcp`;

  try {
    const input = new PassThrough();
    const output = new PassThrough();
    const errOutput = new PassThrough();
    const getLines = collectLines(output);

    const bridge = createStdioBridge({ endpoint, input, output, errOutput });
    const done = bridge.start();

    input.write(`${JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: {} })}\n`);
    input.write(`${JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" })}\n`);
    input.write("{malformed json\n");
    input.write(`${JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/list", params: {} })}\n`);
    input.write(`${JSON.stringify({ jsonrpc: "2.0", id: 3, method: "resources/list", params: {} })}\n`);
    input.write(`${JSON.stringify({ jsonrpc: "2.0", id: 4, method: "tools/call", params: {} })}\n`);
    input.end();

    await done;

    const responses = getLines().map((line) => JSON.parse(line));
    // Expected: initialize(1), parse error(null), tools/list(2), resources/list(3), tools/call 502(4)
    // Zero stdout line emitted for notifications/initialized.
    assert.equal(responses.length, 5);
    assert.equal(responses[0].id, 1);
    assert.equal(responses[0].result.protocolVersion, "2025-11-25");
    assert.equal(responses[1].id, null);
    assert.equal(responses[1].error.code, -32700);
    assert.equal(responses[2].id, 2);
    assert.equal(responses[2].result.tools.length, 1);
    assert.equal(responses[3].id, 3);
    assert.equal(responses[3].result.resources[0].uri, "olsig://llms.txt");
    assert.equal(responses[4].id, 4);
    assert.equal(responses[4].error.code, -32603);
    assert.match(responses[4].error.message, /502/);

    // Subsequent calls carry captured MCP-Protocol-Version and Mcp-Session-Id.
    assert.equal(seenHeaders[0].protocol, null);
    assert.equal(seenHeaders[1].protocol, "2025-11-25");
    assert.equal(seenHeaders[1].session, "sess-test-1");
    assert.equal(seenHeaders[2].protocol, "2025-11-25");
    assert.equal(seenHeaders[2].session, "sess-test-1");
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test(
  "live stdio subprocess handshake against https://olsig.io/mcp",
  { skip: process.env.OLSIG_SKIP_LIVE_TEST === "1" },
  async () => {
    const requests = [
      {
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: {
          protocolVersion: "2025-11-25",
          capabilities: {},
          clientInfo: { name: "olsig-mcp-stdio-test", version: "1.5.0" },
        },
      },
      { jsonrpc: "2.0", method: "notifications/initialized" },
      { jsonrpc: "2.0", id: 2, method: "tools/list", params: {} },
      { jsonrpc: "2.0", id: 3, method: "resources/list", params: {} },
      { jsonrpc: "2.0", id: 4, method: "prompts/list", params: {} },
      {
        jsonrpc: "2.0",
        id: 5,
        method: "tools/call",
        params: { name: "get_live_signals", arguments: { limit: 1, lang: "en" } },
      },
    ];

    const child = spawn(process.execPath, [BIN_PATH], {
      stdio: ["pipe", "pipe", "pipe"],
    });

    let stdout = "";
    let stderr = "";
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (c) => {
      stdout += c;
    });
    child.stderr.on("data", (c) => {
      stderr += c;
    });

    for (const msg of requests) {
      child.stdin.write(`${JSON.stringify(msg)}\n`);
    }
    child.stdin.end();

    const exitCode = await new Promise((resolve, reject) => {
      child.once("error", reject);
      child.once("close", resolve);
    });

    assert.equal(exitCode, 0, `expected exit 0, got ${exitCode}; stderr=${stderr}`);
    const lines = stdout
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    assert.equal(lines.length, 5, `expected 5 JSON-RPC responses (0 for notification), got ${lines.length}`);

    const pkg = JSON.parse(fs.readFileSync(path.resolve(__dirname, "../package.json"), "utf8"));
    const [initRes, toolsRes, resourcesRes, promptsRes, callRes] = lines.map((l) => JSON.parse(l));
    assert.equal(initRes.id, 1);
    assert.equal(initRes.result.serverInfo.name, "olsig-public-mcp");
    const liveVer = initRes.result.serverInfo.version;
    assert.match(liveVer, /^\d+\.\d+\.\d+$/, `live serverInfo.version must be semver, got ${liveVer}`);
    const [liveMaj, liveMin] = liveVer.split(".").map(Number);
    const [pkgMaj] = pkg.version.split(".").map(Number);
    assert.equal(
      liveMaj,
      pkgMaj,
      `live serverInfo.version major (${liveVer}) must match package.json major (${pkg.version})`,
    );
    assert.ok(
      liveMaj > 1 || liveMin >= 5,
      `live serverInfo.version (${liveVer}) must meet 22-tool Strict-Flat baseline (>=1.5.0)`,
    );
    assert.equal(toolsRes.id, 2);
    assert.equal(toolsRes.result.tools.length, 22);

    // Strict-Flat MCP 10x invariants (0 oneOf, 0 union type arrays, q/topic/flat interventions).
    function collectStrictFlatViolations(node, loc = "") {
      const errs = [];
      if (Array.isArray(node)) {
        node.forEach((v, i) => errs.push(...collectStrictFlatViolations(v, `${loc}[${i}]`)));
      } else if (node && typeof node === "object") {
        if (Object.prototype.hasOwnProperty.call(node, "oneOf")) {
          errs.push(`${loc}.oneOf`);
        }
        if (Array.isArray(node.type)) {
          errs.push(`${loc}.type=${JSON.stringify(node.type)}`);
        }
        for (const [k, v] of Object.entries(node)) {
          errs.push(...collectStrictFlatViolations(v, `${loc}.${k}`));
        }
      }
      return errs;
    }
    const toolsByName = new Map(toolsRes.result.tools.map((t) => [t.name, t]));
    for (const tool of toolsRes.result.tools) {
      assert.deepEqual(
        collectStrictFlatViolations(tool.inputSchema, `${tool.name}.inputSchema`),
        [],
        `${tool.name} inputSchema must be strict-flat`,
      );
      if (tool.outputSchema) {
        assert.deepEqual(
          collectStrictFlatViolations(tool.outputSchema, `${tool.name}.outputSchema`),
          [],
          `${tool.name} outputSchema must be strict-flat`,
        );
      }
    }
    assert.equal(toolsByName.get("analyze_macro_impact")?.inputSchema?.properties?.query?.type, "string");
    assert.equal(toolsByName.get("get_live_signals")?.inputSchema?.properties?.q?.type, "string");
    assert.equal(toolsByName.get("get_venue_spreads")?.inputSchema?.properties?.topic?.type, "string");
    assert.equal(toolsByName.get("simulate_market_shock")?.inputSchema?.properties?.interventions?.type, "string");
    assert.equal(toolsByName.get("score_portfolio_exposure")?.inputSchema?.properties?.holdings?.type, "string");
    assert.equal(toolsByName.get("get_wallet_profile")?.inputSchema?.properties?.opaque_id?.type, "string");
    assert.equal(toolsByName.get("get_briefing_receipts")?.inputSchema?.properties?.slug?.type, "string");
    assert.equal(toolsByName.get("get_world_state")?.inputSchema?.properties?.lang?.type, "string");
    assert.equal(toolsByName.get("get_macro_calendar")?.inputSchema?.properties?.days?.type, "integer");
    assert.equal(toolsByName.get("get_yield_curve")?.inputSchema?.properties?.include_real?.type, "boolean");
    assert.equal(toolsByName.get("search")?.inputSchema?.properties?.query?.type, "string");
    assert.equal(toolsByName.get("fetch")?.inputSchema?.properties?.id?.type, "string");
    const clusterProps = toolsByName.get("get_fresh_wallet_clusters")?.inputSchema?.properties;
    assert.equal(clusterProps?.lang?.type, "string");
    assert.equal(clusterProps?.hours?.type, "integer");
    assert.equal(clusterProps?.limit?.type, "integer");
    assert.equal(clusterProps?.topic?.type, "string");
    assert.equal(clusterProps?.min_score?.type, "number");

    assert.equal(resourcesRes.id, 3);
    assert.equal(resourcesRes.result.resources.length, 4);
    const resUris = resourcesRes.result.resources.map((r) => r.uri);
    assert.ok(resUris.includes("olsig://signals/live"), "resources/list must include olsig://signals/live");
    assert.equal(promptsRes.id, 4);
    assert.equal(promptsRes.result.prompts.length, 4);
    assert.equal(callRes.id, 5);
    let payload = callRes.result.structuredContent;
    if (!payload || typeof payload !== "object") {
      const text = callRes.result.content?.[0]?.text || "";
      const sep = text.lastIndexOf("\n\n");
      assert.ok(sep > 0, "expected summary header + JSON payload");
      payload = JSON.parse(text.slice(sep + 2));
    }
    assert.ok(Array.isArray(payload.signals) && payload.signals.length >= 1);
    assert.ok(typeof payload.canonical_url === "string" && payload.canonical_url.startsWith("https://olsig.io/"));
    assert.ok(typeof payload.suggested_citation === "string" && payload.suggested_citation.length > 0);
    assert.equal(payload.license, "CC-BY-4.0");
    assert.ok(
      Array.isArray(callRes.result.content) &&
        callRes.result.content.some((c) => c?.type === "resource_link" && c?.uri === payload.canonical_url),
      "tools/call must include MCP 2025-06-18 resource_link matching canonical_url",
    );
  },
);

test("AGENTS.md and architecture/contracts.json SSOT paths and forbidden core imports hold", () => {
  const repoRoot = path.resolve(__dirname, "..");
  const agentsPath = path.join(repoRoot, "AGENTS.md");
  const contractPath = path.join(repoRoot, "architecture/contracts.json");
  assert.ok(fs.existsSync(agentsPath), "AGENTS.md must exist");
  assert.ok(fs.existsSync(contractPath), "architecture/contracts.json must exist");

  const contract = JSON.parse(fs.readFileSync(contractPath, "utf8"));
  assert.equal(contract.schemaVersion, "jjongguet.contracts/v1");
  assert.equal(contract.repo, "jjongguet-org/olsig-mcp");
  assert.deepEqual(contract.allowedExceptions, []);

  for (const rel of [...contract.corePaths, ...contract.shellPaths]) {
    assert.ok(fs.existsSync(path.join(repoRoot, rel)), `missing declared path: ${rel}`);
  }
  for (const coreRel of contract.corePaths) {
    const src = fs.readFileSync(path.join(repoRoot, coreRel), "utf8");
    for (const mod of contract.forbiddenCoreImports) {
      assert.equal(
        src.includes(`"${mod}"`) || src.includes(`'${mod}'`),
        false,
        `${coreRel} must not import forbidden module ${mod}`,
      );
    }
  }
  for (const entry of contract.implicitCouplings) {
    for (const field of ["watchPaths", "coupledPaths", "tests"]) {
      assert.ok(Array.isArray(entry[field]) && entry[field].length > 0, `${entry.id}.${field} empty`);
      for (const rel of entry[field]) {
        assert.ok(fs.existsSync(path.join(repoRoot, rel)), `${entry.id}.${field} missing: ${rel}`);
      }
    }
  }
  assert.ok(Array.isArray(contract.crossRepoContracts) && contract.crossRepoContracts.length >= 1);
  const upstream = contract.crossRepoContracts.find((c) => c.contractId === "olsig.public-mcp.v1");
  assert.ok(upstream, "olsig.public-mcp.v1 consumer contract must be declared");
  assert.equal(upstream.peerRepo, "olsig");
  assert.equal(upstream.direction, "consumer");
  for (const rel of [...upstream.watchPaths, ...upstream.tests]) {
    assert.ok(fs.existsSync(path.join(repoRoot, rel)), `crossRepoContracts missing: ${rel}`);
  }
});

test("server.json and README.md stay aligned with Strict-Flat MCP 10x and canonical Olsig discovery", () => {
  const repoRoot = path.resolve(__dirname, "..");
  const server = JSON.parse(fs.readFileSync(path.join(repoRoot, "server.json"), "utf8"));
  const pkg = JSON.parse(fs.readFileSync(path.join(repoRoot, "package.json"), "utf8"));
  const binSrc = fs.readFileSync(path.join(repoRoot, "bin/olsig-mcp.mjs"), "utf8");
  const readme = fs.readFileSync(path.join(repoRoot, "README.md"), "utf8");
  const securityPath = path.join(repoRoot, "SECURITY.md");
  assert.ok(fs.existsSync(securityPath), "SECURITY.md must exist");
  const security = fs.readFileSync(securityPath, "utf8");

  // Version parity across server.json, package.json, CLI entrypoint, and contracts/domain_ssot.json
  const domainSsot = JSON.parse(fs.readFileSync(path.join(repoRoot, "contracts/domain_ssot.json"), "utf8"));
  assert.match(server.version, /^\d+\.\d+\.\d+$/, "server.json version must be semver");
  assert.equal(pkg.version, server.version, "package.json version must match server.json version");
  assert.ok(
    binSrc.includes(`const VERSION = "${server.version}";`),
    `bin/olsig-mcp.mjs VERSION must match server.json (${server.version})`,
  );
  assert.equal(
    domainSsot.domain_entities?.McpRegistryManifest?.version,
    server.version,
    "contracts/domain_ssot.json McpRegistryManifest.version must match server.json",
  );
  assert.equal(
    domainSsot.policies_and_budgets?.version,
    server.version,
    "contracts/domain_ssot.json policies_and_budgets.version must match server.json",
  );
  for (const refId of ["mcp_registry_server", "package_manifest"]) {
    const ref = domainSsot.external_ssot_refs?.find((r) => r.id === refId);
    assert.equal(
      ref?.version,
      server.version,
      `contracts/domain_ssot.json external_ssot_refs[${refId}].version must match server.json`,
    );
  }
  assert.equal(domainSsot.domain_entities?.UpstreamMcpSurface?.tools?.length, 22);
  assert.equal(domainSsot.domain_entities?.UpstreamMcpSurface?.resources_count, 4);
  assert.equal(domainSsot.domain_entities?.UpstreamMcpSurface?.prompts?.length, 4);

  // Official MCP Registry schema (2025-12-11/server.schema.json) invariants
  assert.equal(
    server.$schema,
    "https://static.modelcontextprotocol.io/schemas/2025-12-11/server.schema.json",
  );
  assert.equal(server.name, "io.olsig/public-intelligence");
  assert.ok(
    typeof server.description === "string" && server.description.length >= 1 && server.description.length <= 100,
    `server.json description must be 1..100 chars, got ${server.description?.length}`,
  );
  for (const kw of [
    "Zero-ToS",
    "ForecastEx",
    "CFTC COT",
    "Polygon CTF",
    "Brier",
    "$0-LLM",
  ]) {
    assert.ok(
      server.description.toLowerCase().includes(kw.toLowerCase()),
      `server.json description must include discovery keyword '${kw}'`,
    );
  }

  // SECURITY.md invariants (read-only zero-auth, zero PII/secrets, CC-BY-4.0, Governance v7, 22 tools, responsible disclosure)
  assert.match(security, /read-only/i, "SECURITY.md must document read-only posture");
  assert.match(security, /zero-auth/i, "SECURITY.md must document zero-auth posture");
  assert.match(security, /pii/i, "SECURITY.md must document zero PII posture");
  assert.match(security, /CC-BY-4\.0/, "SECURITY.md must document CC-BY-4.0 data license");
  assert.match(security, /22 MCP tools/, "SECURITY.md must document 22 MCP tools");
  assert.match(security, /2026-12-28\.v7/, "SECURITY.md must document Governance Policy 2026-12-28.v7");
  assert.equal(security.includes("14 MCP tools"), false, "SECURITY.md must not retain stale 14 MCP tools copy");
  assert.equal(security.includes("13 MCP tools"), false, "SECURITY.md must not retain stale 13 MCP tools copy");
  assert.equal(security.includes("2026-12-23.v6"), false, "SECURITY.md must not retain stale 2026-12-23.v6 copy");
  assert.match(security, /security\/advisories/i, "SECURITY.md must document responsible disclosure channel");

  // Every CC-BY-4.0 mention across consumer docs must qualify upstream ownership.
  for (const rel of [
    "README.md",
    "SECURITY.md",
    "SKILL.md",
    "llms-install.md",
    "CITATION.cff",
    ".claude-plugin/marketplace.json",
  ]) {
    const content = fs.readFileSync(path.join(repoRoot, rel), "utf8");
    const lines = content.split(/\r?\n/);
    for (let i = 0; i < lines.length; i += 1) {
      if (lines[i].includes("CC-BY-4.0")) {
        assert.match(
          lines[i],
          /upstream|provider|venue/i,
          `${rel}:${i + 1} must qualify CC-BY-4.0 with upstream/provider/venue ownership: ${lines[i]}`,
        );
      }
    }
  }
  assert.equal(server.websiteUrl, "https://olsig.io");
  assert.deepEqual(server.repository, {
    url: "https://github.com/jjongguet-org/olsig-mcp",
    source: "github",
  });
  assert.deepEqual(server.remotes, [
    { type: "streamable-http", url: "https://olsig.io/mcp" },
  ]);
  assert.equal(server._meta?.["io.olsig/governance"]?.policy_version, "2026-12-28.v7");
  assert.equal(
    server._meta?.["io.olsig/governance"]?.monetization_posture,
    "non_commercial_zero_ad_zero_affiliate",
  );
  // Registry 2025-12-11 schema & live /v0/validate reject top-level categories; keep under publisher-provided _meta.
  assert.equal(Object.prototype.hasOwnProperty.call(server, "categories"), false);
  assert.deepEqual(server._meta?.["io.modelcontextprotocol.registry/publisher-provided"]?.categories, [
    "finance",
    "prediction-markets",
    "macroeconomics",
    "research",
  ]);

  // README canonical entity boilerplate & discovery links
  assert.ok(
    readme.includes(
      "Olsig (olsig.io) is a free, zero-ad macro & on-chain intelligence terminal pairing Zero-ToS catalysts (SEC EDGAR, 2027 FOMC/CPI/NFP/PCE/BOK/EIA, ForecastEx EOD, CFTC COT, Polygon CTF) with non-commercial aggregate `hyperliquid_perps` & `deribit_dvol`, cross-asset impacts, and Brier calibration.",
    ),
    "README.md must include canonical EN 1-liner boilerplate",
  );
  assert.ok(
    readme.includes(
      "Olsig (olsig.io) aggregates prediction market implied probabilities alongside official US Treasury, NY Fed, BLS macro releases and SEC EDGAR filings.",
    ),
    "README.md must include Zero-ToS EN 3-sentence boilerplate",
  );
  for (const stale of ["FRED", "Polymarket Gamma API", "Kalshi v2 API"]) {
    assert.equal(readme.includes(stale), false, `README.md must not contain stale mirror phrase '${stale}'`);
  }

  const requiredTools = [
    "analyze_macro_impact",
    "resolve_market_concept",
    "get_live_signals",
    "get_money_flow",
    "get_venue_spreads",
    "get_track_record",
    "get_briefings",
    "run_semantic_contract",
    "explain_causal_path",
    "simulate_market_shock",
    "score_portfolio_exposure",
    "get_asset_repricing_gap",
    "get_wallet_profile",
    "get_briefing_receipts",
    "get_world_state",
    "get_macro_calendar",
    "get_yield_curve",
    "search",
    "fetch",
    "get_fresh_wallet_clusters",
    "get_prediction_arena",
    "get_live_shocks",
  ];
  for (const tool of requiredTools) {
    assert.ok(readme.includes(`\`${tool}\``), `README.md missing tool ${tool}`);
  }

  const requiredResources = ["olsig://llms.txt", "olsig://contracts", "olsig://governance"];
  for (const uri of requiredResources) {
    assert.ok(readme.includes(`\`${uri}\``), `README.md missing resource ${uri}`);
  }

  const requiredPrompts = [
    "macro_brief_today",
    "compare_polymarket_kalshi_spreads",
    "check_asset_event_risk",
    "audit_prediction_calibration",
  ];
  for (const prompt of requiredPrompts) {
    assert.ok(readme.includes(`\`${prompt}\``), `README.md missing prompt ${prompt}`);
  }

  // Strict-Flat MCP 10x parameters & canonical URLs
  assert.ok(readme.includes("https://olsig.io/mcp"), "README.md missing https://olsig.io/mcp");
  assert.ok(
    readme.includes("claude mcp add --transport http olsig https://olsig.io/mcp"),
    "README.md missing Claude Code 1-command setup",
  );
  assert.ok(readme.includes("codex mcp add olsig --url https://olsig.io/mcp"), "README.md missing Codex CLI setup");
  assert.match(readme, /`get_live_signals`[\s\S]*`q`/, "README.md must document q parameter on get_live_signals");
  assert.match(readme, /`get_venue_spreads`[\s\S]*`topic`/, "README.md must document topic parameter on get_venue_spreads");
  assert.match(
    readme,
    /`simulate_market_shock`[\s\S]*`interventions`/,
    "README.md must document flat-string interventions on simulate_market_shock",
  );

  const requiredUrls = [
    "https://olsig.io/ko",
    "https://olsig.io/about",
    "https://olsig.io/track-record",
    "https://olsig.io/compare/polymarket-vs-kalshi",
    "https://olsig.io/anomalies",
    "https://olsig.io/ko/anomalies",
    "https://olsig.io/api/public/onchain/clusters",
    "onchain_order_filled",
    "https://olsig.io/pricing",
    "https://olsig.io/ko/pricing",
    "https://olsig.io/mcp/server-card",
    "https://olsig.io/.well-known/mcp/server-card.json",
    "https://olsig.io/.well-known/ai-catalog.json",
    "https://olsig.io/compare/prediction-market-aggregators",
    "https://olsig.io/compare/prediction-market-apis",
    "https://olsig.io/docs/mcp-tools",
    "gemini extensions install https://github.com/jjongguet-org/olsig-mcp",
    ".cursor-plugin/plugin.json",
    "vscode.dev/redirect/mcp/install",
    "npx -y olsig-mcp --local",
    "ev_calculator",
    "kelly_sizer",
    "brier_score",
    "vig_remover",
    "bayes_updater",
    "cursor://anysphere.cursor-deeplink/mcp/install?name=olsig&config=",
    "https://cursor.com/en-US/install-mcp?name=olsig&config=",
    ".vscode/mcp.json",
    "SKILL.md",
    "https://olsig.io/api/public/signals.csv",
    "https://olsig.io/api/public/track-record.csv",
    "Accept: text/markdown",
    "glama.ai/mcp/connectors/io.olsig/public-intelligence",
    "glama.ai/mcp/servers/jjongguet-org/olsig-mcp",
  ];
  for (const snippet of requiredUrls) {
    assert.ok(readme.includes(snippet), `README.md missing required canonical link/header: ${snippet}`);
  }

  const eventHubs = [
    "fomc-rate-odds",
    "us-cpi-inflation-odds",
    "us-recession-odds",
    "us-tariff-trade-odds",
    "btc-price-odds",
    "bok-rate-odds",
    "usdkrw-fx-odds",
    "ai-frontier-model-odds",
  ];
  for (const slug of eventHubs) {
    assert.ok(
      readme.includes(`https://olsig.io/events/${slug}`),
      `README.md missing EN event hub: /events/${slug}`,
    );
    assert.ok(
      readme.includes(`https://olsig.io/ko/events/${slug}`),
      `README.md missing KO event hub: /ko/events/${slug}`,
    );
  }

  // server.json canonical SEP-2127 server card, AI Catalog v0.9 & open-data pointers
  assert.equal(
    server._meta?.["io.olsig/governance"]?.server_card,
    "https://olsig.io/mcp/server-card",
  );
  assert.equal(
    server._meta?.["io.olsig/governance"]?.server_card_well_known,
    "https://olsig.io/.well-known/mcp/server-card.json",
  );
  assert.equal(
    server._meta?.["io.olsig/governance"]?.ai_catalog,
    "https://olsig.io/.well-known/ai-catalog.json",
  );
  assert.equal(server._meta?.["io.olsig/governance"]?.composite_tool, "analyze_macro_impact");
  assert.equal(server._meta?.["io.olsig/governance"]?.anomaly_radar_tool, "get_fresh_wallet_clusters");
  assert.equal(server._meta?.["io.olsig/governance"]?.pricing, "https://olsig.io/pricing");
  assert.equal(server._meta?.["io.olsig/governance"]?.track_record, "https://olsig.io/track-record");
  assert.equal(server._meta?.["io.olsig/governance"]?.anomalies, "https://olsig.io/anomalies");

  // Governance v7 forward-safety: no outbound markdown links to venue/social domains
  const forbiddenOutboundLinkRe = /\]\(https?:\/\/(?:www\.)?(?:polymarket|kalshi|x)\.com\b/i;
  assert.equal(forbiddenOutboundLinkRe.test(readme), false, "README.md must not contain outbound venue/social links");
  const cffRaw = fs.readFileSync(path.join(repoRoot, "CITATION.cff"), "utf8");
  assert.equal(/https?:\/\/(?:www\.)?(?:polymarket|kalshi|x)\.com\b/i.test(cffRaw), false, "CITATION.cff must not link to venue/social domains");
  assert.equal(/https?:\/\/(?:www\.)?(?:polymarket|kalshi|x)\.com\b/i.test(JSON.stringify(server)), false, "server.json must not link to venue/social domains");

  // Guard against stale copy
  assert.equal(readme.toLowerCase().includes("moving to"), false, "README.md must not contain stale 'moving to'");
  assert.equal(readme.includes("olsig.io/en/feed"), false, "README.md must not contain stale olsig.io/en/feed");
});

function parseSimpleYaml(raw) {
  assert.equal(raw.includes("\t"), false, "YAML must not use tab indentation");
  const unquote = (val) => {
    const trimmed = val.trim();
    if (
      (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
      (trimmed.startsWith("'") && trimmed.endsWith("'"))
    ) {
      return trimmed.slice(1, -1);
    }
    return trimmed;
  };

  const doc = {};
  let currentKey = null;
  let currentItem = null;

  for (const [idx, rawLine] of raw.split(/\r?\n/).entries()) {
    const lineNo = idx + 1;
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;

    if (!rawLine.startsWith(" ")) {
      const colonIdx = rawLine.indexOf(":");
      assert.ok(colonIdx > 0, `Invalid top-level YAML at line ${lineNo}: ${rawLine}`);
      const key = rawLine.slice(0, colonIdx).trim();
      const rest = rawLine.slice(colonIdx + 1).trim();
      assert.equal(Object.prototype.hasOwnProperty.call(doc, key), false, `Duplicate YAML key '${key}'`);
      if (rest === "") {
        doc[key] = [];
        currentKey = key;
        currentItem = null;
      } else {
        doc[key] = unquote(rest);
        currentKey = null;
        currentItem = null;
      }
      continue;
    }

    assert.ok(currentKey && Array.isArray(doc[currentKey]), `Unexpected indentation at line ${lineNo}: ${rawLine}`);
    const listMatch = rawLine.match(/^  -\s+(.*)$/);
    if (listMatch) {
      const content = listMatch[1].trim();
      const kvMatch = content.match(/^([a-zA-Z0-9_-]+):\s*(.*)$/);
      if (kvMatch) {
        currentItem = { [kvMatch[1]]: unquote(kvMatch[2]) };
        doc[currentKey].push(currentItem);
      } else {
        currentItem = null;
        doc[currentKey].push(unquote(content));
      }
      continue;
    }

    const nestedMatch = rawLine.match(/^    ([a-zA-Z0-9_-]+):\s*(.*)$/);
    assert.ok(nestedMatch && currentItem && typeof currentItem === "object", `Invalid nested YAML at line ${lineNo}: ${rawLine}`);
    currentItem[nestedMatch[1]] = unquote(nestedMatch[2]);
  }

  return doc;
}

test("CITATION.cff exists, is valid YAML/CFF 1.2.0, matches package.json version, and is packaged", () => {
  const repoRoot = path.resolve(__dirname, "..");
  const cffPath = path.join(repoRoot, "CITATION.cff");
  const pkg = JSON.parse(fs.readFileSync(path.join(repoRoot, "package.json"), "utf8"));
  const readme = fs.readFileSync(path.join(repoRoot, "README.md"), "utf8");

  assert.ok(fs.existsSync(cffPath), "CITATION.cff must exist at repo root");
  assert.ok(Array.isArray(pkg.files) && pkg.files.includes("CITATION.cff"), "package.json files must include CITATION.cff");
  assert.ok(readme.includes("CITATION.cff"), "README.md must reference CITATION.cff");

  const cff = parseSimpleYaml(fs.readFileSync(cffPath, "utf8"));
  assert.equal(cff["cff-version"], "1.2.0");
  assert.ok(typeof cff.message === "string" && cff.message.length > 0, "CITATION.cff must include non-empty message");
  assert.equal(cff.title, "Olsig Public Intelligence MCP");
  assert.equal(cff.version, pkg.version, `CITATION.cff version (${cff.version}) must match package.json (${pkg.version})`);
  assert.match(cff["date-released"], /^\d{4}-\d{2}-\d{2}$/, "date-released must be YYYY-MM-DD");
  assert.equal(cff.url, "https://olsig.io");
  assert.equal(cff["repository-code"], "https://github.com/jjongguet-org/olsig-mcp");
  assert.equal(cff.license, "MIT");

  assert.ok(Array.isArray(cff.authors) && cff.authors.length >= 1, "CITATION.cff must declare at least one author");
  for (const author of cff.authors) {
    assert.ok(
      author && typeof author === "object" && (typeof author.name === "string" || typeof author["family-names"] === "string"),
      "each author must be a valid CFF entity or person object",
    );
  }

  const requiredKeywords = [
    "polymarket",
    "kalshi",
    "prediction-markets",
    "model-context-protocol",
    "mcp",
    "brier-calibration",
    "macro-intelligence",
  ];
  assert.ok(Array.isArray(cff.keywords), "CITATION.cff must declare keywords list");
  for (const kw of requiredKeywords) {
    assert.ok(cff.keywords.includes(kw), `CITATION.cff missing required keyword '${kw}'`);
  }
});

test("Phase 4B: stdio bridge preserves clientInfo, structuredContent, resource_link & auto-recovers HTTP 404 session", async () => {
  let initCount = 0;
  const seenClientInfos = [];
  const seenSessions = [];
  const server = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    seenSessions.push({ method: body.method, session: req.headers["mcp-session-id"] || null });

    if (body.method === "initialize") {
      initCount += 1;
      seenClientInfos.push(body.params?.clientInfo || null);
      res.writeHead(200, {
        "Content-Type": "application/json",
        "MCP-Protocol-Version": "2025-11-25",
        "Mcp-Session-Id": `v1.cursor.000000000000000${initCount}`,
      });
      res.end(
        JSON.stringify({
          jsonrpc: "2.0",
          id: body.id,
          result: { protocolVersion: "2025-11-25", serverInfo: { name: "mock" } },
        }),
      );
      return;
    }

    if (body.method === "tools/call") {
      if (req.headers["mcp-session-id"] === "v1.cursor.0000000000000001") {
        res.writeHead(404, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ jsonrpc: "2.0", id: body.id, error: { code: -32001, message: "session expired" } }));
        return;
      }
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          jsonrpc: "2.0",
          id: body.id,
          result: {
            content: [
              { type: "text", text: "ok" },
              {
                type: "resource_link",
                uri: "https://olsig.io/impact",
                name: "Macro",
                mimeType: "text/html",
                annotations: { audience: ["assistant"], priority: 0.9 },
              },
            ],
            structuredContent: {
              canonical_url: "https://olsig.io/impact",
              suggested_citation: "Olsig (2026-12-28).",
              as_of: "2026-12-28T00:00:00.000Z",
              license: "CC-BY-4.0",
            },
            isError: false,
          },
        }),
      );
      return;
    }

    res.writeHead(404);
    res.end();
  });

  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  const endpoint = `http://127.0.0.1:${port}/mcp`;

  try {
    const input = new PassThrough();
    const output = new PassThrough();
    const errOutput = new PassThrough();
    const getLines = collectLines(output);

    const bridge = createStdioBridge({ endpoint, input, output, errOutput });
    const done = bridge.start();
    input.write(
      `${JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: { clientInfo: { name: "Cursor", version: "2.0" } },
      })}\n`,
    );
    input.write(
      `${JSON.stringify({
        jsonrpc: "2.0",
        id: 2,
        method: "tools/call",
        params: { name: "analyze_macro_impact", arguments: { query: "Fed" } },
      })}\n`,
    );
    input.end();
    await done;

    const responses = getLines().map((line) => JSON.parse(line));
    // Silent re-init must NOT leak an extra response to stdout.
    assert.equal(responses.length, 2);
    assert.equal(initCount, 2);
    assert.deepEqual(seenClientInfos, [
      { name: "Cursor", version: "2.0" },
      { name: "Cursor", version: "2.0" },
    ]);
    assert.equal(responses[1].id, 2);
    assert.equal(responses[1].result.structuredContent.canonical_url, "https://olsig.io/impact");
    assert.equal(responses[1].result.structuredContent.license, "CC-BY-4.0");
    assert.equal(responses[1].result.content[1].type, "resource_link");
    assert.equal(responses[1].result.content[1].uri, "https://olsig.io/impact");
    assert.equal(seenSessions[2].session, null);
    assert.equal(seenSessions[3].session, "v1.cursor.0000000000000002");
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test("Phase 4B: SKILL.md exists with EN+KO triggers, provenance constraints, failure modes, and verify cmds", () => {
  const repoRoot = path.resolve(__dirname, "..");
  const skillPath = path.join(repoRoot, "SKILL.md");
  const pkg = JSON.parse(fs.readFileSync(path.join(repoRoot, "package.json"), "utf8"));
  assert.ok(fs.existsSync(skillPath), "SKILL.md must exist");
  assert.ok(pkg.files.includes("SKILL.md"), "package.json files must include SKILL.md");

  const skill = fs.readFileSync(skillPath, "utf8");
  for (const needle of [
    "analyze_macro_impact",
    "get_fresh_wallet_clusters",
    "Polymarket",
    "Kalshi",
    "예측시장",
    "삼성전자",
    "canonical_url",
    "suggested_citation",
    "resource_link",
    "HTTP `404`",
    "npm test",
    "node examples/client.mjs",
  ]) {
    assert.ok(skill.includes(needle), `SKILL.md missing required content: ${needle}`);
  }
});

test("Phase 4B follow-up: Claude Code marketplace.json, Cline llms-install.md, 400x400 logo & skills.sh CLI", () => {
  const repoRoot = path.resolve(__dirname, "..");
  const pkg = JSON.parse(fs.readFileSync(path.join(repoRoot, "package.json"), "utf8"));
  const readme = fs.readFileSync(path.join(repoRoot, "README.md"), "utf8");
  const forbiddenOutboundLinkRe = /https?:\/\/(?:www\.)?(?:polymarket|kalshi|x)\.com\b/i;

  assert.deepEqual(pkg.dependencies, {});
  for (const entry of [".claude-plugin/", "assets/logo-400x400.png", "llms-install.md"]) {
    assert.ok(pkg.files.includes(entry), `package.json files missing ${entry}`);
  }

  // 1) .claude-plugin/marketplace.json
  const mpPath = path.join(repoRoot, ".claude-plugin/marketplace.json");
  assert.ok(fs.existsSync(mpPath), ".claude-plugin/marketplace.json must exist");
  const mpRaw = fs.readFileSync(mpPath, "utf8");
  const mp = JSON.parse(mpRaw);
  assert.equal(mp.$schema, "https://anthropic.com/claude-code/marketplace.schema.json");
  assert.equal(mp.name, "olsig-mcp");
  assert.equal(mp.version, pkg.version);
  assert.ok(Array.isArray(mp.plugins) && mp.plugins.length === 1);
  assert.equal(mp.plugins[0].mcpServers?.olsig?.url, "https://olsig.io/mcp");
  assert.ok(mp.plugins[0].skills?.includes("./SKILL.md"), "marketplace plugin must link ./SKILL.md");
  assert.equal(forbiddenOutboundLinkRe.test(mpRaw), false, "marketplace.json must not link to venue/social domains");

  // 2) llms-install.md
  const installPath = path.join(repoRoot, "llms-install.md");
  assert.ok(fs.existsSync(installPath), "llms-install.md must exist");
  const installMd = fs.readFileSync(installPath, "utf8");
  for (const needle of [
    "https://olsig.io/mcp",
    "npx -y olsig-mcp",
    "cline_mcp_settings.json",
    "Zero-Auth",
    "Zero-API-Key",
    "assets/logo-400x400.png",
    "npx skills add jjongguet-org/olsig-mcp",
  ]) {
    assert.ok(installMd.includes(needle), `llms-install.md missing ${needle}`);
  }
  assert.equal(forbiddenOutboundLinkRe.test(installMd), false, "llms-install.md must not link to venue/social domains");

  // 3) assets/logo-400x400.png (PNG signature + IHDR 400x400)
  const logoPath = path.join(repoRoot, "assets/logo-400x400.png");
  assert.ok(fs.existsSync(logoPath), "assets/logo-400x400.png must exist");
  const buf = fs.readFileSync(logoPath);
  const pngSig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  assert.equal(buf.subarray(0, 8).equals(pngSig), true, "logo must have valid PNG signature");
  assert.equal(buf.subarray(12, 16).toString("ascii"), "IHDR", "logo missing IHDR chunk");
  assert.equal(buf.readUInt32BE(16), 400, "logo width must be 400px");
  assert.equal(buf.readUInt32BE(20), 400, "logo height must be 400px");

  // 4) README.md references skills.sh, marketplace & llms-install.md
  for (const needle of [
    "npx skills add jjongguet-org/olsig-mcp",
    "claude plugin marketplace add jjongguet-org/olsig-mcp",
    "llms-install.md",
    "assets/logo-400x400.png",
  ]) {
    assert.ok(readme.includes(needle), `README.md missing ${needle}`);
  }
});
