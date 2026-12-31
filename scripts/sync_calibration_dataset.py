#!/usr/bin/env python3
"""Zero-LLM, stdlib-only calibration & Prediction Arena dataset exporter for Olsig.

Fetches live public read-only data from https://olsig.io, applies Governance v7
Zero-ToS and Zero-PII fail-closed scrubbing and schema validation, and writes:
  - <out_dir>/latest/calibration.json
  - <out_dir>/latest/calibration.csv
  - <out_dir>/latest/track_record.csv
  - <out_dir>/latest/arena.json
  - <out_dir>/latest/arena.csv
  - <out_dir>/latest/manifest.json
  - <out_dir>/verify_brier.py
  - <out_dir>/CITATION.cff
  - <out_dir>/README.md
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import io
import json
import os
import re
import stat
import subprocess
import sys
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any

DEFAULT_BASE_URL = "https://olsig.io"
USER_AGENT = "olsig-calibration-dataset-sync/1.5.0 (+https://olsig.io/benchmarks/calibration)"
GOVERNANCE_POLICY_VERSION = "2026-12-28.v7"
DATASET_REPO_URL = "https://github.com/jjongguet-org/prediction-market-calibration-dataset"
MCP_REPO_URL = "https://github.com/jjongguet-org/olsig-mcp"

PROHIBITED_KEYS = frozenset(
    {
        "payoff_multiplier",
        "half_kelly_pct",
        "net_roi_pct",
        "external_url",
    }
)

BANNED_HOST_PATTERNS: tuple[tuple[str, re.Pattern[str]], ...] = (
    ("polymarket.com", re.compile(r"polymarket\.com", re.IGNORECASE)),
    ("kalshi.com", re.compile(r"kalshi\.com", re.IGNORECASE)),
    ("deribit.com", re.compile(r"deribit\.com", re.IGNORECASE)),
    ("hyperliquid.xyz", re.compile(r"hyperliquid\.xyz", re.IGNORECASE)),
    ("x.com", re.compile(r"(?<![A-Za-z0-9_.-])x\.com(?![A-Za-z0-9_.-])", re.IGNORECASE)),
    ("twitter.com", re.compile(r"twitter\.com", re.IGNORECASE)),
    ("t.co", re.compile(r"(?<![A-Za-z0-9_.-])t\.co(?![A-Za-z0-9_.-])", re.IGNORECASE)),
    ("yahoo.com", re.compile(r"yahoo\.com", re.IGNORECASE)),
    ("nasdaq.com", re.compile(r"nasdaq\.com", re.IGNORECASE)),
    ("fred.stlouisfed.org", re.compile(r"fred\.stlouisfed\.org", re.IGNORECASE)),
    ("stlouisfed.org", re.compile(r"stlouisfed\.org", re.IGNORECASE)),
)

PROHIBITED_FIELD_PATTERNS: tuple[tuple[str, re.Pattern[str]], ...] = tuple(
    (key, re.compile(rf"\b{re.escape(key)}\b", re.IGNORECASE))
    for key in sorted(PROHIBITED_KEYS)
)

# Standalone 40-hex Ethereum wallet address (excludes 64-hex CTF condition IDs).
ETH_WALLET_RE = re.compile(r"(?<![0-9a-fA-F])0x[0-9a-fA-F]{40}(?![0-9a-fA-F])")

VERIFY_BRIER_SCRIPT = '''#!/usr/bin/env python3
"""Standalone zero-dependency Brier Score, BSS & Murphy (1973) replication script.

