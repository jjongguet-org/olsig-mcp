import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");

const ALLOWED_OPENAI_CATEGORIES = new Set([
  "Productivity",
  "Creativity",
  "Developer Tools",
  "Business & Operations",
  "Data & Analytics",
  "Communication",
  "Education & Research",
  "Security",
  "Finance",
  "Healthcare",
  "Travel",
  "Entertainment",
  "Other",
]);

function readPngDimensions(filePath) {
  const buf = fs.readFileSync(filePath);
  const magic = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  assert.ok(buf.length >= 24 && buf.subarray(0, 8).equals(magic), `${filePath} must be a valid PNG`);
  assert.equal(buf.subarray(12, 16).toString("ascii"), "IHDR", `${filePath} missing IHDR chunk`);
  return {
    width: buf.readUInt32BE(16),
    height: buf.readUInt32BE(20),
    bytes: buf.length,
  };
}

function parseFrontmatter(md) {
  const m = md.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]+)$/);
  assert.ok(m, "SKILL.md must have valid YAML frontmatter delimited by --- and a non-empty body");
  const fields = {};
  for (const line of m[1].split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const idx = trimmed.indexOf(":");
    assert.ok(idx > 0, `Invalid frontmatter line: ${line}`);
    const k = trimmed.slice(0, idx).trim();
    const v = trimmed.slice(idx + 1).trim().replace(/^["']|["']$/g, "");
    fields[k] = v;
  }
  return { fields, body: m[2].trim() };
}

test("openai-plugin/plugin.json satisfies portable Agent Plugins 1.0.0 and OpenAI submission invariants", () => {
  const pluginDir = path.join(REPO_ROOT, "openai-plugin");
  const pluginPath = path.join(pluginDir, "plugin.json");
  assert.ok(fs.existsSync(pluginPath), "openai-plugin/plugin.json must exist");
  assert.equal(fs.existsSync(path.join(pluginDir, ".app.json")), false, "submission package must not contain .app.json");
  assert.equal(fs.existsSync(path.join(pluginDir, "hooks")), false, "submission package must not contain lifecycle hooks");

  const raw = fs.readFileSync(pluginPath, "utf8");
  const plugin = JSON.parse(raw);

  assert.equal(plugin.$schema, "https://agent-plugins.org/schemas/1.0.0/plugin.schema.json");
  assert.equal(plugin.name, "olsig-prediction-markets");
  assert.match(plugin.name, /^(?!.*(?:--|\.\.))[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/);
  assert.ok(plugin.name.length <= 64);

  const pkg = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "package.json"), "utf8"));
  assert.equal(plugin.version, pkg.version);
  assert.equal(plugin.license, "MIT");
  assert.equal(plugin.homepage, "https://olsig.io/about");
  assert.equal(plugin.repository, "https://github.com/jjongguet-org/olsig-mcp");
  assert.equal(plugin.author?.name, "Olsig");
  assert.equal(plugin.author?.url, "https://olsig.io");
  assert.equal(plugin.author?.email, "hello@olsig.io");
  assert.ok(Array.isArray(plugin.keywords) && plugin.keywords.length <= 25);

  const oa = plugin.extensions?.["com.openai"];
  assert.ok(oa && typeof oa === "object", "extensions.com.openai required");
  assert.equal("apps" in oa, false, "apps field forbidden in submission package");
  assert.equal("hooks" in oa, false, "hooks field forbidden in submission package");
  assert.equal("demo_recording_url" in (oa.review || {}), false, "must not fabricate demo_recording_url");

  const iface = oa.interface;
  assert.ok(iface && typeof iface === "object");
  assert.equal(iface.displayName, "Olsig Prediction Markets");
  assert.ok(iface.displayName.length >= 1 && iface.displayName.length <= 30, "displayName must be <= 30 chars");
  assert.ok(iface.shortDescription.length >= 1 && iface.shortDescription.length <= 30, "shortDescription must be <= 30 chars");
  assert.ok(iface.longDescription.length >= 1 && iface.longDescription.length <= 4000);
  assert.equal(iface.developerName, "Olsig");
  assert.ok(ALLOWED_OPENAI_CATEGORIES.has(iface.category), `invalid OpenAI category: ${iface.category}`);
  assert.equal(iface.websiteURL, "https://olsig.io");
  assert.equal(iface.supportURL, "https://olsig.io/about");
  assert.equal(iface.privacyPolicyURL, "https://olsig.io/privacy");
  assert.equal(iface.termsOfServiceURL, "https://olsig.io/terms");

  assert.ok(Array.isArray(iface.defaultPrompt) && iface.defaultPrompt.length >= 1 && iface.defaultPrompt.length <= 3);
  const seenPrompts = new Set();
  for (const prompt of iface.defaultPrompt) {
    assert.ok(typeof prompt === "string" && prompt.length >= 1 && prompt.length <= 128);
    assert.equal(prompt.includes("\n"), false, "defaultPrompt must be single-line");
    assert.equal(prompt.includes("@"), false, "defaultPrompt must not contain @mentions");
    const norm = prompt.trim().toLowerCase().replace(/\s+/g, " ");
    assert.equal(seenPrompts.has(norm), false, "defaultPrompt entries must be unique");
    seenPrompts.add(norm);
  }

  assert.match(iface.brandColor, /^#[0-9A-Fa-f]{6}$/);
  assert.match(iface.brandColorDark, /^#[0-9A-Fa-f]{6}$/);

  for (const iconKey of ["composerIcon", "composerIconDark", "logo", "logoDark"]) {
    const rel = iface[iconKey];
    assert.ok(typeof rel === "string" && rel.startsWith("./"), `${iconKey} must start with ./`);
    const abs = path.join(pluginDir, rel);
    assert.ok(fs.existsSync(abs), `missing icon asset: ${rel}`);
    const info = readPngDimensions(abs);
    assert.equal(info.width, info.height, `${rel} must be square`);
    assert.ok(info.width >= 48 && info.width <= 4096, `${rel} must be 48..4096px`);
    assert.ok(info.bytes <= 5 * 1024 * 1024, `${rel} must be <= 5 MiB`);
  }

  assert.equal(oa.onboardingSkill, "./skills/olsig/SKILL.md");
  assert.ok(fs.existsSync(path.join(pluginDir, oa.onboardingSkill)));

  assert.equal(oa.review?.commerce, false);
  assert.ok(typeof oa.review?.commerce_description === "string" && oa.review.commerce_description.length > 0);
  const pos = oa.review?.test_cases?.positive;
  const neg = oa.review?.test_cases?.negative;
  assert.ok(Array.isArray(pos) && pos.length === 5, "must define exactly 5 positive test cases");
  assert.ok(Array.isArray(neg) && neg.length === 3, "must define exactly 3 negative test cases");
  for (const tc of pos) {
    for (const k of ["description", "prompt", "tools_triggered", "expected_behavior"]) {
      assert.ok(typeof tc[k] === "string" && tc[k].trim().length > 0, `positive case missing ${k}`);
    }
  }
  for (const tc of neg) {
    for (const k of ["description", "prompt"]) {
      assert.ok(typeof tc[k] === "string" && tc[k].trim().length > 0, `negative case missing ${k}`);
    }
  }
  assert.ok(
    typeof oa.publication?.release_notes === "string" && oa.publication.release_notes.trim().length > 0,
    "publication.release_notes required",
  );
  assert.ok(raw.includes("attribution-required"), "plugin.json must cite attribution-required license");
  assert.ok(raw.includes("https://olsig.io/terms#data-license"), "plugin.json must cite terms#data-license");
});

test("openai-plugin/mcp.json declares anonymous streamable-http server without headers or secrets", () => {
  const mcpPath = path.join(REPO_ROOT, "openai-plugin/mcp.json");
  const mcp = JSON.parse(fs.readFileSync(mcpPath, "utf8"));
  assert.equal(mcp.$schema, "https://agent-plugins.org/schemas/1.0.0/mcp.schema.json");
  const srv = mcp.mcpServers?.olsig;
  assert.ok(srv && typeof srv === "object");
  assert.equal(srv.type, "streamable-http");
  assert.equal(srv.url, "https://olsig.io/mcp");
  assert.equal("headers" in srv, false, "headers forbidden in anonymous public submission");
  assert.deepEqual(srv.extensions?.["com.openai"]?.auth, { type: "none" });
});

test("openai-plugin/skills/olsig/SKILL.md and .agents/plugins/marketplace.json are valid", () => {
  const skillPath = path.join(REPO_ROOT, "openai-plugin/skills/olsig/SKILL.md");
  const skillRaw = fs.readFileSync(skillPath, "utf8");
  const { fields, body } = parseFrontmatter(skillRaw);
  assert.equal(fields.name, "olsig");
  assert.ok(fields.description && fields.description.length <= 1024);
  assert.ok(`olsig-prediction-markets:${fields.name}`.length <= 64);
  assert.ok(body.length > 200);
  assert.ok(skillRaw.includes("attribution-required"));
  assert.ok(skillRaw.includes("https://olsig.io/terms#data-license"));

  const mktPath = path.join(REPO_ROOT, ".agents/plugins/marketplace.json");
  const mkt = JSON.parse(fs.readFileSync(mktPath, "utf8"));
  assert.ok(typeof mkt.name === "string" && mkt.name.length > 0);
  assert.ok(Array.isArray(mkt.plugins) && mkt.plugins.length >= 1);
  const entry = mkt.plugins.find((p) => p.name === "olsig-prediction-markets");
  assert.ok(entry, "marketplace.json must include olsig-prediction-markets");
  assert.equal(entry.source?.source, "local");
  assert.equal(entry.source?.path, "./openai-plugin");
  assert.ok(fs.existsSync(path.join(REPO_ROOT, entry.source.path, "plugin.json")));
  assert.equal(entry.policy?.installation, "AVAILABLE");
  assert.equal(entry.category, "Finance");
});

test("root .mcp.json matches xAI plugin marketplace auto-index contract", () => {
  const rootMcpPath = path.join(REPO_ROOT, ".mcp.json");
  assert.ok(fs.existsSync(rootMcpPath), "root .mcp.json must exist");
  const rootMcp = JSON.parse(fs.readFileSync(rootMcpPath, "utf8"));
  assert.deepEqual(rootMcp, {
    mcpServers: {
      olsig: {
        type: "streamable-http",
        url: "https://olsig.io/mcp",
      },
    },
  });
});

test("lhm.plugin.json and all distribution files satisfy Governance v7 and zero-secret guardrails", () => {
  const lhmPath = path.join(REPO_ROOT, "lhm.plugin.json");
  const lhm = JSON.parse(fs.readFileSync(lhmPath, "utf8"));
  assert.equal(lhm.cloudEndpoint, "https://olsig.io/mcp");
  assert.ok(Array.isArray(lhm.tools) && lhm.tools.length === 22, `expected 22 tools, got ${lhm.tools?.length}`);
  assert.ok(Array.isArray(lhm.resources) && lhm.resources.length >= 4);
  assert.ok(Array.isArray(lhm.prompts) && lhm.prompts.length >= 4);

  const lhmSsot = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "contracts/domain_ssot.json"), "utf8"));
  const lhmToolNames = lhm.tools.map((t) => t.name);
  assert.deepEqual(
    [...lhmToolNames].sort(),
    [...(lhmSsot.domain_entities?.UpstreamMcpSurface?.tools || [])].sort(),
    "lhm.plugin.json tool list must match contracts/domain_ssot.json exactly",
  );
  function collectStrictFlatViolations(node, loc = "") {
    const errs = [];
    if (Array.isArray(node)) {
      node.forEach((v, i) => errs.push(...collectStrictFlatViolations(v, `${loc}[${i}]`)));
    } else if (node && typeof node === "object") {
      if (Object.prototype.hasOwnProperty.call(node, "oneOf")) errs.push(`${loc}.oneOf`);
      if (Array.isArray(node.type)) errs.push(`${loc}.type=${JSON.stringify(node.type)}`);
      for (const [k, v] of Object.entries(node)) errs.push(...collectStrictFlatViolations(v, `${loc}.${k}`));
    }
    return errs;
  }
  for (const tool of lhm.tools) {
    assert.deepEqual(collectStrictFlatViolations(tool.inputSchema, `${tool.name}.inputSchema`), []);
    if (tool.outputSchema) {
      assert.deepEqual(collectStrictFlatViolations(tool.outputSchema, `${tool.name}.outputSchema`), []);
    }
    assert.equal(tool.annotations?.readOnlyHint, true, `${tool.name} must be readOnlyHint: true`);
    assert.equal(tool.annotations?.destructiveHint, false, `${tool.name} must be destructiveHint: false`);
  }
  const fwc = lhm.tools.find((t) => t.name === "get_fresh_wallet_clusters");
  assert.ok(fwc, "lhm.plugin.json must define get_fresh_wallet_clusters");
  assert.ok(fwc.description.length <= 200, `get_fresh_wallet_clusters description ${fwc.description.length} > 200`);
  for (const needle of ["<72h", "eth_getCode", "nonce<=5", ">72h purged"]) {
    assert.ok(fwc.description.includes(needle), `lhm.plugin.json get_fresh_wallet_clusters missing '${needle}'`);
  }
  for (const rel of ["README.md", "SKILL.md", "GEMINI.md", "openai-plugin/skills/olsig/SKILL.md"]) {
    const doc = fs.readFileSync(path.join(REPO_ROOT, rel), "utf8");
    for (const needle of ["Dual On-Chain Freshness Proof", "eth_getCode", "<72h", "nonce <= 5", ">72h"]) {
      assert.ok(doc.includes(needle), `${rel} missing Dual On-Chain Freshness Proof term '${needle}'`);
    }
  }
  assert.deepEqual(
    Object.keys(fwc.inputSchema?.properties || {}).sort(),
    ["hours", "lang", "limit", "min_score", "topic"],
  );
  assert.equal(fwc.inputSchema?.properties?.hours?.minimum, 1);
  assert.equal(fwc.inputSchema?.properties?.hours?.maximum, 72);
  assert.equal(fwc.inputSchema?.properties?.hours?.default, 24);
  assert.equal(fwc.inputSchema?.properties?.limit?.minimum, 1);
  assert.equal(fwc.inputSchema?.properties?.limit?.maximum, 50);
  assert.equal(fwc.inputSchema?.properties?.limit?.default, 20);
  assert.equal(fwc.inputSchema?.properties?.min_score?.minimum, 0);
  assert.equal(fwc.inputSchema?.properties?.min_score?.maximum, 100);
  assert.equal(fwc.inputSchema?.properties?.min_score?.default, 40);
  assert.ok(fwc.outputSchema?.required?.includes("summary"), "outputSchema must require summary");
  assert.ok(fwc.outputSchema?.required?.includes("clusters"), "outputSchema must require clusters");
  assert.equal(fwc.outputSchema?.properties?.window_hours?.type, "integer");
  assert.equal(fwc.outputSchema?.properties?.redistribution_tier?.type, "string");
  assert.equal(fwc.outputSchema?.properties?.summary?.type, "object");

  const filesToScan = [
    ".mcp.json",
    "openai-plugin/plugin.json",
    "openai-plugin/mcp.json",
    "openai-plugin/skills/olsig/SKILL.md",
    ".agents/plugins/marketplace.json",
    "gemini-extension.json",
    "GEMINI.md",
    ".cursor-plugin/plugin.json",
    "lhm.plugin.json",
  ];
  const forbiddenPatterns = [
    /CC-BY-4\.0/i,
    /X-Olsig-License/i,
    /https?:\/\/(?:www\.)?(?:polymarket|kalshi|x)\.com\b/i,
    /Bearer\s+[A-Za-z0-9._-]{8,}/i,
    /\bsk-[A-Za-z0-9]{16,}/,
    /OLSIG_ADMIN_TOKEN|OPENGATEWAY_API_KEY|OPENROUTER_API_KEY/,
  ];
  for (const rel of filesToScan) {
    const content = fs.readFileSync(path.join(REPO_ROOT, rel), "utf8");
    for (const pat of forbiddenPatterns) {
      assert.equal(pat.test(content), false, `${rel} matched forbidden pattern ${pat}`);
    }
  }
});

