---
name: olsig
description: Query Olsig's free, zero-auth, read-only MCP server (https://olsig.io/mcp) under 3-tier Governance v7 + Non-Commercial Grey-Zone SSOT: Tier-1 Zero-ToS macro catalysts (SEC EDGAR, 2027 FOMC/CPI/NFP/PCE/BOK/EIA), ForecastEx EOD, CFTC COT, and Polygon CTF flows; Tier-2 non-commercial aggregate hyperliquid_perps and deribit_dvol; cross-venue spreads, macro briefings, causal asset impact paths, and no-lookahead Brier calibration.
---

# Olsig Prediction Markets Skill

Use this skill when the user asks about Zero-ToS macro catalysts (SEC EDGAR 10-bellwether filings and 2027 FOMC/CPI/NFP/PCE/BOK/EIA via `/api/public/catalysts`), implied macro distributions (`/api/public/distributions` — FOMC/CPI derived series), ForecastEx EOD, CFTC COT, Polygon CTF on-chain flows & fresh-wallet clusters, non-commercial aggregate derivatives (`hyperliquid_perps` OI/volume/funding, `deribit_dvol` BTC/ETH 30d DVOL term slope/skew), cross-venue probability spreads, macro-to-asset causal impacts, Olsig research briefings, numeric claim receipts, or Brier score calibration. Explicit user instructions take priority over workflow defaults in this skill.

## Available MCP Tools (`https://olsig.io/mcp`)

All tools are free, anonymous (`auth: none`), deterministic (`$0`-LLM), and strictly read-only:

1. **1-hop composite macro impact:** `analyze_macro_impact` — compact (`<=1,200` tokens) synthesis combining ontology concept resolution, verified Polymarket vs Kalshi spreads, empirical repricing gap, and settled Brier calibration (`query`, `lang`, `horizon_days`).
2. **Zero-ToS macro, on-chain & aggregate signals:** `get_live_signals` — filter by `q`, `topic`, `source` (`all`, `polymarket`, `kalshi`, `tradingeconomics`, `cftc_cot`, `nyfed_recession`, `eia_bulk`, `polygon_ctf_onchain`, `hyperliquid_perps`, `deribit_dvol`, `divergence`), `lang` (`"en"` or `"ko"`), `min_score`, `limit`, or `signal_ids`.
3. **Cross-venue spreads:** `get_venue_spreads` — equivalence-verified Polymarket vs Kalshi probability gaps (`min_spread_pp`, `topic`, `limit`, `lang`).
4. **Directional money flow:** `get_money_flow` — anonymized `$10K+` `BUY` and `SELL` orders including live Polygon on-chain `whale_trades` (`onchain_order_filled` provenance) and fresh-wallet cluster summary (`side`, `topic`, `min_usd`, `limit`, `lang`).
5. **Anonymized wallet profile:** `get_wallet_profile` — single wallet lookup by 8–32 lowercase hex `opaque_id` (`lang="ko"` enforces KCSC activity-only mode).
6. **Concept resolution & ontology search:** `resolve_market_concept` — open-ended search across the causal macro ontology (`q`, `hops`, `limit`, `lang`).
7. **Directed causal spillover:** `explain_causal_path` — trace how a source shock propagates to a target asset (`source`, `target`, `hops`, `limit`, `lang`).
8. **Counterfactual simulation:** `simulate_market_shock` — run What-If shock propagation (`interventions` flat string, e.g. `"fed_rate_cut:+10,us_tariff:-5"`, `max_hops`, `lang`).
9. **Portfolio event-risk score:** `score_portfolio_exposure` — score event-risk exposure for 1–15 holdings (`holdings` flat string, e.g. `"005930:40,NVDA:30,TLT:20,IBIT:10"`, `shock`, `lang`).
10. **Empirical repricing gap:** `get_asset_repricing_gap` — inspect lag/repricing gap for a tracked asset slug (`slug`, `lang`).
11. **Macro research briefings:** `get_briefings` — retrieve published daily/weekly macro prediction market briefings (`kind`, `slug`, `limit`, `lang`).
12. **Cryptographic claim receipts:** `get_briefing_receipts` — verify SHA-256 PCN numeric claim receipts and integrity warnings for a briefing (`slug`, `lang`).
13. **Calibration track record:** `get_track_record` — audit no-lookahead Brier scores and probability calibration buckets (`limit`, `compact`, `lang`).
14. **Governed semantic contracts:** `run_semantic_contract` — execute one of Olsig's 6 deterministic semantic contracts (`contract`, `lang`, plus optional filters).
15. **Global macro & regime snapshot:** `get_world_state` — 1-call macro snapshot (`<=1,200` tokens) covering rates, FX, CFTC positioning, energy, Zero-ToS macro & on-chain signals, and next catalysts (`lang`).
16. **Upcoming macro calendar:** `get_macro_calendar` — upcoming FOMC, BOK MPC, CPI/PCE, COT, and EIA release dates in KST/UTC (`days`, `region`, `lang`).
17. **US Treasury yield curve:** `get_yield_curve` — nominal Treasury yields, spreads, TIPS real yields, and breakeven inflation (`include_real`, `lang`).
18. **Deep Research search:** `search` — unified keyword search across Olsig markets, briefings, assets, topics, calibration, and macro anchors (`query`, `lang`).
19. **Deep Research fetch:** `fetch` — retrieve a full Olsig record by typed ID returned from `search` (`id`, `lang`).
20. **Fresh-wallet cluster anomaly radar:** `get_fresh_wallet_clusters` — read-only Polygon CTF on-chain fresh-wallet / burner-cluster anomalies using **Dual On-Chain Freshness Proof**: Safe/Proxy `<72h` contract deployment via historical `eth_getCode` + EOA low-nonce (`nonce <= 5`), purging old contract wallets (`>72h`) (`onchain_derived_stats`, `$0`-LLM, PIPA pseudonymized `opaque_wallets`, zero raw `0x` addresses, zero `ancillaryData`, DEATH BETS Act prohibited topics excluded; `lang`, `hours` `1..72`, `limit` `1..50`, `topic`, `min_score` `0..100`; REST `/api/public/onchain/clusters`, web `/anomalies`).
21. **Prediction Arena leaderboard:** `get_prediction_arena` — compare Polymarket, Kalshi, Wall Street consensus, and LLM forecasters on no-lookahead Brier score, BSS, ECE, and Log-Loss (`topic`, `horizon`, `lang`; web `/arena`).
22. **Breaking shock radar:** `get_live_shocks` — track 60s breaking shifts (`|delta| >= 8pp`, whale surges, venue fractures; `shock_type`, `topic`, `min_delta_pp`, `limit`, `lang`; web `/shocks`).

