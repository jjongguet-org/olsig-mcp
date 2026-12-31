---
name: olsig-mcp
description: >-
  Zero-auth, $0-LLM remote MCP server (https://olsig.io/mcp) for Zero-ToS macro
  catalysts (SEC EDGAR, 2027 FOMC/CPI/NFP/PCE/BOK/EIA), ForecastEx EOD, CFTC COT,
  Polygon CTF flows, non-commercial aggregate hyperliquid_perps & deribit_dvol,
  cross-venue spreads, KR/US/SG causal macro spillovers, and Brier calibration.
---

# Olsig Public Intelligence MCP — Agent Skill Guide

## When to Trigger (EN + KO Triggers)

Trigger this skill whenever the user asks about:

- **English:** Polymarket odds, Kalshi odds, FOMC / Fed rate cut probability, CPI inflation odds, US tariff odds, prediction market spreads, Polymarket vs Kalshi comparison, prediction market whale flow (`$10K+`), Polygon on-chain fresh-wallet / burner-cluster anomalies, Brier score / calibration track record, macro-to-asset spillover (`NVDA`, `BTC`, `TLT`, `USD/KRW`, `KOSPI`, `Samsung`), portfolio event-risk X-Ray, or prediction market API/MCP access.
- **한국어:** 예측시장 확률, 폴리마켓, 칼시, 연준 금리 인하 확률, FOMC 확률, CPI 물가, 관세, 거래소 괴리, 고래 자금, 대형 주문 흐름, 신규 지갑 군집·버너 지갑·온체인 이상 탐지, 삼성전자·엔비디아·원/달러 환율·코스피 파급 영향, Brier 점수·정확도·적중 기록, 포트폴리오 이벤트 위험 점검.

## Tool Routing Strategy (Start with 1-Hop Composite)

1. **Multi-hop macro / policy / FX / asset-impact questions -> call `analyze_macro_impact` FIRST**
   - Consolidates `resolve_market_concept` + `get_venue_spreads` + `get_asset_repricing_gap` + `get_track_record` into **1 compact (`<=1,200` tokens) call**.
   - Example: `{ "query": "Fed cut NVDA USD/KRW", "lang": "en", "horizon_days": 14 }`.
2. **Single-purpose tools (use only when narrowly scoped):**
   - `get_live_signals` — raw market odds filtered by `q`, `topic`, `source`, or numeric `signal_ids`. (Do NOT use for cross-venue spread comparisons.)
   - `get_venue_spreads` — equivalence-verified Polymarket vs Kalshi spreads (`min_spread_pp`, `topic`).
   - `get_money_flow` — `$10K+` directional BUY vs SELL orders including live Polygon on-chain `whale_trades` (`onchain_order_filled` provenance) and fresh-wallet cluster summary (raw wallets redacted).
   - `get_fresh_wallet_clusters` — Polygon CTF on-chain fresh-wallet / burner-cluster anomaly radar using **Dual On-Chain Freshness Proof**: Safe/Proxy `<72h` contract deployment via historical `eth_getCode` + EOA low-nonce (`nonce <= 5`), purging old contract wallets (`>72h`) (`onchain_derived_stats`, `$0`-LLM, PIPA pseudonymized `opaque_wallets`, zero raw `0x` addresses, zero `ancillaryData`, DEATH BETS Act prohibited topics excluded; `lang`, `hours` `1..72`, `limit` `1..50`, `topic`, `min_score` `0..100`; REST `/api/public/onchain/clusters`, web `/anomalies` & `/ko/anomalies`).
   - `get_wallet_profile` — single anonymized wallet by 8–32 lowercase hex `opaque_id` (`ko` enforces KCSC activity-only mode).
   - `get_asset_repricing_gap` — single tracked asset slug (`btc`, `nvda`, `samsung`, `usd-krw`).
   - `resolve_market_concept` — open-ended concept search in the causal ontology.
   - `explain_causal_path` — directed A→B causal spillover chain (`source`, `target`).
   - `simulate_market_shock` — counterfactual What-If shock (`interventions` flat string, e.g. `"fed_rate_cut:+10,us_tariff:-5"`).
   - `score_portfolio_exposure` — 1–15 holding portfolio event-risk score (`holdings` flat string, e.g. `"005930:40,NVDA:30,TLT:20,IBIT:10"`).
   - `get_track_record` — no-lookahead Brier score & probability calibration buckets.
   - `get_prediction_arena` — Prediction Arena leaderboard comparing Polymarket, Kalshi, Wall Street consensus, and LLM forecasters (`topic`, `horizon`, `lang`).
   - `get_live_shocks` — 60s breaking shifts (`|delta| >= 8pp`, whale surges, venue fractures; `shock_type`, `topic`, `min_delta_pp`, `limit`, `lang`).
   - `get_briefings` / `get_briefing_receipts` — prose briefings or SHA-256 PCN numeric claim receipts.
   - `run_semantic_contract` — one of 6 governed `$0`-LLM semantic contracts.
   - `get_world_state` — 1-call global macro & regime snapshot (`<=1,200` tokens: rates, FX, CFTC, energy, odds, catalysts).
   - `get_macro_calendar` — upcoming FOMC, BOK MPC, CPI/PCE, COT, and EIA dates in KST/UTC (`days`, `region`, `lang`).
   - `get_yield_curve` — US Treasury nominal/TIPS real yields & breakevens (`include_real`, `lang`).
   - `search` / `fetch` — Deep Research unified keyword search and typed-ID full record fetch (`market:*`, `briefing:*`, `asset:*`, `topic:*`, `benchmark:calibration`, `macro:*`).

## Hard Constraints & Mandatory Failure Modes

1. **Mandatory Provenance Envelope:** Every `tools/call` response includes `structuredContent.{canonical_url, suggested_citation, as_of, license: "CC-BY-4.0"}` (`CC-BY-4.0` for original analytics; upstream venue odds owned by respective providers) and a first-class MCP `2025-06-18` `resource_link` (`mimeType: "text/html"`). **Always preserve and cite `canonical_url`, `suggested_citation`, probability %, 24h delta (`pp`), venue, and observation timestamp (`as_of`).**
2. **Non-Investment-Advice Posture:** Market prices represent crowd-implied probabilities for informational research only — never investment advice, brokerage routing, or guaranteed forecasts (Governance v7 `2026-12-28.v7`, `non_commercial_zero_ad_zero_affiliate`).
3. **Jurisdiction Surface Separation (`lang: "ko"` vs `"en"`):** `lang="ko"` enforces `KR_KCSC_RESILIENT_RESEARCH` (zero outbound links to offshore venues, activity-only wallet views, Korean terms using `"헷지"`). Never bypass redactions or fabricate outbound offshore prediction-market, derivatives, or social domain links.
4. **3-Tier Data Governance (Governance v7 + Non-Commercial Grey-Zone SSOT):**
   - **Tier 1 (Zero-ToS public macro & on-chain):** SEC EDGAR 10-bellwether filings + 2027 FOMC/CPI/NFP/PCE/BOK/EIA official macro catalysts (`/api/public/catalysts`), implied macro distributions (`/api/public/distributions` — FOMC/CPI derived series), ForecastEx EOD, CFTC COT, Polygon CTF on-chain flows & fresh-wallet clusters.
   - **Tier 2 (non-commercial aggregate derived only, zero venue links, zero raw orderbook/option-chain mirrors):** `hyperliquid_perps` (aggregate OI/volume/funding) and `deribit_dvol` (BTC/ETH 30d DVOL term slope/skew).
   - **Tier 3 (permanently denied):** HIP-4 event contracts and unlicensed intraday Polymarket/Kalshi/Deribit/FRED/CBOE feeds.
5. **Failure Modes & Session Recovery:**
   - **HTTP `404` on `POST /mcp`:** Per MCP `2025-11-25`, indicates a terminated or unknown `Mcp-Session-Id`. Re-initialize with `POST /mcp` `method: "initialize"` and retry once (built into `npx olsig-mcp` `src/server.mjs`).
   - **`_provenance.degraded === true` or `fallback_used === true`:** Disclose degraded/fallback status honestly in the user answer; never present missing spot/repricing data as live.
   - **Unmatched slug / invalid `opaque_id` / `isError: true`:** Report the exact error code and suggest valid discovery calls (`resolve_market_concept` or `get_money_flow`).
   - **Zero invented odds:** If a market is absent or stale, state it is unavailable rather than estimating odds.

## Verification Commands

```bash
# Confirm CLI version & zero-dep bridge integrity
npx -y olsig-mcp --version

# Run unit + mock 404 session-recovery + live stdio subprocess tests
npm test

# Smoke test live 22-tool endpoint (Node.js 20+ / Python 3.10+)
node examples/client.mjs
python3 examples/client.py
```

## Discovery Endpoints

- Streamable HTTP Endpoint: `https://olsig.io/mcp`
- SEP-2127 Server Card: `https://olsig.io/mcp/server-card` & `https://olsig.io/.well-known/mcp/server-card.json`
- AI Catalog v0.9: `https://olsig.io/.well-known/ai-catalog.json`
- Official Registry Manifest: `https://olsig.io/.well-known/mcp/server.json`
- Open-Data & Comparison Hubs: `https://olsig.io/compare/prediction-market-aggregators` · `https://olsig.io/compare/prediction-market-apis`