test("gemini-extension.json, GEMINI.md, .cursor-plugin/plugin.json and npm publishConfig invariants", () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "package.json"), "utf8"));
  assert.deepEqual(pkg.publishConfig, { access: "public" });
  assert.equal(pkg.exports?.["./local"], "./src/local-calculators.mjs");
  for (const requiredFile of ["gemini-extension.json", "GEMINI.md", ".cursor-plugin/"]) {
    assert.ok(pkg.files.includes(requiredFile), `package.json files missing ${requiredFile}`);
  }

  const geminiExtPath = path.join(REPO_ROOT, "gemini-extension.json");
  const geminiMdPath = path.join(REPO_ROOT, "GEMINI.md");
  const cursorPluginPath = path.join(REPO_ROOT, ".cursor-plugin/plugin.json");
  assert.ok(fs.existsSync(geminiExtPath), "gemini-extension.json must exist");
  assert.ok(fs.existsSync(geminiMdPath), "GEMINI.md must exist");
  assert.ok(fs.existsSync(cursorPluginPath), ".cursor-plugin/plugin.json must exist");

  const geminiExt = JSON.parse(fs.readFileSync(geminiExtPath, "utf8"));
  assert.equal(geminiExt.name, "olsig-mcp");
  assert.equal(geminiExt.version, pkg.version);
  assert.equal(geminiExt.contextFileName, "GEMINI.md");
  assert.equal(geminiExt.mcpServers?.olsig?.httpUrl, "https://olsig.io/mcp");
  assert.ok(
    typeof geminiExt.description === "string" &&
      geminiExt.description.toLowerCase().includes("zero-tos") &&
      geminiExt.description.toLowerCase().includes("hyperliquid_perps") &&
      geminiExt.description.toLowerCase().includes("deribit_dvol") &&
      geminiExt.description.toLowerCase().includes("macro impact analysis"),
    "gemini-extension.json description must cover Zero-ToS sources, non-commercial aggregate derivatives, and macro impact analysis",
  );

  const geminiMd = fs.readFileSync(geminiMdPath, "utf8");
  const ssot = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "contracts/domain_ssot.json"), "utf8"));
  for (const toolName of ssot.domain_entities?.UpstreamMcpSurface?.tools || []) {
    assert.ok(geminiMd.includes(`\`${toolName}\``), `GEMINI.md missing hosted tool ${toolName}`);
  }
  for (const localTool of ["ev_calculator", "kelly_sizer", "brier_score", "vig_remover", "bayes_updater"]) {
    assert.ok(geminiMd.includes(`\`${localTool}\``), `GEMINI.md missing --local tool ${localTool}`);
  }
  assert.ok(geminiMd.includes("https://olsig.io/docs/mcp-tools"), "GEMINI.md must link docs/mcp-tools");
  assert.ok(geminiMd.includes("attribution-required"), "GEMINI.md must cite attribution-required license");

  const cursorPlugin = JSON.parse(fs.readFileSync(cursorPluginPath, "utf8"));
  assert.equal(cursorPlugin.name, "olsig-mcp");
  assert.equal(cursorPlugin.version, pkg.version);
  assert.equal(cursorPlugin.license, "MIT");
  assert.equal(cursorPlugin.homepage, "https://olsig.io/docs/mcp-tools");
  assert.equal(cursorPlugin.repository, "https://github.com/jjongguet-org/olsig-mcp");
  assert.equal(cursorPlugin.author?.email, "hello@olsig.io");
  assert.ok(fs.existsSync(path.join(REPO_ROOT, cursorPlugin.logo)), "cursor plugin logo must exist");
  assert.ok(Array.isArray(cursorPlugin.skills) && cursorPlugin.skills.includes("./SKILL.md"));
  assert.ok(fs.existsSync(path.join(REPO_ROOT, "SKILL.md")));
  assert.deepEqual(cursorPlugin.mcpServers?.olsig, {
    type: "streamable-http",
    url: "https://olsig.io/mcp",
  });
});