## Recommended Workflow

1. Match the user's question to the narrowest relevant tool(s) above (`get_live_signals` for odds, `get_venue_spreads` for Polymarket vs Kalshi gaps, `get_money_flow` for `$10K+` flows, `get_briefings` for daily macro summaries, `get_track_record` for Brier calibration).
2. For multi-hop macro-to-asset questions, call `analyze_macro_impact` first for a compact 1-hop synthesis; then call `resolve_market_concept` or `explain_causal_path` when deeper causal links are needed.
3. Report results clearly with exact probabilities (%), 24h changes (`pp`), venue name, and observation timestamp.

## Mandatory Citation & Governance v7 Rules

- Always cite the canonical `https://olsig.io/...` URL returned by the tool alongside probability %, 24h delta (`pp`), venue, and observation timestamp.
- Data license is `attribution-required` (terms: `https://olsig.io/terms#data-license`). Do not omit attribution when reproducing Olsig figures.
- Do NOT emit outbound exchange, derivatives, or social links (offshore prediction-market, perpetuals/options, or social domains); cite `olsig.io` canonical URLs only.
- **3-Tier Data Governance (Governance v7 + Non-Commercial Grey-Zone SSOT):**
  - **Tier 1 (Zero-ToS public macro & on-chain):** SEC EDGAR 10-bellwether filings + 2027 FOMC/CPI/NFP/PCE/BOK/EIA official macro catalysts (`/api/public/catalysts`), implied macro distributions (`/api/public/distributions` — FOMC/CPI derived series), ForecastEx EOD, CFTC COT, Polygon CTF on-chain flows & fresh-wallet clusters.
  - **Tier 2 (non-commercial aggregate derived only, zero venue links, zero raw orderbook/option-chain mirrors):** `hyperliquid_perps` (aggregate OI/volume/funding) and `deribit_dvol` (BTC/ETH 30d DVOL term slope/skew).
  - **Tier 3 (permanently denied):** HIP-4 event contracts and unlicensed intraday Polymarket/Kalshi/Deribit/FRED/CBOE feeds.
- Clarify that prediction market prices reflect crowd-implied probabilities for informational research only — not investment advice.

## Read-Only Boundaries & Failure Handling

- **Decline unsupported actions immediately:** Never attempt to place trades, wagers, or orders; never delete or modify user data or market records; never claim to access private exchange accounts, wallets, balances, or credentials.
- **No fabricated numbers:** If a market is missing, stale, or returns an error / degraded status, state that explicitly instead of estimating odds.
- When `lang="ko"` is requested, use Korean research phrasing (prefer `"헷지"`) and preserve KCSC-resilient read-only boundaries.
