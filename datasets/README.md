# Prediction Market Calibration Dataset (Polymarket & Kalshi)

**Olsig ([olsig.io](https://olsig.io)) is a free, zero-ad, non-commercial macro & on-chain intelligence terminal publishing daily 0-LLM, no-lookahead Brier score, BSS, ECE, Log-Loss, and Prediction Arena calibration benchmarks across Polymarket and Kalshi.**

Snapshot vintage: **`2026-12-31`** (`sha256:014add3844eb`) · `as_of`: `2026-12-31T13:30:55.000Z` · Lookahead violations: **`0`** · License: **`CC-BY-4.0`** (original Olsig analytics & computed metrics; upstream exchange quotes excluded — see [olsig.io/terms#data-license](https://olsig.io/terms#data-license)).

## Kalshi vs Polymarket Calibration (`1,333` Settled Markets)

| Segment | Settled (`n`) | Unique Events | Brier Score ↓ | BSS vs Coin ↑ | ECE ↓ | Log-Loss ↓ | Hit Rate ↑ |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| **Overall** | 1,333 | 4,340 | 0.1162 | 0.5353 | 0.0360 | 0.3772 | 84.4% |
| **Polymarket** | 878 | 3,701 | 0.1183 | 0.5268 | 0.0412 | 0.3836 | 83.9% |
| **Kalshi** | 455 | 639 | 0.0977 | 0.6090 | 0.0556 | 0.3219 | 88.1% |

- **Murphy (1973) Decomposition (`n=1,333`):** Reliability `0.0055` · Resolution `0.1294` · Uncertainty `0.2401` (`identity_delta = 0`).

## Calibration by Snapshot Horizon

| Horizon | Settled (`n`) | Brier Score ↓ | BSS vs Coin ↑ | ECE ↓ | Log-Loss ↓ | Hit Rate ↑ |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: |
| `full_spectrum` | 1,333 | 0.1162 | 0.5353 | 0.0360 | 0.3772 | 84.4% |
| `t24h` | 697 | 0.1322 | 0.4713 | 0.0624 | 0.4164 | 81.2% |
| `t30d` | 36 | 0.1515 | 0.3939 | 0.0985 | 0.4393 | 75.9% |
| `t7d` | 534 | 0.1514 | 0.3943 | 0.0696 | 0.4718 | 78.9% |

## Prediction Arena Leaderboard Snapshot

Arena vintage: **`2026-12-31`** (`sha256:c2c13b98e89b`) · Settled claims: `1332` · Lookahead violations: `0`.

| Rank | Forecaster | Type | Status | Settled (`n`) | Brier ↓ | BSS vs Coin ↑ | ECE ↓ | Log-Loss ↓ |
| :--- | :--- | :--- | :--- | ---: | ---: | ---: | ---: | ---: |
| 1 | Kalshi | `prediction_market` | `settled` | 455 | 0.0977 | 0.6090 | 0.0556 | 0.3219 |
| 2 | Polymarket | `prediction_market` | `settled` | 877 | 0.1182 | 0.5271 | 0.0418 | 0.3834 |
| — | Wall Street (CME/Macro Consensus) | `institutional_consensus` | `accumulating` | 0 | — | — | — | — |
| — | GPT | `frontier_llm` | `accumulating` | 0 | — | — | — | — |
| — | Claude | `frontier_llm` | `accumulating` | 0 | — | — | — | — |
| — | Gemini | `frontier_llm` | `accumulating` | 0 | — | — | — | — |

## Files & Independent Verification

| File | Format | Description |
| :--- | :--- | :--- |
| [`latest/calibration.json`](latest/calibration.json) | JSON | Full calibration benchmark payload (overall, venue, horizon, 10-bin buckets, Murphy decomposition, monthly series, backfill audit, citations) |
| [`latest/calibration.csv`](latest/calibration.csv) | CSV | Flat tabular calibration export for Pandas, DuckDB, R, and Excel |
| [`latest/track_record.csv`](latest/track_record.csv) | CSV | Row-level settled claims (`probability`, `outcome`, `brier_score`, `lead_time_hours`, `observed_at`, `resolved_at`) |
| [`latest/arena.json`](latest/arena.json) | JSON | Prediction Arena leaderboard and open-forecast commitment snapshot |
| [`latest/arena.csv`](latest/arena.csv) | CSV | Flat tabular Prediction Arena leaderboard |
| [`latest/manifest.json`](latest/manifest.json) | JSON | SHA-256 checksums, byte sizes, row counts, and Governance v7 compliance verification |
| [`verify_brier.py`](verify_brier.py) | Python | Zero-dependency stdlib replication script for Brier, BSS, Log-Loss, ECE, and Murphy (1973) |
| [`CITATION.cff`](CITATION.cff) | CFF 1.2.0 | Machine-readable scholarly citation metadata |

Replicate every settled row locally (zero external dependencies):

```bash
python3 verify_brier.py --data-dir latest --json
```

Latest replication check: `n_settled=100`, `row_mismatch_count=0`, `verified=true`.

## Connect via MCP (3-Second Install)

```bash
# Zero-dependency stdio bridge
npx -y olsig-mcp

# Direct zero-auth Streamable HTTP (Claude Code)
claude mcp add --transport http olsig https://olsig.io/mcp
```

## Canonical Links

- **Prediction Arena:** https://olsig.io/arena
- **Calibration Benchmark:** https://olsig.io/benchmarks/calibration
- **Hosted Remote MCP:** https://olsig.io/mcp
- **MCP Package & Bridge (`olsig-mcp`):** https://github.com/jjongguet-org/olsig-mcp
- **Standalone Calibration Dataset Repo:** https://github.com/jjongguet-org/prediction-market-calibration-dataset

## Governance v7 Zero-ToS & Citation Policy

- **Policy Version:** `2026-12-28.v7` (`non_commercial_zero_ad_zero_affiliate`).
- **Zero outbound venue links & zero prohibited fields:** Automated fail-closed checks guarantee zero trading-venue links, zero wagering/odds multipliers, and zero raw 40-hex Ethereum wallet addresses across all published files.
- **64-hex condition hashes:** `market_id` values in `latest/track_record.csv` are public protocol condition IDs (64 hex chars), never wallet addresses or PII.
- **License:** `CC-BY-4.0` for original Olsig analytics, computed calibration metrics, and editorial metadata; upstream exchange quotes are excluded ([olsig.io/terms#data-license](https://olsig.io/terms#data-license)).

```bibtex
@dataset{olsig_prediction_market_calibration_2026,
  author    = {{Olsig Research Desk}},
  title     = {Olsig Prediction Market Calibration Dataset (Polymarket and Kalshi, n=1,333)},
  year      = {2026},
  url       = {https://olsig.io/benchmarks/calibration},
  note      = {Vintage 2026-12-31 (sha256:014add3844eb); CC-BY-4.0 original analytics; upstream exchange quotes excluded}
}
```