test("version parity across manifests, SECURITY.md contact email, and dist zip integrity", () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "package.json"), "utf8"));
  const server = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "server.json"), "utf8"));
  const plugin = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "openai-plugin/plugin.json"), "utf8"));
  const lhm = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "lhm.plugin.json"), "utf8"));
  const claudeMp = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, ".claude-plugin/marketplace.json"), "utf8"));
  const security = fs.readFileSync(path.join(REPO_ROOT, "SECURITY.md"), "utf8");

  assert.equal(pkg.version, server.version, "package.json version must equal server.json version");
  assert.equal(server.version, plugin.version, "server.json version must equal openai-plugin/plugin.json version");
  assert.equal(pkg.version, lhm.version, "package.json version must equal lhm.plugin.json version");
  assert.equal(pkg.version, claudeMp.version, "package.json version must equal .claude-plugin/marketplace.json version");
  assert.equal(pkg.version, claudeMp.plugins?.[0]?.version, "marketplace plugins[0].version must match package.json");
  assert.ok(security.includes("hello@olsig.io"), "SECURITY.md must include hello@olsig.io contact email");

  const distDir = path.join(REPO_ROOT, "dist");
  const expectedZip = `olsig-openai-plugin-${pkg.version}.zip`;
  let zipPath = path.join(distDir, expectedZip);
  let cleanupTmp = null;
  if (fs.existsSync(distDir)) {
    const zipFiles = fs.readdirSync(distDir).filter((f) => f.endsWith(".zip"));
    if (zipFiles.length > 0) {
      assert.deepEqual(zipFiles, [expectedZip], `dist/ must contain only ${expectedZip}, got ${zipFiles.join(", ")}`);
    }
  }
  if (!fs.existsSync(zipPath)) {
    // dist/ is gitignored in fresh CI clones; build an ephemeral zip from openai-plugin/ to verify packaging.
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "olsig-plugin-zip-"));
    cleanupTmp = tmpDir;
    zipPath = path.join(tmpDir, expectedZip);
    execFileSync(
      "python3",
      [
        "-c",
        `
import os, sys, zipfile
src_dir, dst_zip = sys.argv[1], sys.argv[2]
with zipfile.ZipFile(dst_zip, "w", zipfile.ZIP_DEFLATED) as zf:
    for rel in ("plugin.json", "mcp.json", "skills", "assets"):
        full = os.path.join(src_dir, rel)
        if os.path.isfile(full):
            zf.write(full, rel)
        else:
            for root, _dirs, files in os.walk(full):
                for fname in sorted(files):
                    if fname in (".DS_Store", ".app.json"):
                        continue
                    fp = os.path.join(root, fname)
                    arc = os.path.relpath(fp, src_dir).replace(os.sep, "/")
                    zf.write(fp, arc)
`,
        path.join(REPO_ROOT, "openai-plugin"),
        zipPath,
      ],
    );
  }
  let rawReport;
  try {
    rawReport = execFileSync(
      "python3",
      [
        "-c",
        `
import json, sys, zipfile
p = sys.argv[1]
with zipfile.ZipFile(p, "r") as zf:
    names = zf.namelist()
    plugin = json.loads(zf.read("plugin.json").decode("utf-8"))
    texts = {}
    for n in names:
        if n.endswith((".json", ".md", ".txt")):
            texts[n] = zf.read(n).decode("utf-8")
print(json.dumps({"names": names, "plugin": plugin, "texts": texts}))
`,
        zipPath,
      ],
      { encoding: "utf8" },
    );
  } finally {
    if (cleanupTmp) fs.rmSync(cleanupTmp, { recursive: true, force: true });
  }
  const report = JSON.parse(rawReport);
  for (const required of [
    "plugin.json",
    "mcp.json",
    "skills/olsig/SKILL.md",
    "assets/icon.png",
    "assets/icon-dark.png",
    "assets/logo.png",
    "assets/logo-dark.png",
  ]) {
    assert.ok(report.names.includes(required), `ZIP missing ${required}`);
  }
  for (const n of report.names) {
    assert.equal(n.includes(".app.json"), false, `ZIP must not contain .app.json: ${n}`);
    assert.equal(/(^|\/)hooks(\/|$)/.test(n), false, `ZIP must not contain hooks: ${n}`);
    assert.equal(n.includes(".DS_Store"), false, `ZIP must not contain .DS_Store: ${n}`);
  }
  assert.equal(report.plugin.version, pkg.version, "ZIP plugin.json version must match package.json");
  assert.equal(report.plugin.author?.email, "hello@olsig.io", "ZIP plugin.json author.email must be hello@olsig.io");

  const ssot = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "contracts/domain_ssot.json"), "utf8"));
  const expectedTools = ssot.domain_entities?.UpstreamMcpSurface?.tools || [];
  assert.equal(expectedTools.length, 22, "SSOT must enumerate 22 live MCP tools");
  assert.ok(expectedTools.includes("get_fresh_wallet_clusters"), "SSOT must include get_fresh_wallet_clusters");
  for (const rel of [
    "README.md",
    "SKILL.md",
    "llms-install.md",
    "GEMINI.md",
    "SECURITY.md",
    ".claude-plugin/marketplace.json",
    "openai-plugin/plugin.json",
    "architecture/contracts.json",
    "AGENTS.md",
  ]) {
    const content = fs.readFileSync(path.join(REPO_ROOT, rel), "utf8");
    assert.equal(
      /\b14(?:\s+(?:read-only|live|hosted|MCP|tools)\b|-tool\b|개\s*도구)/i.test(content),
      false,
      `${rel} must not retain stale 14-tool count`,
    );
    assert.equal(
      /\b20(?:\s+(?:read-only|live|hosted|MCP|tools)\b|-tool\b|개\s*도구)|도구\s*수\s*\(\s*20개\s*\)/i.test(content),
      false,
      `${rel} must not retain stale 20-tool count`,
    );
  }
  const skillSrc = fs.readFileSync(path.join(REPO_ROOT, "openai-plugin/skills/olsig/SKILL.md"), "utf8");
  const skillZip = report.texts["skills/olsig/SKILL.md"] || "";
  for (const toolName of expectedTools) {
    assert.ok(skillSrc.includes(`\`${toolName}\``), `openai-plugin SKILL.md missing tool ${toolName}`);
    assert.ok(skillZip.includes(`\`${toolName}\``), `ZIP skills/olsig/SKILL.md missing tool ${toolName}`);
  }
  const forbiddenZipPatterns = [
    /CC-BY-4\.0/i,
    /X-Olsig-License/i,
    /Bearer\s+[A-Za-z0-9._-]{8,}/i,
    /\bsk-[A-Za-z0-9]{16,}/,
    /OLSIG_ADMIN_TOKEN|OPENGATEWAY_API_KEY|OPENROUTER_API_KEY/,
  ];
  for (const [name, content] of Object.entries(report.texts)) {
    for (const pat of forbiddenZipPatterns) {
      assert.equal(pat.test(content), false, `ZIP entry ${name} matched forbidden pattern ${pat}`);
    }
  }
});

