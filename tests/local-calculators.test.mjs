import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { PassThrough } from "node:stream";
import test from "node:test";
import { fileURLToPath } from "node:url";

import {
  LOCAL_TOOLS,
  bayesUpdater,
  brierScore,
  callLocalTool,
  createLocalStdioServer,
  evCalculator,
  handleLocalRpcRequest,
  kellySizer,
  vigRemover,
} from "../src/local-calculators.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");
const BIN_PATH = path.join(REPO_ROOT, "bin/olsig-mcp.mjs");

function approx(actual, expected, tol = 1e-6, label = "") {
  assert.ok(
    Math.abs(actual - expected) <= tol,
    `${label ? `${label}: ` : ""}expected ${actual} to be within ${tol} of ${expected}`,
  );
}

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

test("LOCAL_TOOLS declares exactly 5 strict-flat read-only calculators with zero network imports", () => {
  const names = LOCAL_TOOLS.map((t) => t.name);
  assert.deepEqual(names, [
    "ev_calculator",
    "kelly_sizer",
    "brier_score",
    "vig_remover",
    "bayes_updater",
  ]);
  for (const tool of LOCAL_TOOLS) {
    assert.deepEqual(collectStrictFlatViolations(tool.inputSchema, `${tool.name}.inputSchema`), []);
    assert.deepEqual(collectStrictFlatViolations(tool.outputSchema, `${tool.name}.outputSchema`), []);
    assert.equal(tool.annotations?.readOnlyHint, true);
    assert.equal(tool.annotations?.destructiveHint, false);
    assert.equal(tool.annotations?.idempotentHint, true);
    assert.equal(tool.annotations?.openWorldHint, false);
  }
  const src = fs.readFileSync(path.join(REPO_ROOT, "src/local-calculators.mjs"), "utf8");
  for (const banned of [
    "node:http",
    "node:https",
    "node:net",
    "node:dns",
    "node:fs",
    "node:child_process",
    "globalThis.fetch",
  ]) {
    assert.equal(src.includes(banned), false, `local-calculators.mjs must not reference ${banned}`);
  }
  assert.equal(/\bfetch\s*\(/.test(src), false, "local-calculators.mjs must never call fetch()");
});

test("ev_calculator handles YES/NO sides, fees, negative EV, breakeven, and invalid inputs", () => {
  const yes = evCalculator({ model_prob: 0.6, market_price: 0.4, stake: 100 });
  assert.equal(yes.side, "yes");
  approx(yes.shares, 250);
  approx(yes.gross_win_profit, 150);
  approx(yes.net_win_profit, 150);
  approx(yes.expected_value, 50);
  approx(yes.ev_per_dollar, 0.5);
  approx(yes.edge_pp, 20, 1e-4);
  approx(yes.net_odds, 1.5);
  approx(yes.breakeven_prob, 0.4);
  assert.equal(yes.is_positive_ev, true);

  const yesFee = evCalculator({ model_prob: 0.6, market_price: 0.4, stake: 100, fee_rate: 0.1 });
  approx(yesFee.net_win_profit, 135);
  approx(yesFee.expected_value, 41);
  approx(yesFee.breakeven_prob, 1 / 2.35);

  const noSide = evCalculator({ model_prob: 0.3, market_price: 0.5, stake: 50, side: "no" });
  assert.equal(noSide.side, "no");
  approx(noSide.model_prob, 0.7);
  approx(noSide.market_price, 0.5);
  approx(noSide.expected_value, 20);
  assert.equal(noSide.is_positive_ev, true);

  const neg = evCalculator({ model_prob: 0.3, market_price: 0.5 });
  assert.equal(neg.is_positive_ev, false);
  assert.ok(neg.expected_value < 0);

  const zeroEv = evCalculator({ model_prob: 0.5, market_price: 0.5 });
  approx(zeroEv.expected_value, 0);
  assert.equal(zeroEv.is_positive_ev, false);

  // Scale-independent is_positive_ev & overflow / unknown-key checks
  const tinyStake = evCalculator({ model_prob: 0.9, market_price: 0.1, stake: 1e-13 });
  assert.equal(tinyStake.is_positive_ev, true);
  approx(tinyStake.ev_per_dollar, 8);
  assert.throws(() => evCalculator({ model_prob: 0.6, market_price: 0.01, stake: 1e307 }), RangeError);
  assert.throws(() => evCalculator({ model_prob: 0.6, market_price: 0.4, typo_fee_rate: 0.5 }), TypeError);

  assert.throws(() => evCalculator({ model_prob: 1.2, market_price: 0.5 }), RangeError);
  assert.throws(() => evCalculator({ model_prob: 0.5, market_price: 0 }), RangeError);
  assert.throws(() => evCalculator({ model_prob: 0.5, market_price: 1 }), RangeError);
  assert.throws(() => evCalculator({ model_prob: Number.NaN, market_price: 0.5 }), TypeError);
  assert.throws(() => evCalculator({ model_prob: 0.5, market_price: 0.5, stake: 0 }), RangeError);
  assert.throws(() => evCalculator({ model_prob: 0.5, market_price: 0.5, fee_rate: 1 }), RangeError);
  assert.throws(() => evCalculator({ model_prob: 0.5, market_price: 0.5, side: "maybe" }), RangeError);
});

test("kelly_sizer computes full/fractional Kelly, caps, fees, NO side, no_bet, and validation errors", () => {
  const half = kellySizer({ model_prob: 0.6, market_price: 0.4, bankroll: 1000, fraction: 0.5, max_fraction: 0.25 });
  // b = 1.5, full kelly = (1.5*0.6 - 0.4)/1.5 = 0.5/1.5 = 1/3, half = 1/6
  approx(half.full_kelly_fraction, 1 / 3);
  approx(half.fractional_kelly_fraction, 1 / 6);
  approx(half.capped_fraction, 1 / 6);
  assert.equal(half.was_capped, false);
  approx(half.recommended_stake, 1000 / 6, 1e-4);
  assert.equal(half.action, "size_position");

  const capped = kellySizer({ model_prob: 0.8, market_price: 0.2, bankroll: 2000, fraction: 1.0, max_fraction: 0.2 });
  assert.equal(capped.was_capped, true);
  approx(capped.capped_fraction, 0.2);
  approx(capped.recommended_stake, 400);

  const feeAdj = kellySizer({ model_prob: 0.6, market_price: 0.4, fee_rate: 0.1, fraction: 1, max_fraction: 1 });
  // b = 1.5 * 0.9 = 1.35, full = (1.35*0.6 - 0.4)/1.35 = 0.41/1.35
  approx(feeAdj.net_odds, 1.35);
  approx(feeAdj.full_kelly_fraction, 0.41 / 1.35);

  const noBet = kellySizer({ model_prob: 0.3, market_price: 0.5 });
  assert.equal(noBet.action, "no_bet");
  assert.equal(noBet.full_kelly_fraction, 0);
  assert.equal(noBet.recommended_stake, 0);
  assert.ok(noBet.raw_kelly_fraction < 0);

  const noSide = kellySizer({ model_prob: 0.25, market_price: 0.5, side: "no", fraction: 1, max_fraction: 1 });
  approx(noSide.full_kelly_fraction, 0.5);
  assert.equal(noSide.action, "size_position");

  // Regression: 0.01..0.99 zero-edge cent grid (incl. 0.03, 0.09, 0.11, 0.3, 0.77, 0.94) must return no_bet
  for (let cents = 1; cents <= 99; cents += 1) {
    const p = cents / 100;
    const z = kellySizer({ model_prob: p, market_price: p, fee_rate: 0 });
    assert.equal(z.action, "no_bet", `zero-edge p=${p} must return no_bet`);
    assert.equal(z.full_kelly_fraction, 0, `zero-edge p=${p} full_kelly_fraction must be 0`);
    assert.equal(z.recommended_stake, 0, `zero-edge p=${p} recommended_stake must be 0`);
  }
  assert.throws(() => kellySizer({ model_prob: 0.6, market_price: 0.4, extra: 1 }), TypeError);

  assert.throws(() => kellySizer({ model_prob: 0.6, market_price: 0.4, bankroll: -10 }), RangeError);
  assert.throws(() => kellySizer({ model_prob: 0.6, market_price: 0.4, fraction: 0 }), RangeError);
  assert.throws(() => kellySizer({ model_prob: 0.6, market_price: 0.4, max_fraction: 1.5 }), RangeError);
  assert.throws(() => kellySizer({ model_prob: 0.6, market_price: Number.POSITIVE_INFINITY }), TypeError);
});

test("brier_score computes score, skill vs coin/climatology, ECE, buckets, edge cases, and validation", () => {
  const perfect = brierScore({
    predictions: [
      { prob: 1, outcome: 1 },
      { prob: 0, outcome: 0 },
    ],
  });
  approx(perfect.brier_score, 0);
  approx(perfect.brier_skill_vs_coin, 1);
  approx(perfect.brier_skill_vs_climatology, 1);
  approx(perfect.ece, 0);
  assert.equal(perfect.buckets.length, 2);

  const worst = brierScore({
    predictions: [
      { prob: 1, outcome: 0 },
      { prob: 0, outcome: 1 },
    ],
  });
  approx(worst.brier_score, 1);
  approx(worst.brier_skill_vs_coin, -3);

  const constOutcome = brierScore({
    predictions: [
      { prob: 0.8, outcome: 1 },
      { prob: 0.9, outcome: 1 },
    ],
    num_buckets: 10,
  });
  approx(constOutcome.climatology_brier, 0);
  assert.equal(constOutcome.brier_skill_vs_climatology, 0);
  approx(constOutcome.brier_score, (0.04 + 0.01) / 2);
  approx(constOutcome.ece, 0.15);

  assert.throws(() => brierScore({ predictions: [] }), RangeError);
  assert.throws(() => brierScore({ predictions: [{ prob: 0.5, outcome: 2 }] }), RangeError);
  assert.throws(() => brierScore({ predictions: [{ prob: -0.1, outcome: 0 }] }), RangeError);
  assert.throws(() => brierScore({ predictions: [{ prob: 0.5, outcome: 1 }], num_buckets: 1 }), RangeError);
  assert.throws(() => brierScore({ predictions: [{ prob: 0.5, outcome: 1 }], num_buckets: 2.5 }), RangeError);
  assert.throws(() => brierScore({ predictions: ["bad"] }), TypeError);
});

test("vig_remover handles proportional, power, zero-vig, underround, custom labels, and validation", () => {
  const prop = vigRemover({ prices: [0.55, 0.5], labels: ["Yes", "No"] });
  assert.equal(prop.method, "proportional");
  approx(prop.raw_sum, 1.05);
  approx(prop.overround_pct, 5, 1e-4);
  approx(prop.fair_sum, 1.0);
  approx(prop.outcomes[0].fair_prob, 0.55 / 1.05);
  approx(prop.outcomes[1].fair_prob, 0.5 / 1.05);
  assert.equal(prop.outcomes[0].label, "Yes");
  approx(prop.outcomes[0].decimal_odds, 1.05 / 0.55, 1e-5);

  const pwr = vigRemover({ prices: [0.65, 0.4], method: "power" });
  assert.equal(pwr.method, "power");
  assert.ok(pwr.power_exponent > 1);
  approx(pwr.fair_sum, 1.0, 1e-7);
  // Power method trims longshot more proportionally than favorite.
  assert.ok(pwr.outcomes[1].fair_prob < 0.4 / 1.05);
  assert.ok(pwr.outcomes[0].fair_prob > 0.65 / 1.05);

  const fair = vigRemover({ prices: [0.6, 0.4], method: "power" });
  approx(fair.vig_pct, 0, 1e-6);
  approx(fair.power_exponent, 1, 1e-6);
  approx(fair.outcomes[0].fair_prob, 0.6);

  const under = vigRemover({ prices: [0.45, 0.45], method: "power" });
  assert.ok(under.power_exponent < 1);
  approx(under.fair_sum, 1.0, 1e-7);

  assert.throws(() => vigRemover({ prices: [0.5] }), RangeError);
  assert.throws(() => vigRemover({ prices: [0, 0.5] }), RangeError);
  assert.throws(() => vigRemover({ prices: [0.5, 1] }), RangeError);
  assert.throws(() => vigRemover({ prices: [0.5, 0.5], labels: ["only_one"] }), RangeError);
  assert.throws(() => vigRemover({ prices: [0.5, 0.5], method: "shin" }), RangeError);
  assert.throws(() => vigRemover({ prices: [0.99, 0.99, 0.00001], method: "power" }), RangeError);
  assert.throws(() => vigRemover({ prices: [0.5, 0.5], extra: true }), TypeError);
});

test("bayes_updater handles likelihood_ratio, likelihood pair, Cromwell's rule, and invalid inputs", () => {
  const byLr = bayesUpdater({ prior: 0.25, likelihood_ratio: 3 });
  assert.equal(byLr.mode, "likelihood_ratio");
  approx(byLr.prior_odds, 1 / 3);
  approx(byLr.posterior_odds, 1);
  approx(byLr.posterior, 0.5);
  approx(byLr.shift_pp, 25, 1e-4);
  approx(byLr.log_bayes_factor, Math.log(3));

  const byPair = bayesUpdater({ prior: 0.2, likelihood_true: 0.8, likelihood_false: 0.2 });
  assert.equal(byPair.mode, "likelihood_pair");
  approx(byPair.likelihood_ratio, 4);
  approx(byPair.posterior, 0.5);

  const unchanged = bayesUpdater({ prior: 0.4, likelihood_ratio: 1 });
  approx(unchanged.posterior, 0.4);
  approx(unchanged.log_bayes_factor, 0);

  assert.throws(() => bayesUpdater({ prior: 0, likelihood_ratio: 2 }), RangeError);
  assert.throws(() => bayesUpdater({ prior: 1, likelihood_ratio: 2 }), RangeError);
  assert.throws(() => bayesUpdater({ prior: 0.5 }), RangeError);
  assert.throws(
    () => bayesUpdater({ prior: 0.5, likelihood_ratio: 2, likelihood_true: 0.6, likelihood_false: 0.3 }),
    RangeError,
  );
  assert.throws(() => bayesUpdater({ prior: 0.5, likelihood_true: 0.6 }), RangeError);
  assert.throws(() => bayesUpdater({ prior: 0.5, likelihood_true: 0, likelihood_false: 0.5 }), RangeError);
  assert.throws(() => bayesUpdater({ prior: 0.5, likelihood_ratio: 0 }), RangeError);
  assert.throws(() => bayesUpdater({ prior: 0.99, likelihood_ratio: 1e308 }), RangeError);
  assert.throws(() => bayesUpdater({ prior: 0.5, likelihood_ratio: 2, extra: 1 }), TypeError);
});

test("createLocalStdioServer runs full MCP protocol with globalThis.fetch poisoned (zero network)", async () => {
  const origFetch = globalThis.fetch;
  let fetchCalls = 0;
  globalThis.fetch = async () => {
    fetchCalls += 1;
    throw new Error("NETWORK_FORBIDDEN_IN_LOCAL_MODE");
  };

  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "package.json"), "utf8"));
    const input = new PassThrough();
    const output = new PassThrough();
    const errOutput = new PassThrough();
    const getLines = collectLines(output);

    const server = createLocalStdioServer({ input, output, errOutput, version: pkg.version });
    const done = server.start();

    const oversized = JSON.stringify({ jsonrpc: "2.0", id: 99, method: "ping", pad: "a".repeat(70_000) });
    const msgs = [
      JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: { protocolVersion: "2025-11-25", clientInfo: { name: "test", version: "1.0" } },
      }),
      JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }),
      JSON.stringify({ jsonrpc: "2.0", id: 2, method: "ping" }),
      JSON.stringify({ jsonrpc: "2.0", id: 3, method: "tools/list", params: {} }),
      JSON.stringify({ jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "ev_calculator", arguments: { model_prob: 0.6, market_price: 0.4, stake: 100 } } }),
      JSON.stringify({ jsonrpc: "2.0", id: 5, method: "tools/call", params: { name: "kelly_sizer", arguments: { model_prob: 0.6, market_price: 0.4 } } }),
      JSON.stringify({ jsonrpc: "2.0", id: 6, method: "tools/call", params: { name: "brier_score", arguments: { predictions: [{ prob: 0.8, outcome: 1 }, { prob: 0.2, outcome: 0 }] } } }),
      JSON.stringify({ jsonrpc: "2.0", id: 7, method: "tools/call", params: { name: "vig_remover", arguments: { prices: [0.55, 0.5] } } }),
      JSON.stringify({ jsonrpc: "2.0", id: 8, method: "tools/call", params: { name: "bayes_updater", arguments: { prior: 0.25, likelihood_ratio: 3 } } }),
      JSON.stringify({ jsonrpc: "2.0", id: 9, method: "tools/call", params: { name: "ev_calculator", arguments: { model_prob: 2, market_price: 0.4 } } }),
      JSON.stringify({ jsonrpc: "2.0", id: 10, method: "tools/call", params: { name: "does_not_exist", arguments: {} } }),
      JSON.stringify({ jsonrpc: "2.0", id: 11, method: "unknown/method" }),
      "{malformed json",
      oversized,
    ];
    for (const m of msgs) input.write(`${m}\n`);
    input.end();

    await done;

    assert.equal(fetchCalls, 0, "--local mode must make zero fetch calls");
    const res = getLines().map((l) => JSON.parse(l));
    assert.equal(res.length, 13, "expected 13 responses (0 for notification)");
    assert.equal(res[0].result.serverInfo.name, "olsig-mcp-local");
    assert.equal(res[0].result.serverInfo.version, pkg.version);
    assert.deepEqual(res[1].result, {});
    assert.equal(res[2].result.tools.length, 5);
    assert.equal(res[3].result.structuredContent.expected_value, 50);
    assert.equal(res[4].result.structuredContent.action, "size_position");
    approx(res[5].result.structuredContent.brier_score, 0.04);
    approx(res[6].result.structuredContent.fair_sum, 1.0);
    approx(res[7].result.structuredContent.posterior, 0.5);
    assert.equal(res[8].result.isError, true);
    assert.match(res[8].result.content[0].text, /Validation error/);
    assert.equal(res[9].error.code, -32602);
    assert.equal(res[10].error.code, -32601);
    assert.equal(res[11].error.code, -32700);
    assert.equal(res[12].error.code, -32600);

    // Direct callLocalTool unknown tool error check
    assert.throws(() => callLocalTool("missing_tool", {}), (err) => err.code === -32602);
    // Direct handleLocalRpcRequest notification returns null; non-2.0 jsonrpc rejected
    assert.equal(handleLocalRpcRequest({ jsonrpc: "2.0", method: "notifications/cancelled" }), null);
    const badVer = handleLocalRpcRequest({ jsonrpc: "1.0", id: 77, method: "ping" });
    assert.equal(badVer.error.code, -32600);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test("CLI subprocess: --local works offline, rejects --local --endpoint, --version and --help match v1.5.0", async () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "package.json"), "utf8"));

  async function runCli(args, stdinLines = [], envExtra = {}) {
    const child = spawn(process.execPath, [BIN_PATH, ...args], {
      stdio: ["pipe", "pipe", "pipe"],
      env: { ...process.env, ...envExtra },
    });
    let stdout = "";
    let stderr = "";
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (c) => { stdout += c; });
    child.stderr.on("data", (c) => { stderr += c; });
    for (const line of stdinLines) child.stdin.write(`${line}\n`);
    child.stdin.end();
    const code = await new Promise((resolve, reject) => {
      child.once("error", reject);
      child.once("close", resolve);
    });
    return { code, stdout, stderr };
  }

  const ver = await runCli(["--version"]);
  assert.equal(ver.code, 0);
  assert.equal(ver.stdout.trim(), pkg.version);

  const help = await runCli(["--help"]);
  assert.equal(help.code, 0);
  assert.match(help.stderr, /--local/);

  const conflict = await runCli(["--local", "--endpoint", "https://olsig.io/mcp"]);
  assert.equal(conflict.code, 1);
  assert.match(conflict.stderr, /cannot be combined/);

  const local = await runCli(
    ["--local"],
    [
      JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "cli-test", version: "1.0" } },
      }),
      JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }),
      JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/list", params: {} }),
      JSON.stringify({
        jsonrpc: "2.0",
        id: 3,
        method: "tools/call",
        params: { name: "bayes_updater", arguments: { prior: 0.25, likelihood_ratio: 3 } },
      }),
    ],
    { OLSIG_MCP_URL: "http://127.0.0.1:1/unreachable" },
  );
  assert.equal(local.code, 0, `stderr=${local.stderr}`);
  const lines = local.stdout.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((l) => JSON.parse(l));
  assert.equal(lines.length, 3);
  assert.equal(lines[0].result.serverInfo.name, "olsig-mcp-local");
  assert.equal(lines[0].result.serverInfo.version, pkg.version);
  assert.equal(lines[1].result.tools.length, 5);
  approx(lines[2].result.structuredContent.posterior, 0.5);
});
