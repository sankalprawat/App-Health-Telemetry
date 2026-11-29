"""Summarize all Locust CSV histories and resource timelines for REPORT.md."""

from __future__ import annotations

import csv
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent / "results"

for scen in [
    "01_baseline_3vu_30s",
    "02_ramp_up_2_to_40vu_90s",
    "03_soak_6vu_90s",
    "04_spike_3_to_35_to_3vu_60s",
]:
    print(f"\n=== {scen} ===")
    hist_path = ROOT / scen / "locust_stats_history.csv"
    with open(hist_path, encoding="utf-8") as f:
        rows = [r for r in csv.DictReader(f) if r["Name"] == "Aggregated"]
    if rows:
        t0 = int(rows[0]["Timestamp"])
        step = max(1, len(rows) // 10)
        indices = list(range(0, len(rows), step))
        if indices[-1] != len(rows) - 1:
            indices.append(len(rows) - 1)
        for i in indices:
            r = rows[i]
            dt = int(r["Timestamp"]) - t0
            print(
                f"  t={dt:3d}s | vu={r['User Count']:>2s} | rps={r['Requests/s']:>5s} | "
                f"fail/s={r['Failures/s']:>5s} | p50={r['50%']:>6s} | p95={r['95%']:>6s} | "
                f"reqs={r['Total Request Count']:>4s} fails={r['Total Failure Count']:>3s}"
            )
    tl = json.loads((ROOT / scen / "resource_timeline.json").read_text(encoding="utf-8"))
    if tl:
        rss_vals = [x["uvicorn_rss_mb"] for x in tl]
        cpu_vals = [x["uvicorn_cpu_pct"] for x in tl]
        print(
            f"  RSS: start={rss_vals[0]}MB -> q1={rss_vals[len(rss_vals)//4]}MB -> "
            f"mid={rss_vals[len(rss_vals)//2]}MB -> q3={rss_vals[3*len(rss_vals)//4]}MB -> "
            f"end={rss_vals[-1]}MB (peak={max(rss_vals)}MB)"
        )
        print(
            f"  CPU: avg={sum(cpu_vals)/len(cpu_vals):.1f}% peak={max(cpu_vals):.1f}% "
            f"journal_active_pct={sum(1 for x in tl if x.get('journal_active'))/len(tl)*100:.1f}%"
        )

print("\n=== ALL SAVED ENDPOINT SUMMARIES ===")
for p in sorted(ROOT.glob("*/summary.json")):
    d = json.loads(p.read_text(encoding="utf-8"))
    agg = d["locust"]["aggregated"]
    res = d["resources"]
    print(
        f"{d['scenario']:28s} | rps={agg.get('rps',0):6.1f} | "
        f"p50={agg.get('p50_ms',0):7.1f} p95={agg.get('p95_ms',0):7.1f} p99={agg.get('p99_ms',0):7.1f} | "
        f"err={agg.get('error_rate_pct',0):5.2f}% ({agg.get('failures',0):5d}/{agg.get('requests',0):5d}) | "
        f"cpu_avg={res.get('uvicorn_cpu_avg_pct',0):5.1f}% cpu_pk={res.get('uvicorn_cpu_peak_pct',0):5.1f}% "
        f"rss_pk={res.get('uvicorn_rss_peak_mb',0):5.1f}MB"
    )
