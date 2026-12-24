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
          clientInfo: { name: "olsig-mcp-stdio-test", version: "1.0.0" },
        },
      },
      { jsonrpc: "2.0", method: "notifications/initialized" },
      { jsonrpc: "2.0", id: 2, method: "tools/list", params: {} },
      { jsonrpc: "2.0", id: 3, method: "resources/list", params: {} },
      {
        jsonrpc: "2.0",
        id: 4,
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
    assert.equal(lines.length, 4, `expected 4 JSON-RPC responses (0 for notification), got ${lines.length}`);

    const [initRes, toolsRes, resourcesRes, callRes] = lines.map((l) => JSON.parse(l));
    assert.equal(initRes.id, 1);
    assert.equal(initRes.result.serverInfo.name, "olsig-public-mcp");
    assert.equal(toolsRes.id, 2);
    assert.equal(toolsRes.result.tools.length, 9);
    assert.equal(resourcesRes.id, 3);
    assert.equal(resourcesRes.result.resources.length, 3);
    assert.equal(callRes.id, 4);
    const text = callRes.result.content?.[0]?.text || "";
    const sep = text.indexOf("\n\n");
    assert.ok(sep > 0, "expected summary header + JSON payload");
    const payload = JSON.parse(text.slice(sep + 2));
    assert.ok(Array.isArray(payload.signals) && payload.signals.length >= 1);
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
