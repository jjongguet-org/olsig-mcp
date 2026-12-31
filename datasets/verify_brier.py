#!/usr/bin/env python3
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