test("JJO-6028: Zero-ToS 3-tier Governance v7 & non-commercial derivatives parity across manifests and docs", () => {
  const coreFiles = [
    "openai-plugin/plugin.json",
    "openai-plugin/skills/olsig/SKILL.md",
    "lhm.plugin.json",
    "server.json",
    "README.md",
    "SKILL.md",
    "GEMINI.md",
  ];
  const allScannedFiles = [
    ...coreFiles,
    ".claude-plugin/marketplace.json",
    ".cursor-plugin/plugin.json",
    ".agents/plugins/marketplace.json",
    ".mcp.json",
    "gemini-extension.json",
    "CITATION.cff",
    "package.json",
    "AGENTS.md",
    "SECURITY.md",
    "llms-install.md",
    "contracts/domain_ssot.json",
    "glama.json",
    "architecture/contracts.json",
    "openai-plugin/mcp.json",
    "src/server.mjs",
    "src/local-calculators.mjs",
    "bin/olsig-mcp.mjs",
    "examples/client.mjs",
    "examples/client.py",
    ".github/workflows/ci.yml",
  ];

  // Construct banned legacy claims and always-blocked hosts without embedding literal banned phrases.
  const bannedPatterns = [
    new RegExp(["live", "polymarket"].join("\\s+"), "i"),
    new RegExp(["live", "kalshi"].join("\\s+"), "i"),
    new RegExp(["live", "(?:odds|probabilit\\w*|spread\\w*|prediction[- ]market\\w*)"].join("\\s+"), "i"),
    new RegExp(["real[- ]time", "(?:polymarket|kalshi|odds)"].join("\\s+"), "i"),
    new RegExp("\\uC2E4\\uC2DC\\uAC04"),
    new RegExp(["hyperliquid", "hip4"].join("_"), "i"),
    new RegExp(["polymarket", "com"].join("\\."), "i"),
    new RegExp(["kalshi", "com"].join("\\."), "i"),
    new RegExp(["deribit", "com"].join("\\."), "i"),
    new RegExp(["hyperliquid", "xyz"].join("\\."), "i"),
    new RegExp(["app", "hyperliquid", "xyz"].join("\\."), "i"),
    new RegExp(["fred", "stlouisfed", "org"].join("\\."), "i"),
    new RegExp(["stlouisfed", "org"].join("\\."), "i"),
    new RegExp(`(?<![A-Za-z0-9_.-])${["x", "com"].join("\\.")}(?![A-Za-z0-9_.-])`, "i"),
    new RegExp(["twitter", "com"].join("\\."), "i"),
    new RegExp(`(?<![A-Za-z0-9_.-])${["t", "co"].join("\\.")}(?![A-Za-z0-9_.-])`, "i"),
    new RegExp(["yahoo", "com"].join("\\."), "i"),
    new RegExp(["nasdaq", "com"].join("\\."), "i"),
    new RegExp(["half", "kelly", "pct"].join("_"), "i"),
    new RegExp(["payoff", "multiplier"].join("_"), "i"),
    new RegExp(["net", "roi", "pct"].join("_"), "i"),
  ];

  for (const rel of allScannedFiles) {
    const text = fs.readFileSync(path.join(REPO_ROOT, rel), "utf8");
    for (const pat of bannedPatterns) {
      assert.equal(pat.test(text), false, `${rel} matched banned legacy claim ${pat}`);
    }
  }

  for (const rel of coreFiles) {
    const text = fs.readFileSync(path.join(REPO_ROOT, rel), "utf8");
    const lower = text.toLowerCase();
    assert.ok(
      text.includes("hyperliquid_perps") && text.includes("deribit_dvol"),
      `${rel} must document non-commercial aggregate hyperliquid_perps and deribit_dvol`,
    );
    assert.ok(
      lower.includes("sec edgar") || lower.includes("sec_edgar"),
      `${rel} must reference SEC EDGAR Tier-1 filings`,
    );
    assert.ok(
      lower.includes("catalyst"),
      `${rel} must reference official macro catalyst parity`,
    );
    assert.ok(
      lower.includes("non-commercial aggregate") || lower.includes("non_commercial_aggregate_derived"),
      `${rel} must declare non-commercial aggregate derived tier`,
    );
    assert.ok(
      lower.includes("hip-4") && /permanently denied/.test(lower),
      `${rel} must explicitly document HIP-4 permanent denial`,
    );
    assert.ok(
      (lower.includes("zero venue link") || lower.includes("zero outbound venue link")) &&
        lower.includes("zero raw"),
      `${rel} must explicitly state zero venue links and zero raw mirror constraints`,
    );
  }

  // Exact live parity for server.json governance metadata and lhm.plugin.json get_live_signals source enum.
  const server = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "server.json"), "utf8"));
  const gov = server._meta?.["io.olsig/governance"];
  assert.deepEqual(
    gov?.non_commercial_aggregate_derived_only,
    ["hyperliquid_perps", "deribit_dvol"],
    "server.json non_commercial_aggregate_derived_only must match market_governance_policy.json",
  );
  assert.deepEqual(
    gov?.tier1_sources,
    [
      "us_treasury_fiscal_data",
      "ny_fed_effr",
      "bls_public_api",
      "bea_nipa_api",
      "eia_open_data",
      "fed_h10",
      "sec_edgar",
      "ecb_frankfurter_attributed",
      "bok_ecos_731y001_attributed",
    ],
    "server.json tier1_sources must match market_governance_policy.json official_public_domain",
  );

  const lhm = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "lhm.plugin.json"), "utf8"));
  const gls = lhm.tools.find((t) => t.name === "get_live_signals");
  assert.deepEqual(
    gls?.inputSchema?.properties?.source?.enum,
    [
      "all",
      "polymarket",
      "kalshi",
      "tradingeconomics",
      "cftc_cot",
      "nyfed_recession",
      "eia_bulk",
      "polygon_ctf_onchain",
      "hyperliquid_perps",
      "deribit_dvol",
      "divergence",
    ],
    "lhm.plugin.json get_live_signals.source.enum must match live olsig.io/mcp (11 values)",
  );
});

