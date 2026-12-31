# Olsig Public Intelligence MCP

**Olsig (olsig.io) is a free, zero-ad macro & on-chain intelligence terminal pairing Zero-ToS catalysts (SEC EDGAR, 2027 FOMC/CPI/NFP/PCE/BOK/EIA, ForecastEx EOD, CFTC COT, Polygon CTF) with non-commercial aggregate `hyperliquid_perps` & `deribit_dvol`, cross-asset impacts, and Brier calibration.**

Olsig (olsig.io) aggregates prediction market implied probabilities alongside official US Treasury, NY Fed, BLS macro releases and SEC EDGAR filings. The non-commercial, zero-ad terminal maps probability shifts across 20 KR, US, and SG assets with no-lookahead Brier calibration. Developers and AI agents access attribution-required CSV exports (original analytics; upstream venue odds owned by respective providers — see [olsig.io/terms#data-license](https://olsig.io/terms#data-license)) and a zero-auth remote MCP server at `https://olsig.io/mcp`.

> **한국어 (Korean Edition — [olsig.io/ko](https://olsig.io/ko)):** Olsig(올시그, olsig.io)은 Zero-ToS 거시·온체인 지표, 거래소 간 괴리, $10K+ 대형 자금 흐름, 연관 자산 영향, 예측 오차 검증 기록을 무료 공개하는 인텔리전스 터미널입니다. Olsig(올시그, olsig.io)은 공식 거시지표·미국 재무부·뉴욕연은·BLS 자료와 SEC EDGAR 공시, 비영리 파생 집계(`hyperliquid_perps`, `deribit_dvol`)를 통합 제공합니다. 무광고·비영리 터미널로 한국·미국·싱가포르 20종 자산 영향과 Brier 예측 오차 검증을 공개합니다. 출처 표기 필수(attribution-required, Olsig 원천 분석 한정; upstream 거래소 확률은 각 제공사 귀속) CSV와 무인증 MCP(`https://olsig.io/mcp`)를 제공합니다.

[![CI](https://github.com/jjongguet-org/olsig-mcp/actions/workflows/ci.yml/badge.svg)](https://github.com/jjongguet-org/olsig-mcp/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Citation: CFF 1.2.0](https://img.shields.io/badge/Citation-CFF%201.2.0-6366f1.svg)](CITATION.cff)
[![Transport: Streamable HTTP](https://img.shields.io/badge/MCP-Streamable%20HTTP-0f766e.svg)](https://olsig.io/mcp)
[![Auth: None](https://img.shields.io/badge/Auth-None%20(Zero%20API%20Key)-16a34a.svg)](https://olsig.io/.well-known/mcp.json)
[![Olsig MCP Connector](https://glama.ai/mcp/connectors/io.olsig/public-intelligence/badges/score.svg)](https://glama.ai/mcp/connectors/io.olsig/public-intelligence)
[![Olsig MCP Server](https://glama.ai/mcp/servers/jjongguet-org/olsig-mcp/badges/score.svg)](https://glama.ai/mcp/servers/jjongguet-org/olsig-mcp)

## Kalshi vs Polymarket Calibration Benchmark (1,333 Settled Markets)

Daily 0-LLM, no-lookahead calibration metrics computed directly from settled prediction-market outcomes (vintage `2026-12-31`, `sha256:014add3844eb`, `0` lookahead violations, `CC-BY-4.0` original analytics; upstream exchange quotes excluded — see [olsig.io/terms#data-license](https://olsig.io/terms#data-license)):

| Segment | Settled (`n`) | Brier Score ↓ | BSS vs Coin ↑ | ECE ↓ | Log-Loss ↓ | Hit Rate ↑ |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: |
| **Overall** | 1,333 | 0.1162 | 0.5353 | 0.0360 | 0.3772 | 84.4% |
| **Polymarket** | 878 | 0.1183 | 0.5268 | 0.0412 | 0.3836 | 83.9% |
| **Kalshi** | 455 | 0.0977 | 0.6090 | 0.0556 | 0.3219 | 88.1% |

- **Murphy (1973) Decomposition (Overall, `n=1,333`):** Reliability `0.0055`, Resolution `0.1294`, Uncertainty `0.2401` (`identity_delta = 0`).
- **3-Second Install:** `npx -y olsig-mcp` (stdio bridge) or `claude mcp add --transport http olsig https://olsig.io/mcp` (zero-auth Streamable HTTP).
- **Canonical Links & Open Datasets:** [Prediction Arena](https://olsig.io/arena) · [Calibration Benchmark](https://olsig.io/benchmarks/calibration) · [MCP Endpoint](https://olsig.io/mcp) · [Daily Dataset Snapshot (`./datasets/`)](./datasets/) · [Dedicated Dataset Repo (`prediction-market-calibration-dataset`)](https://github.com/jjongguet-org/prediction-market-calibration-dataset)

## Why Olsig for Prediction Market & Macro Research (2026–2027)

**Short answer:** Olsig ([olsig.io](https://olsig.io)) is a free, zero-auth, non-commercial research terminal and remote MCP server (`https://olsig.io/mcp`, 22 read-only `$0`-LLM tools) that pairs official Zero-ToS macro releases (US Treasury, NY Fed, BLS, BEA, EIA, SEC EDGAR, ForecastEx EOD, CFTC COT) with Polygon CTF on-chain flow analytics, cross-venue probability divergence checks, a KR/US/SG causal spillover ontology, and a daily reproducible Brier calibration benchmark (`1,333` settled markets, `0.1162` Brier, `CC-BY-4.0` original analytics).

| Capability | Olsig (`olsig.io` / `olsig-mcp`) | Single-Venue Dashboards | Typical Paid Aggregator APIs |
| :--- | :--- | :--- | :--- |
| **Access & Pricing** | `$0` forever, zero auth, zero API key, zero ads, zero affiliates | Free UI, single-venue scope | API keys, credit tiers, or subscription paywalls |
| **Cross-Venue Comparison** | Equivalence-verified Polymarket vs Kalshi spreads (`pp`) — zero outbound venue links | One venue at a time | Often requires per-venue integration |
| **Official Macro & On-Chain Context** | US Treasury, NY Fed, BLS, BEA, EIA, SEC EDGAR, CFTC COT, Polygon CTF dual-proof clusters | Venue-native contract stats only | Limited macro/causal graph linkage |
| **Independent Calibration Proof** | Daily no-lookahead Brier (`0.1162`), BSS (`0.5353`), ECE (`0.0360`), Murphy (1973), [`verify_brier.py`](https://github.com/jjongguet-org/prediction-market-calibration-dataset) | Rarely published with row-level replication | Often omitted or behind enterprise tiers |
| **AI Agent & MCP Readiness** | Streamable HTTP (`https://olsig.io/mcp`), zero-dep `npx -y olsig-mcp`, strict-flat schemas, `Accept: text/markdown` | Manual scraping or custom adapters | REST-only or key-gated MCP |
| **Bilingual & Regulatory Separation** | EN global root + KO KCSC-isolated (`/ko`), Governance v7 Zero-ToS (`2026-12-28.v7`) | Single jurisdiction | Mixed affiliate/trading routing |

### Query-Intent & Canonical Surface Matrix

| Research Intent | Answer-First Summary | Canonical Surface |
| :--- | :--- | :--- |
| **Polymarket vs Kalshi intelligence (2026)** | Side-by-side equivalence-verified probability comparison with zero outbound exchange links or paywalls. | [Compare Hub](https://olsig.io/compare/polymarket-vs-kalshi) |
| **Fed rate & macro aggregators** | FOMC path shifts anchored against US Treasury yields, NY Fed EFFR, BLS/BEA/EIA releases, and SEC EDGAR filings. | [Fed Rate Odds](https://olsig.io/fed-rate-odds) |
| **Cross-venue spreads & whale flow** | Verified divergence spreads (`pp`), `$10K+` directional flows, and Polygon CTF dual-proof fresh-wallet clusters (`eth_getCode` `<72h` + EOA `nonce <= 5`, zero raw `0x` PII). | [Money Flow](https://olsig.io/flow) |
| **Verified Brier calibration track records** | Reproducible daily 0-LLM calibration ledger (`1,333` settled markets, `0.1162` Brier, `0.0977` Kalshi, `0.1183` Polymarket, `0` lookahead violations). | [Calibration Benchmark](https://olsig.io/benchmarks/calibration) · [Open Dataset Repo](https://github.com/jjongguet-org/prediction-market-calibration-dataset) |
| **Fed / geopolitical probability divergences** | Directed causal spillover ontology and deterministic shock simulation mapping macro/geopolitical shifts onto 20 KR/US/SG assets. | [Prediction Arena](https://olsig.io/arena) |
| **KO/EN AI agent remote MCP & free open API** | Zero-auth Streamable HTTP MCP (22 read-only tools), zero-dep `npx -y olsig-mcp`, keyless CSV/JSON, and same-URL Markdown Twins (`Accept: text/markdown`). | [Remote MCP](https://olsig.io/mcp) · [Calibration Dataset](https://github.com/jjongguet-org/prediction-market-calibration-dataset) |

> **한국어 요약 (Olsig / 올시그 — [olsig.io/ko](https://olsig.io/ko)):**
> - **폴리마켓·칼시 비교:** 무광고·비영리·KCSC 분리 한국어 화면에서 거래소 간 확률 괴리와 검증된 비교 데이터를 제공합니다(외부 거래소 링크 `0`건). → [폴리마켓·칼시 비교](https://olsig.io/ko/compare/polymarket-vs-kalshi)
> - **고래 체결·매크로 데일리 브리핑:** Polygon CTF 온체인 대형 자금 흐름(`$10K+`), 신규 지갑 클러스터 분석과 미국 재무부·뉴욕연은·BLS·EIA 공식 거시지표를 한·미·싱가포르 20개 자산 영향으로 연결합니다. → [한국어 홈](https://olsig.io/ko) · [자금 흐름](https://olsig.io/ko/flow)
> - **AI 에이전트 원격 MCP & 무료 오픈 데이터:** API 키 없는 원격 MCP(`https://olsig.io/mcp`, 읽기 전용 22개 도구), 무의존성 `npx -y olsig-mcp`, 일일 Brier 보정 데이터셋([prediction-market-calibration-dataset](https://github.com/jjongguet-org/prediction-market-calibration-dataset))을 무료 공개합니다.

## Strict-Flat MCP 10x & Phase 4B Highlights (`JJO-5845`)

- **1-Hop Composite Macro Tool (`analyze_macro_impact`):** Consolidates `resolve_market_concept` + `get_venue_spreads` + `get_asset_repricing_gap` + `get_track_record` into 1 compact (`<=1,200` tokens) read-only call (`{ query, lang, horizon_days }`).
- **Mandatory Provenance Envelope (`100%` of `tools/call`):** Every response returns `structuredContent.{canonical_url, suggested_citation, as_of, license: "CC-BY-4.0"}` (original analytics; upstream venue odds owned by respective providers) plus a first-class MCP `2025-06-18` `resource_link` (`mimeType: "text/html"`, `audience: ["assistant"]`, `priority: 0.9`).
- **SEP-2127 Final (`2026-10-06`) & AI Catalog v0.9 Discovery:** `application/mcp-server-card+json` served at **both** [`/mcp/server-card`](https://olsig.io/mcp/server-card) and [`/.well-known/mcp/server-card.json`](https://olsig.io/.well-known/mcp/server-card.json) (`0` inline `tools`), plus `application/ai-catalog+json` at [`/.well-known/ai-catalog.json`](https://olsig.io/.well-known/ai-catalog.json).
- **MCP `2025-11-25` HTTP `404` Session Recovery & `SKILL.md`:** `src/server.mjs` preserves `clientInfo`, `structuredContent`, and `resource_link`, and auto-recovers once from terminated/unknown `Mcp-Session-Id` (`HTTP 404`) without polluting `stdout`. See [`SKILL.md`](SKILL.md) for EN+KO agent triggers and failure-mode guardrails.
- **Zero-Rejection Strict-Flat JSON Schemas:** Every tool `inputSchema` and `outputSchema` ships with **`0` `oneOf` combinators** and **`0` union `type` arrays** — drop-in compatible with **Claude Code**, **Claude Desktop**, **Cursor**, **OpenAI Codex CLI**, **ChatGPT Apps**, **VS Code**, **Windsurf**, and **AGY (Antigravity)**.
- **Complete Zero-Auth Surface:** **22 read-only `$0`-LLM tools** (`21` atomic + `analyze_macro_impact`), **4 resources**, and **4 workflow prompts** over Streamable HTTP with forward-dated `YYYY-MM-DD` protocol negotiation — zero API keys, zero paywalls, zero ads, and zero affiliate links.

## Endpoint & Agent Discovery

| Field | Value |
| :--- | :--- |
| **MCP Endpoint** | `https://olsig.io/mcp` |
| **Transport** | `streamable-http` (JSON-RPC 2.0) |
| **Authentication** | None (`auth: "none"`, read-only, `$0`-LLM, CORS `*`) |
| **Registry Name** | `io.olsig/public-intelligence` (`serverInfo.name`: `olsig-public-mcp`) |
| **Protocol Versions** | `2025-11-25`, `2025-06-18`, `2025-03-26`, `2024-11-05` (plus forward-dated negotiation) |
| **Governance Policy** | `2026-12-28.v7` (`non_commercial_zero_ad_zero_affiliate`) |
| **Live Terminal (EN / KO)** | [olsig.io](https://olsig.io) (Canonical EN) · [olsig.io/ko](https://olsig.io/ko) (Korean, KCSC-isolated) |
| **Entity Home & Methodology** | [olsig.io/about](https://olsig.io/about) · [olsig.io/ko/about](https://olsig.io/ko/about) |
| **Brier Calibration Ledger** | [olsig.io/track-record](https://olsig.io/track-record) (no-lookahead settled outcomes · [CSV](https://olsig.io/api/public/track-record.csv?lang=en), [data license](https://olsig.io/terms#data-license)) |
| **Polymarket vs Kalshi Spreads** | [olsig.io/compare/polymarket-vs-kalshi](https://olsig.io/compare/polymarket-vs-kalshi) |
| **Category Comparison Hubs** | [Prediction Market Aggregators](https://olsig.io/compare/prediction-market-aggregators) · [Prediction Market APIs & MCP](https://olsig.io/compare/prediction-market-apis) |
| **`$0 Forever` Open-Data** | [olsig.io/pricing](https://olsig.io/pricing) · [olsig.io/ko/pricing](https://olsig.io/ko/pricing) |
| **Discovery Card** | [`/.well-known/mcp.json`](https://olsig.io/.well-known/mcp.json) |
| **Official Registry Manifest** | [`/.well-known/mcp/server.json`](https://olsig.io/.well-known/mcp/server.json) |
| **SEP-2127 Server Card (Final `2026-10-06`)** | [`/mcp/server-card`](https://olsig.io/mcp/server-card) · [`/.well-known/mcp/server-card.json`](https://olsig.io/.well-known/mcp/server-card.json) |
| **Agent Discovery Mesh (AI Catalog v0.9)** | [`/.well-known/ai-catalog.json`](https://olsig.io/.well-known/ai-catalog.json) · [`/.well-known/agent-card.json`](https://olsig.io/.well-known/agent-card.json) · [`/.well-known/api-catalog`](https://olsig.io/.well-known/api-catalog) |
| **MCP Tools Reference** | [`https://olsig.io/docs/mcp-tools`](https://olsig.io/docs/mcp-tools) |
| **OpenAPI 3.1 Spec** | [`/openapi.json`](https://olsig.io/openapi.json) |
| **AI Citation Guide** | [`/llms.txt`](https://olsig.io/llms.txt) · [`/llms-full.txt`](https://olsig.io/llms-full.txt) |

> **Canonical Language Notice:** `https://olsig.io` is canonical English (`lang="en"`, `x-default`) and `https://olsig.io/ko` is Korean (KCSC-isolated). Legacy `/en/*` paths `301` redirect to the English root. All MCP tools and prompts accept `"lang": "en"` or `"lang": "ko"` explicitly (default: `"en"`).

---

## Try & Inspect on Glama

Browse all 22 tools, inspect strict-flat schemas, check the live TDQS quality score (`A`), and test the server online using [Glama MCP Inspector](https://glama.ai/mcp/inspector) before connecting your client:

- **Glama Connector (Hosted Endpoint, Ownership Verified):** [glama.ai/mcp/connectors/io.olsig/public-intelligence](https://glama.ai/mcp/connectors/io.olsig/public-intelligence)
- **Glama Server (GitHub Repository, Claimed):** [glama.ai/mcp/servers/jjongguet-org/olsig-mcp](https://glama.ai/mcp/servers/jjongguet-org/olsig-mcp)

---

## Quick Connect (1-Command & Copy-Paste)

### Claude Code

```bash
claude mcp add --transport http olsig https://olsig.io/mcp
```

Or add via the Claude Code Plugin Marketplace (bundles `https://olsig.io/mcp` + [`SKILL.md`](SKILL.md)):

```bash
claude plugin marketplace add jjongguet-org/olsig-mcp
```

### Agent Skills (`skills.sh` — 78 Runtimes)

```bash
npx skills add jjongguet-org/olsig-mcp
```

### Cline (`cline/mcp-marketplace`)

See [`llms-install.md`](llms-install.md) (zero-auth agent installer instructions) and [`assets/logo-400x400.png`](assets/logo-400x400.png) (`400×400` PNG icon).

### OpenAI Codex CLI

```bash
codex mcp add olsig --url https://olsig.io/mcp
```

Or add directly to `~/.codex/config.toml`:

```toml
[mcp_servers.olsig]
url = "https://olsig.io/mcp"
```

### Gemini CLI Extension

Install in 1 command (bundles `gemini-extension.json` pointing to `https://olsig.io/mcp` + [`GEMINI.md`](GEMINI.md) instructions covering all 22 tools incl. `analyze_macro_impact`, `get_fresh_wallet_clusters`, `get_prediction_arena`, and `get_live_shocks` and `--local` calculators):

```bash
gemini extensions install https://github.com/jjongguet-org/olsig-mcp
```

### Cursor

One-click install (native deeplink, web installer, or native plugin manifest [`.cursor-plugin/plugin.json`](.cursor-plugin/plugin.json)):

- **Cursor Deeplink:** [Install in Cursor](cursor://anysphere.cursor-deeplink/mcp/install?name=olsig&config=eyJ1cmwiOiJodHRwczovL29sc2lnLmlvL21jcCJ9) (`cursor://anysphere.cursor-deeplink/mcp/install?name=olsig&config=eyJ1cmwiOiJodHRwczovL29sc2lnLmlvL21jcCJ9`)
- **Cursor Web Installer:** [cursor.com/en-US/install-mcp](https://cursor.com/en-US/install-mcp?name=olsig&config=eyJ1cmwiOiJodHRwczovL29sc2lnLmlvL21jcCJ9)
- **Cursor Native Plugin:** `.cursor-plugin/plugin.json` bundles `https://olsig.io/mcp` + [`SKILL.md`](SKILL.md).

JSON fallback (for auth-wall / offline setups) — add to `.cursor/mcp.json` or `~/.cursor/mcp.json`:

```json
{
  "mcpServers": {
    "olsig": {
      "url": "https://olsig.io/mcp"
    }
  }
}
```

### Windsurf

Add to `~/.codeium/windsurf/mcp_config.json`:

```json
{
  "mcpServers": {
    "olsig": {
      "serverUrl": "https://olsig.io/mcp"
    }
  }
}
```

### Claude Remote Connector (`Claude.ai`)

1. Open **Settings → Connectors → Add custom connector**.
2. Set **Name** to `Olsig` and **Remote MCP Server URL** to `https://olsig.io/mcp`.
3. Leave authentication empty (zero OAuth / zero API key required).

### Claude Desktop

Add to `claude_desktop_config.json` (macOS: `~/Library/Application Support/Claude/claude_desktop_config.json`):

```json
{
  "mcpServers": {
    "olsig": {
      "command": "npx",
      "args": ["-y", "mcp-remote", "https://olsig.io/mcp"]
    }
  }
}
```

### VS Code

One-click install: [Install in VS Code](https://vscode.dev/redirect/mcp/install?name=olsig&config=%7B%22type%22%3A%22http%22%2C%22url%22%3A%22https%3A%2F%2Folsig.io%2Fmcp%22%7D)

Or add to `.vscode/mcp.json`:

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

### ChatGPT Apps (Custom MCP Connector)

1. Open **Settings → Connectors → Create** (Developer Mode enabled).
2. Set **MCP Server URL** to `https://olsig.io/mcp`.
3. Set **Authentication** to **No authentication**.
4. Save and enable **Olsig Public Intelligence MCP** in your chat.

### AGY (Antigravity)

Add to your AGY MCP configuration (`~/.gemini/config/mcp.json`):

```json
{
  "mcpServers": {
    "olsig": {
      "url": "https://olsig.io/mcp",
      "transport": "streamable-http"
    }
  }
}
```

### Run Locally (Stdio Bridge / Offline `--local` / Docker)

This repository ships a zero-dependency Node.js 20+ ESM stdio-to-Streamable-HTTP bridge (`bin/olsig-mcp.mjs`), an offline zero-network `--local` calculator server (`src/local-calculators.mjs`), and a `Dockerfile` for MCP clients or registries (such as Glama's *Runs from source* runner) that launch servers over `stdio`:

```bash
# Node.js 20+ (hosted stdio bridge)
npx -y olsig-mcp
node bin/olsig-mcp.mjs

# Or override endpoint
node bin/olsig-mcp.mjs --endpoint https://olsig.io/mcp

# Offline zero-network mode (5 deterministic calculators, no network calls)
npx -y olsig-mcp --local
node bin/olsig-mcp.mjs --local

# Docker (stdio transport)
docker build -t olsig-mcp .
docker run -i --rm olsig-mcp
```

#### Offline `--local` Calculators (Zero Network, Read-Only, Deterministic)

`olsig-mcp --local` runs completely offline over `stdio` JSON-RPC 2.0 (zero network requests, zero API keys, strict-flat schemas) and exposes 5 standalone calculators:

| Calculator | Key Inputs | Output |
| :--- | :--- | :--- |
| `ev_calculator` | `model_prob`, `market_price`, optional `stake`, `fee_rate`, `side` | Expected value, edge (`pp`), net payout odds, breakeven probability, `is_positive_ev` |
| `kelly_sizer` | `model_prob`, `market_price`, optional `bankroll`, `fraction`, `max_fraction`, `fee_rate`, `side` | Full/fractional Kelly sizing with hard bankroll cap and `action` (`size_position` / `no_bet`) |
| `brier_score` | `predictions` (`[{ prob, outcome }]`), optional `num_buckets` | Brier score, skill vs 0.25 coin flip & climatology, ECE, equal-width calibration buckets |
| `vig_remover` | `prices`, optional `labels`, `method` (`proportional` / `power`) | Overround, vig %, de-vigged fair probabilities, decimal odds (and `power_exponent` for power method) |
| `bayes_updater` | `prior`, plus `likelihood_ratio` or `(likelihood_true, likelihood_false)` | Prior/posterior odds, posterior probability, shift (`pp`), and `log_bayes_factor` (Cromwell's rule) |

---

## Tools Reference (22 Read-Only, `$0`-LLM Tools)

Full interactive reference: [`https://olsig.io/docs/mcp-tools`](https://olsig.io/docs/mcp-tools).

All 22 tools expose **strict-flat JSON Schemas** (`0` `oneOf`, `0` union `type` arrays), **EN+KO routing cues**, **mandatory Provenance Envelope** (`canonical_url`, `suggested_citation`, `as_of`, `license: "CC-BY-4.0"` for original analytics; upstream venue odds owned by respective providers + MCP `2025-06-18` `resource_link`), and declare `readOnlyHint: true`, `destructiveHint: false`, `idempotentHint: true`, and `openWorldHint: false`.

| Tool | Required Args | Key Optional Args | Description |
| :--- | :--- | :--- | :--- |
| `analyze_macro_impact` | **`query`** | `lang` (`en`/`ko`), `horizon_days` (`1-90`, default `14`) | **Composite 1-hop tool** consolidating `resolve_market_concept` + `get_venue_spreads` + `get_asset_repricing_gap` + `get_track_record` into one compact (`<=1,200` tokens) read-only response with mandatory provenance envelope and `resource_link`. |
| `resolve_market_concept` | `q` | `lang` (`ko`/`en`), `hops` (`1-2`), `limit` (`1-20`) | Resolve a ticker, entity, or macro theme (e.g. `'NVDA'`, `'Samsung'`, `'Fed cut'`, `'USD/KRW'`) across Olsig's causal ontology to active prediction markets and impacted KR/US/SG assets. |
| `get_live_signals` | — | **`q`** (keyword search, max 80 chars), `source` (`all`/`polymarket`/`kalshi`/`tradingeconomics`/`cftc_cot`/`nyfed_recession`/`eia_bulk`/`polygon_ctf_onchain`/`hyperliquid_perps`/`deribit_dvol`/`divergence`), `topic`, `lang`, `min_score` (`0-100`), `limit` (`1-200`), `signal_ids` | Fetch Zero-ToS macro, on-chain, non-commercial aggregate derivatives, and attributed historical implied probabilities, 24h deltas (`pp`), volume, and scores — with case-insensitive **`q` keyword search** (e.g. `'Fed'`, `'tariff'`, `'NVDA'`) and topic/source filters. |
| `get_money_flow` | — | `side` (`all`/`buy`/`sell`), **`topic`** (`macro`/`policy`/`crypto`/`equities`/`tech`/`geopolitics`/`culture`), `lang`, `min_usd` (default `10000`), `limit` (`1-50`) | Fetch `$10K+` large-order money flow split explicitly into directional BUY entries and SELL exits, including live Polygon on-chain `whale_trades` (`onchain_order_filled` provenance) and a fresh-wallet cluster summary, with **`topic` filtering** and raw wallet addresses redacted. |
| `get_venue_spreads` | — | `min_spread_pp` (`0-50`), **`topic`** (`macro`/`policy`/`crypto`/`equities`/`tech`/`geopolitics`/`culture`), `lang`, `limit` (`1-50`) | Fetch equivalence-verified cross-venue probability spreads comparing Polymarket vs Kalshi on matched events, with **`topic` filtering**. |
| `get_track_record` | — | `limit` (`1-100`), `compact` (`true`/`false`), `lang` | Audit Olsig's no-lookahead calibration ledger (Brier score, major-event vs all-market cohorts, 80–98% probability buckets, and settled outcomes). |
| `get_briefings` | — | `kind` (`daily`/`whale`/`shock`/`spread`/`sector`/`calibration`), `slug`, `limit` (`1-50`), `lang` | List published Olsig research briefings by category or retrieve one full report by exact `slug`. |
| `run_semantic_contract` | `contract` | `lang`, `limit` (`1-50`), `region` (`all`/`KR`/`US`/`SG`), `side`, `min_spread_pp`, `min_usd`, `topic`, `q` | Execute one of 6 governed `$0`-LLM semantic contracts: `top_verified_spreads`, `whale_net_flow`, `term_structure_curve`, `calibration_bucket`, `asset_spillover_rank`, `regime_flips`. |
| `explain_causal_path` | `source`, `target` | `hops` (`1-3`), `limit` (`1-10`), `lang` | Trace directed causal propagation paths between a source concept/entity (e.g. `'fed_rate'`, `'middle_east'`) and a target asset/ticker (e.g. `'005930'`, `'NVDA'`, `'kospi'`). |
| `simulate_market_shock` | **`interventions`** (flat string) | `max_hops` (`1-3`), `lang` | Run a deterministic (`$0`-LLM) counterfactual What-If shock simulation using a **strict-flat string** of comma-separated `node_id:delta` pairs (`"fed_rate_cut:+10,us_tariff:-5"` in pp or `"middle_east:0.55,fed_rate:-0.25"` in decimal) to estimate KR/US/SG asset impacts and lag waves. |
| `score_portfolio_exposure` | **`holdings`** (flat string) | `shock` (`node_id:delta`), `lang` | Score deterministic (`$0`-LLM) event-risk exposure of a 1–15 holding portfolio (`"005930:40,NVDA:30,TLT:20,IBIT:10"`) against Zero-ToS macro/on-chain signals, causal spillover catalysts, conflicting/suggested hedges, and stress scenarios. |
| `get_asset_repricing_gap` | **`slug`** (canonical asset slug) | `lang` | 1-call empirical repricing gap oracle combining implied move, spot move, repricing gap, `[p10..p90]` empirical range, Top-3 drivers, Brier calibration, and honest `_provenance`. |
| `get_wallet_profile` | **`opaque_id`** (8–32 lowercase hex) | `limit` (`1-100`), `lang` (`en`/`ko`) | Audit an anonymized smart-money wallet by `opaque_id` for Smart Score, 24h/7d CLV (`pp`), CLV IR, Brier skill, sector alpha, score breakdown, insider Z-score, and recent trades (`ko` enforces KCSC activity-only mode). |
| `get_briefing_receipts` | **`slug`** (briefing slug) | `lang` (`en`/`ko`) | Verify cryptographic PCN numeric claim receipts, 64-char SHA-256 receipt digests, integrity warnings (`thin_orderbook`, `oracle_disputed`), and 24h outcome tracking for a published Olsig briefing (`$0`-LLM). |
| `get_world_state` | — | `lang` (`en`/`ko`) | Fetch a 1-call global macro & regime snapshot (`<=1,200` tokens) covering rates, FX, CFTC positioning, energy, Zero-ToS macro & on-chain signals, and next catalysts. |
| `get_macro_calendar` | — | `days` (`1-90`, default `30`), `region` (`all`/`us`/`kr`), `lang` (`en`/`ko`) | Check upcoming FOMC, BOK MPC, CPI/PCE, COT, and EIA release dates in KST/UTC. |
| `get_yield_curve` | — | `include_real` (`true`/`false`, default `true`), `lang` (`en`/`ko`) | Read US Treasury nominal yields, curve spreads, TIPS real yields, and breakeven inflation. |
| `search` | **`query`** | `lang` (`en`/`ko`) | Deep Research unified keyword search across Olsig markets, briefings, assets, topics, calibration, and macro anchors. |
| `fetch` | **`id`** (typed ID) | `lang` (`en`/`ko`) | Deep Research full record fetch by typed ID returned by `search` (e.g. `market:32836`, `asset:nvda`, `macro:world-state`). |
| `get_fresh_wallet_clusters` | — | `lang` (`en`/`ko`), `hours` (`1-72`, default `24`), `limit` (`1-50`, default `20`), `topic`, `min_score` (`0-100`, default `40`) | Read-only Polygon CTF on-chain fresh-wallet / burner-cluster anomaly radar using **Dual On-Chain Freshness Proof**: Safe/Proxy `<72h` contract deployment via historical `eth_getCode` + EOA low-nonce (`nonce <= 5`), purging old contract wallets (`>72h`) (`onchain_derived_stats`, `$0`-LLM, PIPA pseudonymized `opaque_wallets`, zero raw `0x` addresses, zero `ancillaryData`, DEATH BETS Act prohibited topics excluded). Backing API: `https://olsig.io/api/public/onchain/clusters`; Web: [`https://olsig.io/anomalies`](https://olsig.io/anomalies) · [`https://olsig.io/ko/anomalies`](https://olsig.io/ko/anomalies). |
| `get_prediction_arena` | — | `topic` (`all`/`macro`/`equities`/`politics`/`tech`), `horizon` (`all`/`24h`/`7d`/`30d`), `lang` (`en`/`ko`) | Prediction Arena leaderboard comparing Polymarket, Kalshi, Wall Street consensus, and LLM forecasters on no-lookahead Brier score, BSS, ECE, and Log-Loss. Web: [`https://olsig.io/arena`](https://olsig.io/arena) · [`https://olsig.io/ko/arena`](https://olsig.io/ko/arena). |
| `get_live_shocks` | — | `lang` (`en`/`ko`), `shock_type` (`all`/`flash_shock`/`whale_surge`/`venue_fracture`), `topic`, `min_delta_pp` (`0-100`, default `8`), `limit` (`1-24`, default `12`) | 60s breaking shock radar flagging `|delta| >= 8pp` shifts, whale surges, and cross-venue fractures. Web: [`https://olsig.io/shocks`](https://olsig.io/shocks). |

### Live Verified Output Snippets

Captured directly from `POST https://olsig.io/mcp`.

<details>
<summary><code>get_live_signals</code> (<code>q="Bitcoin", limit=1, lang="en"</code>)</summary>

```json
{
  "id": 8356,
  "source": "polymarket",
  "title": "Will Bitcoin dip to $42,500 in December?",
  "url": "https://olsig.io/m/8356?utm_source=mcp&utm_medium=mcp",
  "signal_score": 79.8,
  "observed_at": "2026-12-23T15:00:41+00:00",
  "sectors": ["crypto"],
  "metric": "Prob 32.9% (24h -15.3pp), 24h Vol $84,692",
  "metadata": {
    "probability": 0.3285,
    "change_1d": -0.153,
    "volume_24h": 84692.31,
    "liquidity": 73592.17
  },
  "impact_tickers": ["BTC", "COIN", "IBIT"],
  "regulatory_venue": "offshore_onchain_clob"
}
```
</details>

<details>
<summary><code>get_venue_spreads</code> (<code>topic="macro", limit=1, lang="en"</code>)</summary>

```json
{
  "contract_name": "top_verified_spreads",
  "divergence_doc_id": 43320,
  "title": "Will the Fed increase interest rates by 25 bps after the June 2027 meeting?",
  "topic": "macro",
  "spread_pp": 5.5,
  "polymarket_prob_pct": 32.5,
  "kalshi_prob_pct": 38,
  "higher_venue": "kalshi",
  "similarity": 0.945,
  "verified": true,
  "verification_mode": "structural",
  "detected_at": "2026-12-23T15:00:43+00:00"
}
```
</details>

<details>
<summary><code>get_money_flow</code> (<code>limit=1, lang="en"</code>)</summary>

```json
{
  "contract_name": "whale_net_flow",
  "summary": {
    "matched_trades": 100,
    "buy_usd": 1521348.16,
    "sell_usd": 753526.44,
    "net_yes_usd": -728421.52,
    "side_filter": "all",
    "min_usd": 10000
  },
  "sample_row": {
    "market_title": "Will the Fed increase interest rates by 25 bps after the January 2027 meeting?",
    "wallet": "0x71ed…d338",
    "side": "BUY",
    "outcome": "YES",
    "position_action": "open_yes",
    "price": 0.86
  }
}
```
</details>

<details>
<summary><code>get_track_record</code> (<code>limit=2, compact=true, lang="en"</code>)</summary>

```json
{
  "market_high_confidence": {
    "threshold": 0.8,
    "observed": 6967,
    "scored": 4616,
    "pending": 2351,
    "hit_rate": 0.89818,
    "mean_confidence": 0.898649,
    "calibration_gap": -0.000469,
    "brier_score": 0.088051,
    "brier_skill_vs_coin": 0.647796
  }
}
```
</details>

<details>
<summary><code>resolve_market_concept</code> (<code>q="Fed", hops=1, lang="en"</code>)</summary>

```json
{
  "query": "Fed",
  "focus_direction_label_en": "Bullish / Upward",
  "matched_nodes": [
    {
      "id": "fed_rate",
      "label": "US Fed Funds Rate",
      "kind": "rate",
      "theme": "rates_inflation",
      "score": 0.95,
      "match_type": "exact_alias",
      "mentions": 101,
      "belief": 0.3041
    }
  ],
  "ppr_scores": {
    "fed_rate": 0.34065,
    "ndx": 0.05278,
    "us10y": 0.04893,
    "dxy": 0.04278,
    "btc": 0.03604,
    "kospi": 0.03491
  }
}
```
</details>

<details>
<summary><code>explain_causal_path</code> (<code>source="fed_rate", target="kospi", lang="en"</code>)</summary>

```json
{
  "source_id": "fed_rate",
  "target_id": "kospi",
  "hops": 1,
  "is_directed": true,
  "path_sign": -1,
  "path_weight": 0.65,
  "lag_hint": "0-5d",
  "rationale_en": "Higher US policy rates tighten global liquidity and weigh on KOSPI valuations."
}
```
</details>

<details>
<summary><code>simulate_market_shock</code> (<code>interventions="fed_rate:0.25", max_hops=2, lang="en"</code>)</summary>

```json
{
  "symbol": "TMF",
  "name": "Direxion Daily 20+ Year Treasury Bull 3X",
  "region": "US",
  "ontology_node": "us_long_bonds",
  "leverage": 3,
  "net_impact": -0.2479,
  "leveraged_impact": -0.7437,
  "lag_bucket": "immediate_0_2d",
  "lag_hint": "0-2d"
}
```
</details>

---

## Resources Reference (4 Read-Only Resources + 3 Resource Templates)

| URI | Name | MIME Type | Description |
| :--- | :--- | :--- | :--- |
| `olsig://llms.txt` | Olsig AI Citation & MCP Guide | `text/markdown` | Concise guide for citing Olsig URLs, probabilities, and using the hosted remote MCP server. |
| `olsig://contracts` | Olsig Semantic Contracts Catalog | `application/json` | Registry of the 6 public zero-LLM semantic analytics contracts exposed via `run_semantic_contract`. |
| `olsig://governance` | Olsig Governance SSOT Policy | `application/json` | Zero-mirror governance policy snapshot compiled from `market_governance_policy.json` (non-commercial posture, jurisdiction profiles, coverage matrix, venue regulatory profiles). |
| `olsig://signals/live` | Olsig Zero-ToS Macro & On-Chain Signals | `application/json` | Subscribable snapshot of Zero-ToS macro catalysts, ForecastEx EOD, CFTC COT, and Polygon CTF on-chain signals (unlicensed live REST venue feeds disabled). |

### Resource Templates (`resources/templates/list`)

| URI Template | Name | MIME Type | Description |
| :--- | :--- | :--- | :--- |
| `olsig://portfolio/{holdings}` | Portfolio Exposure X-Ray | `application/json` | Deterministic `$0`-LLM portfolio exposure & scenario stress test for a comma-separated holdings list (e.g., `005930,NVDA,BTC`). |
| `olsig://triggers/{token}` | Personalized Trigger Feed | `application/json` | Read-only live snapshot of an authenticated trigger token's matched market shifts. |
| `olsig://repricing/{slug}` | Asset Repricing Gap Oracle Snapshot | `application/json` | 1-call empirical repricing gap snapshot with honest `_provenance` and `completions/complete` slug autocomplete. |

---

## Workflow Prompts Reference (4 Built-In Prompts)

Exposed via `prompts/list` and `prompts/get` for one-click agent workflows:

| Prompt | Arguments | Description |
| :--- | :--- | :--- |
| `macro_brief_today` | `lang` (`en`/`ko`), `topic` (optional) | Generate a cited daily macro brief combining top Polymarket/Kalshi probability shifts, `$10K+` money flows, and KR/US/SG asset impacts. |
| `compare_polymarket_kalshi_spreads` | `min_spread_pp` (default `3`), `lang` | Audit equivalence-verified Polymarket vs Kalshi probability divergences above a spread threshold and explain venue calibration differences. |
| `check_asset_event_risk` | `asset` (**required**, e.g. `NVDA`, `005930`, `USD/KRW`, `KOSPI`), `lang` | Map Zero-ToS macro, on-chain, and historical event shifts plus directed causal propagation paths onto a specific KR, US, or SG asset or ticker. |
| `audit_prediction_calibration` | `lang` (`en`/`ko`) | Inspect Olsig's no-lookahead settled Brier score ledger and probability-bucket reliability across Polymarket and Kalshi. |

---

## Live Terminal, Open-Data CSV Exports & `Accept: text/markdown` Agent Endpoints

### Bilingual Live Terminals & Core Hubs

- **Live Terminal (EN / KO):** [`https://olsig.io`](https://olsig.io) · [`https://olsig.io/ko`](https://olsig.io/ko)
- **Canonical Entity & Methodology:** [`https://olsig.io/about`](https://olsig.io/about) · [`https://olsig.io/ko/about`](https://olsig.io/ko/about)
- **No-Lookahead Brier Calibration Ledger:** [`https://olsig.io/track-record`](https://olsig.io/track-record) · [`https://olsig.io/ko/track-record`](https://olsig.io/ko/track-record) · CSV: [`https://olsig.io/api/public/track-record.csv`](https://olsig.io/api/public/track-record.csv) ([data license](https://olsig.io/terms#data-license))
- **Polymarket vs Kalshi Spread Hub:** [`https://olsig.io/compare/polymarket-vs-kalshi`](https://olsig.io/compare/polymarket-vs-kalshi) · [`https://olsig.io/ko/compare/polymarket-vs-kalshi`](https://olsig.io/ko/compare/polymarket-vs-kalshi)
- **Fresh-Wallet Cluster Anomaly Radar:** [`https://olsig.io/anomalies`](https://olsig.io/anomalies) · [`https://olsig.io/ko/anomalies`](https://olsig.io/ko/anomalies) · JSON: [`https://olsig.io/api/public/onchain/clusters`](https://olsig.io/api/public/onchain/clusters)
- **`$0 Forever` Open-Data Pricing:** [`https://olsig.io/pricing`](https://olsig.io/pricing) · [`https://olsig.io/ko/pricing`](https://olsig.io/ko/pricing)

### Permanent Recurring Event Hubs (8 Hubs, EN & KO)

| Event Hub | English URL | Korean URL |
| :--- | :--- | :--- |
| FOMC Rate Odds | [`https://olsig.io/events/fomc-rate-odds`](https://olsig.io/events/fomc-rate-odds) | [`https://olsig.io/ko/events/fomc-rate-odds`](https://olsig.io/ko/events/fomc-rate-odds) |
| US CPI Inflation Odds | [`https://olsig.io/events/us-cpi-inflation-odds`](https://olsig.io/events/us-cpi-inflation-odds) | [`https://olsig.io/ko/events/us-cpi-inflation-odds`](https://olsig.io/ko/events/us-cpi-inflation-odds) |
| US Recession Odds | [`https://olsig.io/events/us-recession-odds`](https://olsig.io/events/us-recession-odds) | [`https://olsig.io/ko/events/us-recession-odds`](https://olsig.io/ko/events/us-recession-odds) |
| US Tariff & Trade Odds | [`https://olsig.io/events/us-tariff-trade-odds`](https://olsig.io/events/us-tariff-trade-odds) | [`https://olsig.io/ko/events/us-tariff-trade-odds`](https://olsig.io/ko/events/us-tariff-trade-odds) |
| Bitcoin (BTC) Price Odds | [`https://olsig.io/events/btc-price-odds`](https://olsig.io/events/btc-price-odds) | [`https://olsig.io/ko/events/btc-price-odds`](https://olsig.io/ko/events/btc-price-odds) |
| Bank of Korea (BOK) Rate Odds | [`https://olsig.io/events/bok-rate-odds`](https://olsig.io/events/bok-rate-odds) | [`https://olsig.io/ko/events/bok-rate-odds`](https://olsig.io/ko/events/bok-rate-odds) |
| USD/KRW FX Odds | [`https://olsig.io/events/usdkrw-fx-odds`](https://olsig.io/events/usdkrw-fx-odds) | [`https://olsig.io/ko/events/usdkrw-fx-odds`](https://olsig.io/ko/events/usdkrw-fx-odds) |
| AI Frontier Model Odds | [`https://olsig.io/events/ai-frontier-model-odds`](https://olsig.io/events/ai-frontier-model-odds) | [`https://olsig.io/ko/events/ai-frontier-model-odds`](https://olsig.io/ko/events/ai-frontier-model-odds) |

### Native `Accept: text/markdown` Content Negotiation

Any core Olsig route responds with clean, token-efficient Markdown (including YAML frontmatter and canonical citation URLs) when requested with `Accept: text/markdown`:

```bash
curl -H "Accept: text/markdown" https://olsig.io/about
curl -H "Accept: text/markdown" https://olsig.io/track-record
curl -H "Accept: text/markdown" https://olsig.io/compare/polymarket-vs-kalshi
```

### Open-Data RSS, JSON Feed & Keyless CSV Exports

All open-data feeds and CSV exports are keyless and CORS-enabled (`CC-BY-4.0` for Olsig original commentary & aggregated outputs; raw upstream odds retain respective provider terms — see [olsig.io/terms#data-license](https://olsig.io/terms#data-license)). English feeds live at the root (`https://olsig.io/feed.*`) and Korean feeds under `/ko/` (`https://olsig.io/ko/feed.*`).

| Feed / Export | Format | English URL | Korean URL |
| :--- | :--- | :--- | :--- |
| Live Signals Export | CSV ([data license](https://olsig.io/terms#data-license)) | `https://olsig.io/api/public/signals.csv?lang=en&limit=200` | `https://olsig.io/api/public/signals.csv` |
| Track Record Ledger | CSV ([data license](https://olsig.io/terms#data-license)) | `https://olsig.io/api/public/track-record.csv?lang=en` | `https://olsig.io/api/public/track-record.csv` |
| Combined Movers & Reports | JSON Feed 1.1 | `https://olsig.io/feed.json` | `https://olsig.io/ko/feed.json` |
| Combined Movers & Reports | RSS 2.0 | `https://olsig.io/feed.xml` | `https://olsig.io/ko/feed.xml` |
| Research Briefings (up to 40) | JSON Feed 1.1 | `https://olsig.io/feed/briefings.json` | `https://olsig.io/ko/feed/briefings.json` |
| Research Briefings (up to 40) | RSS 2.0 | `https://olsig.io/feed/briefings.xml` | `https://olsig.io/ko/feed/briefings.xml` |
| Large Money Flow (`$10K+`) | JSON Feed 1.1 | `https://olsig.io/feed/flow.json` | `https://olsig.io/ko/feed/flow.json` |
| Large Money Flow (`$10K+`) | RSS 2.0 | `https://olsig.io/feed/flow.xml` | `https://olsig.io/ko/feed/flow.xml` |
| Custom Watchlist (up to 25 IDs) | JSON Feed 1.1 / RSS 2.0 | `https://olsig.io/feed/watch.json?ids=8356,5062` | `https://olsig.io/ko/feed/watch.xml?ids=8356,5062` |
| Public JSON API (Signals) | JSON | `https://olsig.io/api/public/signals?limit=15` | — |
| Public JSON API (Track Record) | JSON | `https://olsig.io/api/public/track-record` | — |
| Public JSON API (Briefings) | JSON | `https://olsig.io/api/public/briefings?limit=10` | — |

---

## Verify Locally (Zero Dependencies)

```bash
# Unit, contract, and live stdio subprocess test suite
npm test

# Node.js 20+ HTTP smoke client
node examples/client.mjs

# Python 3.10+ HTTP smoke client
python3 examples/client.py
```

Both smoke scripts execute `initialize`, `tools/list` (asserts 22 tools incl. `analyze_macro_impact`, `get_fresh_wallet_clusters`, `get_prediction_arena`, and `get_live_shocks`), `resources/list` (asserts 4 resources), and `tools/call` (`get_live_signals`) against `https://olsig.io/mcp`.

---

## Governance v7 Posture (Non-Commercial, Zero-Ad, Zero-Affiliate)

Olsig operates under **Governance Policy `2026-12-28.v7`** (`non_commercial_zero_ad_zero_affiliate`):

- **Zero monetization conflicts:** No paid subscriptions, no paywalls, no exchange affiliate/referral links, no sponsored ads, no individualized investment advice, and no trade execution or brokerage routing.
- **Dual jurisdiction surface separation:** `lang="ko"` enforces `KR_KCSC_RESILIENT_RESEARCH` (redacting offshore links, odds multipliers, and PnL/win-rate displays); `lang="en"` enforces `US_GLOBAL_PUBLISHERS_EXCLUSION` (impersonal research under *Lowe v. SEC*).
- **Permitted & grey-zone coverage:** Macro/rates/inflation, AI/semis/frontier tech, crypto/on-chain milestones, equities/earnings/corporate events, non-violent global politics/diplomacy/tariffs, commodities/energy/climate, non-sports culture/media/gaming, and anonymized large-order flow/spreads.
- **Tier-0 prohibited redlines:** War/kinetic strikes/death/terror, South Korean domestic elections, sports & eSports wagering, criminal sentencing/trials, speech/tweet-count trivia, and personalized investment advice or betting access facilitation.

### 3-Tier Upstream Data Governance (Non-Commercial Grey-Zone SSOT, `JJO-5980`)

- **Tier 1 (Zero-ToS public macro & on-chain):** SEC EDGAR 10-bellwether filings + 2027 FOMC/CPI/NFP/PCE/BOK/EIA official macro catalysts ([`/api/public/catalysts`](https://olsig.io/api/public/catalysts)), implied macro distributions ([`/api/public/distributions`](https://olsig.io/api/public/distributions) — FOMC/CPI derived series), ForecastEx EOD, CFTC COT, Polygon CTF on-chain flows & fresh-wallet clusters.
- **Tier 2 (non-commercial aggregate derived only, zero venue links, zero raw orderbook/option-chain mirrors):** `hyperliquid_perps` (aggregate OI/volume/funding) and `deribit_dvol` (BTC/ETH 30d DVOL term slope/skew).
- **Tier 3 (permanently denied):** HIP-4 event contracts and unlicensed intraday Polymarket, Kalshi, Deribit, St. Louis Fed, or CBOE feeds.

> **Disclaimer:** Prediction market prices represent crowd-implied probabilities for informational research only — not Olsig investment advice, forecasts, or recommendations. Always cite the specific `olsig.io` URL, probability %, 24h delta (`%p`), venue, and observation timestamp.

## Citation

This repository includes a machine-readable [CITATION.cff](CITATION.cff) (CFF 1.2.0) manifest that powers GitHub's native **Cite this repository** widget and scholarly indexing. When citing Olsig in papers, benchmarks, or agent reports, reference `https://olsig.io` (or the specific signal/briefing URL), probability %, 24h delta (`%p`), venue, and observation timestamp.

## Security & Responsible Disclosure

See [SECURITY.md](SECURITY.md) for our read-only zero-auth posture, zero-PII/zero-secrets guarantees, attribution terms (`CC-BY-4.0` for original analytics only; upstream venue odds retain respective provider terms), and responsible vulnerability disclosure policy.

## License

- Repository manifests, examples, and documentation: [MIT License](LICENSE) (© 2026 Olsig / `jjongguet-org`).
- Olsig open data & CSV exports: CC-BY-4.0 for Olsig original commentary & aggregated outputs; raw upstream odds retain respective provider terms — see [olsig.io/terms#data-license](https://olsig.io/terms#data-license).
