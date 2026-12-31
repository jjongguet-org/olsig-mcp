# Olsig Public Intelligence MCP

Use the hosted zero-auth `olsig` Streamable HTTP MCP server (`https://olsig.io/mcp`) for **Zero-ToS macro, on-chain & non-commercial aggregate derivatives signals** and **macro impact analysis** across KR, US, and SG markets — with zero API keys, zero ads, and read-only (`$0`-LLM) access.

Full reference: https://olsig.io/docs/mcp-tools

## Primary 1-Hop Routing (Start Here)

- For multi-hop questions combining **Zero-ToS macro, on-chain & derived derivatives signals** and **macro impact analysis** (policy rates, inflation, tariffs, FX, equities, crypto, venue spreads, repricing gaps, and calibration), call **`analyze_macro_impact`** FIRST (`{ query, lang, horizon_days }`, compact `<=1,200` tokens).

## All 22 Hosted Tools (`https://olsig.io/mcp`)

1. `analyze_macro_impact` — 1-hop composite macro impact synthesis (Zero-ToS signals, matched venue spreads, repricing gap, and Brier calibration).
2. `resolve_market_concept` — Map a ticker, entity, or macro theme to causal ontology nodes, active markets, and impacted assets.
3. `get_live_signals` — Zero-ToS macro, on-chain, and attributed historical implied probabilities, 24h deltas (`pp`), volume, and scores (`q`, `topic`, `source`, `limit`, `lang`).
4. `get_money_flow` — Anonymized `$10K+` directional BUY/SELL order flows including live Polygon on-chain `whale_trades` (`onchain_order_filled` provenance) and fresh-wallet cluster summary (`side`, `topic`, `min_usd`, `limit`, `lang`).
5. `get_venue_spreads` — Equivalence-verified Polymarket vs Kalshi probability spreads (`min_spread_pp`, `topic`, `limit`, `lang`).
6. `get_track_record` — No-lookahead Brier calibration ledger and probability-bucket reliability (`limit`, `compact`, `lang`).
7. `get_briefings` — Published research briefings by kind or exact slug (`kind`, `slug`, `limit`, `lang`).
8. `run_semantic_contract` — Execute one of 6 governed `$0`-LLM semantic contracts (`contract`, `lang`, optional filters).
9. `explain_causal_path` — Directed causal propagation paths between source concept and target asset (`source`, `target`, `hops`, `lang`).
10. `simulate_market_shock` — Deterministic What-If shock simulation (`interventions` flat string, e.g. `"fed_rate_cut:+10,us_tariff:-5"`).
11. `score_portfolio_exposure` — Event-risk exposure X-Ray for 1–15 holdings (`holdings` flat string, e.g. `"005930:40,NVDA:30,TLT:20,IBIT:10"`).
12. `get_asset_repricing_gap` — Empirical repricing gap oracle lookup for a canonical asset slug (`slug`, `lang`).
13. `get_wallet_profile` — Anonymized smart-money profile by 8–32 lowercase hex `opaque_id` (`lang="ko"` uses activity-only mode).
14. `get_briefing_receipts` — SHA-256 PCN numeric claim receipts and integrity warnings for a briefing (`slug`, `lang`).
15. `get_world_state` — 1-call global macro & regime snapshot (`<=1,200` tokens: rates, FX, CFTC, energy, odds, catalysts; `lang`).
16. `get_macro_calendar` — Upcoming FOMC, BOK MPC, CPI/PCE, COT, and EIA release dates in KST/UTC (`days`, `region`, `lang`).
17. `get_yield_curve` — US Treasury nominal/TIPS real yields & breakevens (`include_real`, `lang`).
18. `search` — Deep Research unified keyword search across Olsig markets, briefings, assets, topics, calibration, and macro anchors (`query`, `lang`).
19. `fetch` — Deep Research full record fetch by typed ID returned by `search` (`id`, `lang`).
20. `get_fresh_wallet_clusters` — Polygon CTF on-chain fresh-wallet / burner-cluster anomaly radar using **Dual On-Chain Freshness Proof**: Safe/Proxy `<72h` contract deployment via historical `eth_getCode` + EOA low-nonce (`nonce <= 5`), purging old contract wallets (`>72h`) (`onchain_derived_stats`, `$0`-LLM, PIPA pseudonymized `opaque_wallets`, zero raw `0x` addresses, zero `ancillaryData`, DEATH BETS Act prohibited topics excluded; `lang`, `hours` `1..72`, `limit` `1..50`, `topic`, `min_score` `0..100`; REST `/api/public/onchain/clusters`, web `/anomalies`).
21. `get_prediction_arena` — Compare Polymarket, Kalshi, Wall Street consensus, and LLM forecasters on no-lookahead Brier score, BSS, ECE, and Log-Loss (`topic`, `horizon`, `lang`; web `/arena`).
22. `get_live_shocks` — Track 60s breaking shifts (`|delta| >= 8pp`, whale surges, venue fractures; `shock_type`, `topic`, `min_delta_pp`, `limit`, `lang`; web `/shocks`).

## Offline `--local` Mode (Zero Network)

Run `npx -y olsig-mcp --local` (or `node bin/olsig-mcp.mjs --local`) for 5 deterministic offline calculators with zero network calls:

- `ev_calculator` — Expected value, edge (`pp`), net odds, and breakeven probability.
- `kelly_sizer` — Full/fractional Kelly stake sizing with bankroll cap.
- `brier_score` — Brier score, skill scores, ECE, and calibration bucket diagnostics.
- `vig_remover` — Proportional or power-method implied probability de-vigging.
- `bayes_updater` — Bayesian posterior probability update from prior and likelihood ratio or positive likelihood pair.

## Governance v7 & Citation Rules

- **Provenance:** Always preserve and cite `canonical_url` (on `https://olsig.io`), `suggested_citation`, probability %, 24h delta (`pp`), venue name, and observation timestamp (`as_of`).
- **License (`attribution-required`):** Olsig original analytics and commentary are published under `attribution-required` terms (https://olsig.io/terms#data-license); upstream venue odds remain owned by their respective providers.
- **No fabricated numbers or outbound venue links:** Never invent probabilities or emit external links to trading venues, derivatives exchanges, or social platforms; cite canonical `https://olsig.io` URLs only.
- **3-Tier Data Governance (Governance v7 + Non-Commercial Grey-Zone SSOT):**
  - **Tier 1 (Zero-ToS public macro & on-chain):** SEC EDGAR 10-bellwether filings + 2027 FOMC/CPI/NFP/PCE/BOK/EIA official macro catalysts (`/api/public/catalysts`), implied macro distributions (`/api/public/distributions` — FOMC/CPI derived series), ForecastEx EOD, CFTC COT, Polygon CTF on-chain flows & fresh-wallet clusters.
  - **Tier 2 (non-commercial aggregate derived only, zero venue links, zero raw orderbook/option-chain mirrors):** `hyperliquid_perps` (aggregate OI/volume/funding) and `deribit_dvol` (BTC/ETH 30d DVOL term slope/skew).
  - **Tier 3 (permanently denied):** HIP-4 event contracts and unlicensed intraday Polymarket/Kalshi/Deribit/FRED/CBOE feeds.
- **Informational research only:** Crowd-implied probabilities are not investment advice, forecasts, or brokerage routing. When `lang="ko"`, preserve KCSC-resilient read-only phrasing.
