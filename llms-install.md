# Install Olsig Public Intelligence MCP (`llms-install.md`)

> **Zero-Auth · Zero-API-Key · Zero Environment Variables Required**
> Olsig (`https://olsig.io/mcp`) is a free, non-commercial, read-only (`$0`-LLM) Streamable HTTP MCP server exposing **22 tools** (including 1-hop composite `analyze_macro_impact`, Polygon fresh-wallet cluster radar `get_fresh_wallet_clusters`, `get_prediction_arena`, and `get_live_shocks`), **4 resources**, and **4 workflow prompts**. No signup, token, or `.env` configuration is needed.

- **Logo (400×400 PNG):** `assets/logo-400x400.png`
- **Hosted Endpoint:** `https://olsig.io/mcp` (Streamable HTTP JSON-RPC 2.0)
- **Registry Name:** `io.olsig/public-intelligence` (`v1.5.0`)
- **Governance Policy:** `2026-12-28.v7` (`non_commercial_zero_ad_zero_affiliate`)
- **SEP-2127 Server Card:** `https://olsig.io/mcp/server-card` · `https://olsig.io/.well-known/mcp/server-card.json`
- **AI Catalog v0.9:** `https://olsig.io/.well-known/ai-catalog.json`

## 1. Cline (`cline_mcp_settings.json`)

Prefer the hosted zero-auth Streamable HTTP connection:

```json
{
  "mcpServers": {
    "olsig": {
      "url": "https://olsig.io/mcp",
      "type": "streamableHttp",
      "disabled": false,
      "autoApprove": []
    }
  }
}
```

Stdio bridge fallback (`npx -y olsig-mcp`, requires Node.js 20+, zero npm runtime dependencies):

```json
{
  "mcpServers": {
    "olsig": {
      "command": "npx",
      "args": ["-y", "olsig-mcp"],
      "disabled": false,
      "autoApprove": []
    }
  }
}
```

## 2. Claude Code Plugin Marketplace (Zero-Auth)

```bash
claude plugin marketplace add jjongguet-org/olsig-mcp
claude mcp add --transport http olsig https://olsig.io/mcp
```

## 3. Agent Skills (`skills.sh` — 78 Runtimes)

```bash
npx skills add jjongguet-org/olsig-mcp
```

## 3b. Gemini CLI Extension & Offline `--local` Calculators

```bash
# Hosted remote MCP (22 live tools incl. analyze_macro_impact, get_fresh_wallet_clusters, get_prediction_arena, get_live_shocks)
gemini extensions install https://github.com/jjongguet-org/olsig-mcp

# Zero-network offline calculators (ev_calculator, kelly_sizer, brier_score, vig_remover, bayes_updater)
npx -y olsig-mcp --local
```

## 4. Cursor & VS Code

- **Cursor (`.cursor/mcp.json`):**

```json
{
  "mcpServers": {
    "olsig": {
      "url": "https://olsig.io/mcp"
    }
  }
}
```

- **VS Code (`.vscode/mcp.json`):**

```json
{
  "servers": {
    "olsig": {
      "type": "http",
      "url": "https://olsig.io/mcp"
    }
  }
}
```

## 5. Verification Check

Confirm the server answers `initialize` and returns **22 tools** including `analyze_macro_impact`, `get_fresh_wallet_clusters`, `get_prediction_arena`, and `get_live_shocks`:

```bash
curl -s -X POST "https://olsig.io/mcp" \
  -H "Content-Type: application/json" \
  -H "Accept: application/json, text/event-stream" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list","params":{}}'
```

Or run the bundled zero-dependency checks:

```bash
node examples/client.mjs
python3 examples/client.py
```

## 6. Agent Safety & Citation Rules

- Every `tools/call` response includes `structuredContent.{canonical_url, suggested_citation, as_of, license: "CC-BY-4.0"}` (`CC-BY-4.0` for original analytics; upstream venue odds owned by respective providers) and a first-class MCP `2025-06-18` `resource_link`. Always preserve and cite `canonical_url` and `as_of`.
- Prediction market prices represent crowd-implied probabilities for informational research only — not investment advice.
- Never fabricate outbound trading-venue links; use `canonical_url` on `https://olsig.io`.