Independently recomputes Olsig's no-lookahead calibration statistics from
`latest/track_record.csv` (and cross-checks against `latest/calibration.csv` when present).
"""

from __future__ import annotations

import argparse
import csv
import json
import math
from pathlib import Path
from typing import Any


def _clip(p: float, eps: float = 1e-15) -> float:
    return min(1.0 - eps, max(eps, p))


def compute_brier_metrics(track_record_csv: Path, calibration_csv: Path | None = None) -> dict[str, Any]:
    rows: list[tuple[float, int, float]] = []
    mismatches: list[dict[str, Any]] = []
    pending_skipped = 0

    with track_record_csv.open("r", encoding="utf-8", newline="") as fh:
        reader = csv.DictReader(fh)
        for idx, row in enumerate(reader, start=1):
            res_str = str(row.get("result") or "").strip().lower()
            raw_brier_str = str(row.get("brier_score") or "").strip()
            if res_str == "pending" or raw_brier_str == "":
                pending_skipped += 1
                continue
            try:
                p = float(row["probability"])
                raw_outcome = row.get("outcome")
                if raw_outcome is None or str(raw_outcome).strip() == "":
                    direction = str(row.get("direction") or "yes").strip().lower()
                    if res_str == "hit":
                        y = 1 if direction == "yes" else 0
                    else:
                        y = 0 if direction == "yes" else 1
                else:
                    y = int(float(raw_outcome))
                reported_brier = float(raw_brier_str)
            except (KeyError, ValueError) as exc:
                raise ValueError(f"Invalid numeric row #{idx} in {track_record_csv}: {exc}") from exc

            recomputed = (p - y) ** 2
            if abs(recomputed - reported_brier) > 1e-4:
                mismatches.append(
                    {
                        "row": idx,
                        "claim_id": row.get("claim_id", ""),
                        "reported": reported_brier,
                        "recomputed": round(recomputed, 8),
                    }
                )
            rows.append((p, y, recomputed))

    if not rows:
        raise ValueError(f"No settled rows found in {track_record_csv}")

    n = len(rows)
    brier = sum(r[2] for r in rows) / n
    bss_coin = 1.0 - (brier / 0.25)
    hits = sum(1 for p, y, _ in rows if (p >= 0.5 and y == 1) or (p < 0.5 and y == 0))
    hit_rate = hits / n
    log_loss = -sum(
        y * math.log(_clip(p)) + (1 - y) * math.log(_clip(1.0 - p)) for p, y, _ in rows
    ) / n

    o_bar = sum(y for _, y, _ in rows) / n
    uncertainty = o_bar * (1.0 - o_bar)
    bins: dict[int, list[tuple[float, int]]] = {b: [] for b in range(10)}
    for p, y, _ in rows:
        b_idx = min(9, max(0, int(p * 10.0)))
        bins[b_idx].append((p, y))
    reliability = 0.0
    resolution = 0.0
    ece = 0.0
    for bucket in bins.values():
        if not bucket:
            continue
        w = len(bucket) / n
        f_k = sum(p for p, _ in bucket) / len(bucket)
        o_k = sum(y for _, y in bucket) / len(bucket)
        reliability += w * ((f_k - o_k) ** 2)
        resolution += w * ((o_k - o_bar) ** 2)
        ece += w * abs(f_k - o_k)

    calibration_check: dict[str, Any] | None = None
    if calibration_csv is not None and calibration_csv.is_file():
        with calibration_csv.open("r", encoding="utf-8", newline="") as fh:
            for row in csv.DictReader(fh):
                if str(row.get("section") or "").strip().lower() == "overall":
                    calibration_check = {
                        "calibration_csv_segment": row.get("segment", ""),
                        "reported_n_settled": int(row["n_settled"])
                        if str(row.get("n_settled") or "").strip()
                        else None,
                        "reported_brier_score": float(row["brier_score"])
                        if str(row.get("brier_score") or "").strip()
                        else None,
                        "reported_ece": float(row["ece"])
                        if str(row.get("ece") or "").strip()
                        else None,
                    }
                    break

    return {
        "n_settled": n,
        "pending_skipped": pending_skipped,
        "brier_score": round(brier, 6),
        "brier_skill_vs_coin": round(bss_coin, 6),
        "hit_rate": round(hit_rate, 6),
        "log_loss": round(log_loss, 6),
        "ece": round(ece, 6),
        "murphy": {
            "reliability": round(reliability, 6),
            "resolution": round(resolution, 6),
            "uncertainty": round(uncertainty, 6),
        },
        "row_mismatch_count": len(mismatches),
        "row_mismatches": mismatches[:10],
        "calibration_csv_check": calibration_check,
        "verified": len(mismatches) == 0,
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Verify Olsig Brier score & Murphy decomposition.")
    parser.add_argument(
        "--data-dir",
        type=Path,
        default=Path(__file__).resolve().parent / "latest",
        help="Directory containing track_record.csv (and optional calibration.csv).",
    )
    parser.add_argument("--json", action="store_true", help="Emit JSON output.")
    args = parser.parse_args(argv)

    track_csv = args.data_dir / "track_record.csv"
    cal_csv = args.data_dir / "calibration.csv"
    result = compute_brier_metrics(track_csv, cal_csv if cal_csv.is_file() else None)

    if args.json:
        print(json.dumps(result, indent=2))
    else:
        print(
            f"Olsig Brier replication ({result['n_settled']} settled): "
            f"brier={result['brier_score']:.6f}, bss_vs_coin={result['brier_skill_vs_coin']:.6f}, "
            f"ece={result['ece']:.6f}, hit_rate={result['hit_rate']:.4f}, "
            f"mismatches={result['row_mismatch_count']}"
        )
    return 0 if result["verified"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
'''


class DatasetValidationError(ValueError):
    """Raised fail-closed when fetched data violates schema, Zero-ToS, or Zero-PII gates."""


def _sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def _normalize_newlines(text: str) -> str:
    return text.replace("\r\n", "\n").replace("\r", "\n").rstrip("\n") + "\n"


def _fetch_text(url: str, timeout: float = 30.0) -> str:
    req = urllib.request.Request(
        url,
        headers={
            "User-Agent": USER_AGENT,
            "Accept": "application/json, text/csv, */*",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            status = getattr(resp, "status", 200)
            if status != 200:
                raise DatasetValidationError(f"HTTP {status} fetching {url}")
            return resp.read().decode("utf-8")
    except urllib.error.HTTPError as exc:
        raise DatasetValidationError(f"HTTP {exc.code} fetching {url}") from exc
    except urllib.error.URLError as exc:
        raise DatasetValidationError(f"Network error fetching {url}: {exc.reason}") from exc


def _scrub_json_obj(node: Any) -> Any:
    if isinstance(node, list):
        return [_scrub_json_obj(item) for item in node]
    if isinstance(node, dict):
        cleaned: dict[str, Any] = {}
        for k, v in node.items():
            if k in PROHIBITED_KEYS:
                continue
            cleaned[k] = _scrub_json_obj(v)
        return cleaned
    return node


def _scrub_csv_text(csv_text: str) -> str:
    normalized = _normalize_newlines(csv_text)
    reader = csv.DictReader(io.StringIO(normalized))
    if not reader.fieldnames:
        raise DatasetValidationError("CSV payload missing header row")
    kept_fields = [f for f in reader.fieldnames if f not in PROHIBITED_KEYS]
    if not kept_fields:
        raise DatasetValidationError("CSV payload has no permitted columns after scrubbing")
    out = io.StringIO()
    writer = csv.DictWriter(out, fieldnames=kept_fields, lineterminator="\n")
    writer.writeheader()
    for row in reader:
        writer.writerow({k: row.get(k, "") for k in kept_fields})
    return out.getvalue()


def _scan_text_violations(label: str, text: str) -> list[str]:
    violations: list[str] = []
    for name, pat in BANNED_HOST_PATTERNS:
        if pat.search(text):
            violations.append(f"{label}: banned host '{name}'")
    for name, pat in PROHIBITED_FIELD_PATTERNS:
        if pat.search(text):
            violations.append(f"{label}: prohibited field '{name}'")
    if ETH_WALLET_RE.search(text):
        violations.append(f"{label}: raw 40-hex Ethereum wallet address detected")
    return violations


def _assert_clean_texts(files: dict[str, str]) -> dict[str, bool]:
    violations: list[str] = []
    for label, text in files.items():
        violations.extend(_scan_text_violations(label, text))
    if violations:
        raise DatasetValidationError("Fail-closed Zero-ToS / Zero-PII check failed:\n  - " + "\n  - ".join(violations))
    return {
        "zero_venue_urls": True,
        "zero_prohibited_fields": True,
        "zero_raw_eth_wallets": True,
        "checked_files": len(files),
    }


def _count_csv_rows(csv_text: str) -> int:
    reader = csv.reader(io.StringIO(csv_text))
    rows = list(reader)
    return max(0, len(rows) - 1)


def _validate_calibration_json(obj: dict[str, Any]) -> None:
    overall = obj.get("overall")
    if not isinstance(overall, dict):
        raise DatasetValidationError("calibration.json missing 'overall' object")
    n_settled = overall.get("n_settled")
    brier = overall.get("brier_score")
    if not isinstance(n_settled, int) or n_settled <= 0:
        raise DatasetValidationError(f"calibration.json invalid overall.n_settled: {n_settled}")
    if not isinstance(brier, (int, float)) or not (0.0 <= float(brier) <= 1.0):
        raise DatasetValidationError(f"calibration.json invalid overall.brier_score: {brier}")
    venues = obj.get("venue_comparison")
    if not isinstance(venues, list) or len(venues) == 0:
        raise DatasetValidationError("calibration.json missing non-empty 'venue_comparison'")


def _validate_arena_json(obj: dict[str, Any]) -> None:
    if not isinstance(obj.get("summary"), dict):
        raise DatasetValidationError("arena.json missing 'summary' object")
    competitors = obj.get("competitors")
    if not isinstance(competitors, list) or len(competitors) == 0:
        raise DatasetValidationError("arena.json missing non-empty 'competitors' list")


def _validate_csv_columns(label: str, csv_text: str, required: set[str]) -> int:
    reader = csv.DictReader(io.StringIO(csv_text))
    cols = set(reader.fieldnames or [])
    missing = sorted(required - cols)
    if missing:
        raise DatasetValidationError(f"{label} missing required columns: {missing}")
    row_count = sum(1 for _ in reader)
    if row_count <= 0:
        raise DatasetValidationError(f"{label} has 0 data rows")
    return row_count


def _fmt_num(val: Any, digits: int = 4) -> str:
    if val is None or val == "":
        return "—"
    return f"{float(val):.{digits}f}"


def _fmt_pct(val: Any, digits: int = 1) -> str:
    if val is None or val == "":
        return "—"
    return f"{float(val) * 100:.{digits}f}%"


def _render_citation_cff(cal: dict[str, Any], is_root_repo: bool) -> str:
    vintage = cal.get("vintage") or {}
    date_released = str(vintage.get("id") or str(cal.get("as_of") or "2026-12-31")[:10])
    n_settled = cal["overall"]["n_settled"]
    brier = cal["overall"]["brier_score"]
    repo_url = DATASET_REPO_URL if is_root_repo else MCP_REPO_URL
    return (
        "cff-version: 1.2.0\n"
        'message: "If you use this prediction-market calibration benchmark dataset in research, benchmarks, or AI workflows, please cite Olsig using the metadata below."\n'
        "type: dataset\n"
        f'title: "Olsig Prediction Market Calibration Dataset (Polymarket & Kalshi, n={n_settled:,} settled)"\n'
        f'abstract: "Daily 0-LLM, no-lookahead Brier score ({brier:.4f}), Brier Skill Score, Expected Calibration Error (ECE), Log-Loss, Murphy (1973) decomposition, and Prediction Arena snapshot across Polymarket and Kalshi settled markets. Original Olsig analytics and computed metrics are licensed under CC-BY-4.0; upstream exchange quotes are excluded (https://olsig.io/terms#data-license)."\n'
        "authors:\n"
        '  - name: "Olsig"\n'
        '    alias: "jjongguet-org"\n'
        '    website: "https://olsig.io"\n'
        f'version: "{date_released}"\n'
        f'date-released: "{date_released}"\n'
        'url: "https://olsig.io/benchmarks/calibration"\n'
        f'repository-code: "{repo_url}"\n'
        "license: CC-BY-4.0\n"
        "keywords:\n"
        "  - prediction-markets\n"
        "  - polymarket\n"
        "  - kalshi\n"
        "  - brier-score\n"
        "  - calibration\n"
        "  - forecasting\n"
        "  - open-data\n"
        "  - benchmark\n"
        "  - macroeconomics\n"
    )


def _render_readme(cal: dict[str, Any], arena: dict[str, Any], verify_result: dict[str, Any], is_root_repo: bool) -> str:
    overall = cal["overall"]
    murphy = cal.get("murphy_decomposition") or {}
    venues = {v["venue"]: v for v in cal.get("venue_comparison") or [] if isinstance(v, dict) and v.get("venue")}
    poly = venues.get("polymarket", {})
    kalshi = venues.get("kalshi", {})
    horizons = cal.get("by_horizon") or []
    vintage = cal.get("vintage") or {}
    arena_vintage = arena.get("vintage") or {}
    arena_summary = arena.get("summary") or {}
    as_of = str(cal.get("as_of") or vintage.get("id") or "")
    v_id = str(vintage.get("id") or as_of[:10])
    v_hash = str(vintage.get("hash") or "")
    lookahead = int((cal.get("backfill_audit") or {}).get("lookahead_violations", 0))

    lines: list[str] = [
        "# Prediction Market Calibration Dataset (Polymarket & Kalshi)",
        "",
        "**Olsig ([olsig.io](https://olsig.io)) is a free, zero-ad, non-commercial macro & on-chain intelligence terminal publishing daily 0-LLM, no-lookahead Brier score, BSS, ECE, Log-Loss, and Prediction Arena calibration benchmarks across Polymarket and Kalshi.**",
        "",
        f"Snapshot vintage: **`{v_id}`** (`{v_hash}`) · `as_of`: `{as_of}` · Lookahead violations: **`{lookahead}`** · License: **`CC-BY-4.0`** (original Olsig analytics & computed metrics; upstream exchange quotes excluded — see [olsig.io/terms#data-license](https://olsig.io/terms#data-license)).",
        "",
        f"## Kalshi vs Polymarket Calibration (`{overall['n_settled']:,}` Settled Markets)",
        "",
        "| Segment | Settled (`n`) | Unique Events | Brier Score ↓ | BSS vs Coin ↑ | ECE ↓ | Log-Loss ↓ | Hit Rate ↑ |",
        "| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |",
        f"| **Overall** | {overall['n_settled']:,} | {overall.get('unique_events', '—'):,} | {_fmt_num(overall.get('brier_score'))} | {_fmt_num(overall.get('brier_skill_vs_coin'))} | {_fmt_num(overall.get('ece'))} | {_fmt_num(overall.get('log_loss'))} | {_fmt_pct(overall.get('hit_rate'))} |",
    ]
    if poly:
        lines.append(
            f"| **Polymarket** | {poly.get('n_settled', 0):,} | {poly.get('unique_events', '—'):,} | {_fmt_num(poly.get('brier_score'))} | {_fmt_num(poly.get('brier_skill_vs_coin'))} | {_fmt_num(poly.get('ece'))} | {_fmt_num(poly.get('log_loss'))} | {_fmt_pct(poly.get('hit_rate'))} |"
        )
    if kalshi:
        lines.append(
            f"| **Kalshi** | {kalshi.get('n_settled', 0):,} | {kalshi.get('unique_events', '—'):,} | {_fmt_num(kalshi.get('brier_score'))} | {_fmt_num(kalshi.get('brier_skill_vs_coin'))} | {_fmt_num(kalshi.get('ece'))} | {_fmt_num(kalshi.get('log_loss'))} | {_fmt_pct(kalshi.get('hit_rate'))} |"
        )

    if murphy:
        lines.extend(
            [
                "",
                f"- **Murphy (1973) Decomposition (`n={murphy.get('n_settled', overall['n_settled']):,}`):** Reliability `{_fmt_num(murphy.get('reliability'))}` · Resolution `{_fmt_num(murphy.get('resolution'))}` · Uncertainty `{_fmt_num(murphy.get('uncertainty'))}` (`identity_delta = {murphy.get('identity_delta', 0)}`).",
            ]
        )

    if horizons:
        lines.extend(
            [
                "",
                "## Calibration by Snapshot Horizon",
                "",
                "| Horizon | Settled (`n`) | Brier Score ↓ | BSS vs Coin ↑ | ECE ↓ | Log-Loss ↓ | Hit Rate ↑ |",
                "| :--- | ---: | ---: | ---: | ---: | ---: | ---: |",
            ]
        )
        for h in horizons:
            lines.append(
                f"| `{h.get('label', '')}` | {h.get('n_settled', 0):,} | {_fmt_num(h.get('brier_score'))} | {_fmt_num(h.get('brier_skill_vs_coin'))} | {_fmt_num(h.get('ece'))} | {_fmt_num(h.get('log_loss'))} | {_fmt_pct(h.get('hit_rate'))} |"
            )

    lines.extend(
        [
            "",
            "## Prediction Arena Leaderboard Snapshot",
            "",
            f"Arena vintage: **`{arena_vintage.get('id', v_id)}`** (`{arena_vintage.get('hash', '')}`) · Settled claims: `{arena_summary.get('total_settled', '—')}` · Lookahead violations: `{arena_summary.get('lookahead_violations', 0)}`.",
            "",
            "| Rank | Forecaster | Type | Status | Settled (`n`) | Brier ↓ | BSS vs Coin ↑ | ECE ↓ | Log-Loss ↓ |",
            "| :--- | :--- | :--- | :--- | ---: | ---: | ---: | ---: | ---: |",
        ]
    )
    for comp in arena.get("competitors") or []:
        rank = comp.get("rank")
        rank_s = str(rank) if rank is not None else "—"
        lines.append(
            f"| {rank_s} | {comp.get('label_en', comp.get('id', ''))} | `{comp.get('type', '')}` | `{comp.get('status', '')}` | {comp.get('n_settled', 0):,} | {_fmt_num(comp.get('brier_score'))} | {_fmt_num(comp.get('brier_skill_vs_coin'))} | {_fmt_num(comp.get('ece'))} | {_fmt_num(comp.get('log_loss'))} |"
        )

    lines.extend(
        [
            "",
            "## Files & Independent Verification",
            "",
            "| File | Format | Description |",
            "| :--- | :--- | :--- |",
            "| [`latest/calibration.json`](latest/calibration.json) | JSON | Full calibration benchmark payload (overall, venue, horizon, 10-bin buckets, Murphy decomposition, monthly series, backfill audit, citations) |",
            "| [`latest/calibration.csv`](latest/calibration.csv) | CSV | Flat tabular calibration export for Pandas, DuckDB, R, and Excel |",
            "| [`latest/track_record.csv`](latest/track_record.csv) | CSV | Row-level settled claims (`probability`, `outcome`, `brier_score`, `lead_time_hours`, `observed_at`, `resolved_at`) |",
            "| [`latest/arena.json`](latest/arena.json) | JSON | Prediction Arena leaderboard and open-forecast commitment snapshot |",
            "| [`latest/arena.csv`](latest/arena.csv) | CSV | Flat tabular Prediction Arena leaderboard |",
            "| [`latest/manifest.json`](latest/manifest.json) | JSON | SHA-256 checksums, byte sizes, row counts, and Governance v7 compliance verification |",
            "| [`verify_brier.py`](verify_brier.py) | Python | Zero-dependency stdlib replication script for Brier, BSS, Log-Loss, ECE, and Murphy (1973) |",
            "| [`CITATION.cff`](CITATION.cff) | CFF 1.2.0 | Machine-readable scholarly citation metadata |",
            "",
            "Replicate every settled row locally (zero external dependencies):",
            "",
            "```bash",
            "python3 verify_brier.py --data-dir latest --json",
            "```",
            "",
            f"Latest replication check: `n_settled={verify_result.get('n_settled')}`, `row_mismatch_count={verify_result.get('row_mismatch_count')}`, `verified={str(verify_result.get('verified')).lower()}`.",
            "",
            "## Connect via MCP (3-Second Install)",
            "",
            "```bash",
            "# Zero-dependency stdio bridge",
            "npx -y olsig-mcp",
            "",
            "# Direct zero-auth Streamable HTTP (Claude Code)",
            "claude mcp add --transport http olsig https://olsig.io/mcp",
            "```",
            "",
            "## Canonical Links",
            "",
            "- **Prediction Arena:** https://olsig.io/arena",
            "- **Calibration Benchmark:** https://olsig.io/benchmarks/calibration",
            "- **Hosted Remote MCP:** https://olsig.io/mcp",
            f"- **MCP Package & Bridge (`olsig-mcp`):** {MCP_REPO_URL}",
        ]
    )
    if not is_root_repo:
        lines.append(f"- **Standalone Calibration Dataset Repo:** {DATASET_REPO_URL}")
    lines.extend(
        [
            "",
            "## Governance v7 Zero-ToS & Citation Policy",
            "",
            f"- **Policy Version:** `{GOVERNANCE_POLICY_VERSION}` (`non_commercial_zero_ad_zero_affiliate`).",
            "- **Zero outbound venue links & zero prohibited fields:** Automated fail-closed checks guarantee zero trading-venue links, zero wagering/odds multipliers, and zero raw 40-hex Ethereum wallet addresses across all published files.",
            "- **64-hex condition hashes:** `market_id` values in `latest/track_record.csv` are public protocol condition IDs (64 hex chars), never wallet addresses or PII.",
            "- **License:** `CC-BY-4.0` for original Olsig analytics, computed calibration metrics, and editorial metadata; upstream exchange quotes are excluded ([olsig.io/terms#data-license](https://olsig.io/terms#data-license)).",
            "",
            "```bibtex",
            "@dataset{olsig_prediction_market_calibration_2026,",
            "  author    = {{Olsig Research Desk}},",
            f"  title     = {{Olsig Prediction Market Calibration Dataset (Polymarket and Kalshi, n={overall['n_settled']:,})}},",
            "  year      = {2026},",
            "  url       = {https://olsig.io/benchmarks/calibration},",
            f"  note      = {{Vintage {v_id} ({v_hash}); CC-BY-4.0 original analytics; upstream exchange quotes excluded}}",
            "}",
            "```",
            "",
        ]
    )
    return "\n".join(lines)


def sync_dataset(base_url: str, out_dir: Path) -> dict[str, Any]:
    base = base_url.rstrip("/")
    source_urls = {
        "calibration_json": f"{base}/api/public/benchmarks/calibration.json?lang=en",
        "calibration_csv": f"{base}/api/public/benchmarks/calibration.csv?lang=en",
        # Live production endpoint for row-level settled claims CSV is /api/public/track-record.csv
        "track_record_csv": f"{base}/api/public/track-record.csv?lang=en",
        "arena_json": f"{base}/api/public/arena?lang=en",
        "arena_csv": f"{base}/api/public/arena.csv?lang=en",
    }

    raw_cal_json = _fetch_text(source_urls["calibration_json"])
    raw_cal_csv = _fetch_text(source_urls["calibration_csv"])
    raw_track_csv = _fetch_text(source_urls["track_record_csv"])
    raw_arena_json = _fetch_text(source_urls["arena_json"])
    raw_arena_csv = _fetch_text(source_urls["arena_csv"])

    cal_obj = _scrub_json_obj(json.loads(raw_cal_json))
    arena_obj = _scrub_json_obj(json.loads(raw_arena_json))
    _validate_calibration_json(cal_obj)
    _validate_arena_json(arena_obj)

    cal_json_text = json.dumps(cal_obj, indent=2, ensure_ascii=False) + "\n"
    arena_json_text = json.dumps(arena_obj, indent=2, ensure_ascii=False) + "\n"
    cal_csv_text = _scrub_csv_text(raw_cal_csv)
    track_csv_text = _scrub_csv_text(raw_track_csv)
    arena_csv_text = _scrub_csv_text(raw_arena_csv)

    cal_csv_rows = _validate_csv_columns("calibration.csv", cal_csv_text, {"section", "segment", "brier_score"})
    track_csv_rows = _validate_csv_columns("track_record.csv", track_csv_text, {"claim_id", "probability", "result", "brier_score"})
    arena_csv_rows = _validate_csv_columns("arena.csv", arena_csv_text, {"forecaster_id", "brier_score"})

    is_root_repo = out_dir.resolve() == Path.cwd().resolve() or (out_dir / ".git").exists()
    latest_dir = out_dir / "latest"
    latest_dir.mkdir(parents=True, exist_ok=True)

    data_files = {
        "latest/calibration.json": cal_json_text,
        "latest/calibration.csv": cal_csv_text,
        "latest/track_record.csv": track_csv_text,
        "latest/arena.json": arena_json_text,
        "latest/arena.csv": arena_csv_text,
    }
    for rel, content in data_files.items():
        (out_dir / rel).write_text(content, encoding="utf-8")

    verify_path = out_dir / "verify_brier.py"
    verify_path.write_text(VERIFY_BRIER_SCRIPT, encoding="utf-8")
    os.chmod(verify_path, os.stat(verify_path).st_mode | stat.S_IXUSR | stat.S_IXGRP | stat.S_IXOTH)

    proc = subprocess.run(
        [sys.executable, str(verify_path), "--data-dir", str(latest_dir), "--json"],
        capture_output=True,
        text=True,
        check=False,
    )
    if proc.returncode != 0:
        raise DatasetValidationError(f"verify_brier.py failed (exit {proc.returncode}): {proc.stdout}\n{proc.stderr}")
    verify_result = json.loads(proc.stdout)
    if not verify_result.get("verified"):
        raise DatasetValidationError(f"verify_brier.py reported unverified result: {verify_result}")

    cff_text = _render_citation_cff(cal_obj, is_root_repo=is_root_repo)
    readme_text = _render_readme(cal_obj, arena_obj, verify_result, is_root_repo=is_root_repo)
    (out_dir / "CITATION.cff").write_text(cff_text, encoding="utf-8")
    (out_dir / "README.md").write_text(readme_text, encoding="utf-8")

    # Build manifest after all generated text passes Zero-ToS / Zero-PII checks.
    scan_targets = {
        **data_files,
        "CITATION.cff": cff_text,
        "README.md": readme_text,
    }
    gov_checks = _assert_clean_texts(scan_targets)

    row_counts = {
        "latest/calibration.csv": cal_csv_rows,
        "latest/track_record.csv": track_csv_rows,
        "latest/arena.csv": arena_csv_rows,
    }
    file_entries: dict[str, dict[str, Any]] = {}
    for rel, content in sorted(data_files.items()):
        raw_bytes = content.encode("utf-8")
        entry: dict[str, Any] = {
            "sha256": _sha256_bytes(raw_bytes),
            "bytes": len(raw_bytes),
        }
        if rel in row_counts:
            entry["rows"] = row_counts[rel]
        file_entries[rel] = entry

    overall = cal_obj["overall"]
    manifest = {
        "schema_version": "olsig.calibration-dataset-manifest/v1",
        "license": "CC-BY-4.0",
        "license_url": "https://creativecommons.org/licenses/by/4.0/",
        "terms_url": "https://olsig.io/terms#data-license",
        "governance_policy_version": GOVERNANCE_POLICY_VERSION,
        "as_of": cal_obj.get("as_of"),
        "week_label": cal_obj.get("week_label"),
        "calibration_vintage": cal_obj.get("vintage"),
        "arena_vintage": arena_obj.get("vintage"),
        "summary": {
            "n_settled": overall.get("n_settled"),
            "unique_events": overall.get("unique_events"),
            "brier_score": overall.get("brier_score"),
            "brier_skill_vs_coin": overall.get("brier_skill_vs_coin"),
            "ece": overall.get("ece"),
            "log_loss": overall.get("log_loss"),
            "hit_rate": overall.get("hit_rate"),
            "lookahead_violations": (cal_obj.get("backfill_audit") or {}).get("lookahead_violations", 0),
        },
        "verify_brier": {
            "n_settled": verify_result.get("n_settled"),
            "brier_score": verify_result.get("brier_score"),
            "ece": verify_result.get("ece"),
            "row_mismatch_count": verify_result.get("row_mismatch_count"),
            "verified": verify_result.get("verified"),
        },
        "governance_checks": gov_checks,
        "source_urls": source_urls,
        "files": file_entries,
    }
    manifest_text = json.dumps(manifest, indent=2, ensure_ascii=False) + "\n"
    _assert_clean_texts({"latest/manifest.json": manifest_text})
    (latest_dir / "manifest.json").write_text(manifest_text, encoding="utf-8")
    return manifest


def verify_existing(out_dir: Path) -> dict[str, Any]:
    latest_dir = out_dir / "latest"
    manifest_path = latest_dir / "manifest.json"
    if not manifest_path.is_file():
        raise DatasetValidationError(f"Missing manifest: {manifest_path}")
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    scan_targets: dict[str, str] = {}
    for rel, meta in (manifest.get("files") or {}).items():
        fp = out_dir / rel
        if not fp.is_file():
            raise DatasetValidationError(f"Missing dataset file: {fp}")
        raw_bytes = fp.read_bytes()
        digest = _sha256_bytes(raw_bytes)
        if digest != meta.get("sha256"):
            raise DatasetValidationError(f"SHA-256 mismatch for {rel}: expected {meta.get('sha256')}, got {digest}")
        scan_targets[rel] = raw_bytes.decode("utf-8")
    for name in ("CITATION.cff", "README.md"):
        fp = out_dir / name
        if fp.is_file():
            scan_targets[name] = fp.read_text(encoding="utf-8")
    scan_targets["latest/manifest.json"] = manifest_path.read_text(encoding="utf-8")
    gov_checks = _assert_clean_texts(scan_targets)
    return {
        "verified_files": len(manifest.get("files") or {}),
        "governance_checks": gov_checks,
        "summary": manifest.get("summary"),
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Sync Olsig calibration & Prediction Arena dataset (0-LLM, stdlib).")
    parser.add_argument("--base-url", default=DEFAULT_BASE_URL, help="Public Olsig origin URL.")
    parser.add_argument("--out-dir", type=Path, default=Path("datasets"), help="Output directory.")
    parser.add_argument("--verify-only", action="store_true", help="Verify existing snapshot without fetching.")
    args = parser.parse_args(argv)

    try:
        if args.verify_only:
            result = verify_existing(args.out_dir)
            print(json.dumps(result, indent=2))
            return 0
        manifest = sync_dataset(args.base_url, args.out_dir)
        print(
            json.dumps(
                {
                    "status": "ok",
                    "out_dir": str(args.out_dir),
                    "summary": manifest["summary"],
                    "verify_brier": manifest["verify_brier"],
                    "governance_checks": manifest["governance_checks"],
                    "files": len(manifest["files"]),
                },
                indent=2,
            )
        )
        return 0
    except DatasetValidationError as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
