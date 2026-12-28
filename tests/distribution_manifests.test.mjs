import assert from "node:assert/strict";
import fs from "node:fs";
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
  assert.ok(Array.isArray(lhm.tools) && lhm.tools.length >= 14, `expected >=14 tools, got ${lhm.tools?.length}`);
  assert.ok(Array.isArray(lhm.resources) && lhm.resources.length >= 4);
  assert.ok(Array.isArray(lhm.prompts) && lhm.prompts.length >= 4);

  const filesToScan = [
    ".mcp.json",
    "openai-plugin/plugin.json",
    "openai-plugin/mcp.json",
    "openai-plugin/skills/olsig/SKILL.md",
    ".agents/plugins/marketplace.json",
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