test("npm pack --dry-run produces clean zero-dependency distribution tarball", () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "package.json"), "utf8"));
  const stdout = execFileSync("npm", ["pack", "--dry-run", "--json"], {
    cwd: REPO_ROOT,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  const parsed = JSON.parse(stdout);
  const entry = Array.isArray(parsed) ? parsed[0] : Object.values(parsed)[0];
  assert.ok(entry && typeof entry === "object", "npm pack --dry-run --json must return package metadata");
  assert.equal(entry.name, "olsig-mcp");
  assert.equal(entry.version, pkg.version);
  assert.equal(entry.filename, `olsig-mcp-${pkg.version}.tgz`);
  const packagedPaths = entry.files.map((f) => f.path).sort();
  const expectedPaths = [
    ".claude-plugin/marketplace.json",
    ".cursor-plugin/plugin.json",
    "CITATION.cff",
    "GEMINI.md",
    "LICENSE",
    "README.md",
    "SECURITY.md",
    "SKILL.md",
    "assets/logo-400x400.png",
    "bin/olsig-mcp.mjs",
    "gemini-extension.json",
    "glama.json",
    "llms-install.md",
    "package.json",
    "server.json",
    "src/local-calculators.mjs",
    "src/server.mjs",
  ];
  assert.deepEqual(packagedPaths, expectedPaths);
  for (const rel of packagedPaths) {
    assert.equal(/^(?:tests|dist|datasets|\.github)\//.test(rel), false, `tarball must exclude ${rel}`);
    assert.equal(/\.env|(?:\.(?:key|pem|hex))$/i.test(rel), false, `tarball must not include secret file ${rel}`);
  }
});
