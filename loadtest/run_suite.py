"""Orchestrates Phase 2 stress tests against an isolated local FastAPI + SQLite instance.

All server lifecycles, Locust runs, CPU/memory/DB samplers, and raw CSV/JSON outputs
run strictly locally (127.0.0.1:8009 + loadtest/perf_test.db). Never touches production/Supabase.
"""

from __future__ import annotations

import csv
import json
import os
import shutil
import sqlite3
import subprocess
import sys
import threading
import time
import urllib.request
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

import psutil

ROOT = Path(__file__).resolve().parent.parent
BACKEND_DIR = ROOT / "backend"
LOADTEST_DIR = ROOT / "loadtest"
RESULTS_DIR = LOADTEST_DIR / "results"
DB_PATH = LOADTEST_DIR / "perf_test.db"
DB_BACKUP_PATH = LOADTEST_DIR / "perf_test_baseline.db"
BACKEND_PY = BACKEND_DIR / ".venv" / "Scripts" / "python.exe"
LOCUST_EXE = LOADTEST_DIR / ".venv" / "Scripts" / "locust.exe"
HOST = "http://127.0.0.1:8009"


def _db_snapshot(db_path: Path = DB_PATH) -> dict[str, Any]:
    size_mb = db_path.stat().st_size / (1024 * 1024) if db_path.exists() else 0.0
    counts: dict[str, int] = {}
    if db_path.exists():
        try:
            conn = sqlite3.connect(f"file:{db_path}?mode=ro", uri=True, timeout=2.0)
            cur = conn.cursor()
            for tbl in ("http_events", "llm_spans", "incidents", "git_commits"):
                cur.execute(f"SELECT COUNT(*) FROM {tbl}")
                counts[tbl] = int(cur.fetchone()[0])
            conn.close()
        except Exception as exc:
            counts["error"] = -1
            counts["note"] = str(exc)  # type: ignore[assignment]
    return {"db_size_mb": round(size_mb, 3), "row_counts": counts}


def _prepare_scenario_db(tag: str) -> Path:
    if not DB_BACKUP_PATH.exists():
        raise RuntimeError(f"Missing baseline DB backup at {DB_BACKUP_PATH}")
    run_db = LOADTEST_DIR / f"perf_run_{tag}.db"
    for suffix in ("", "-wal", "-shm", "-journal"):
        p = Path(f"{run_db}{suffix}")
        if p.exists():
            try:
                p.unlink()
            except PermissionError:
                pass
    shutil.copy2(DB_BACKUP_PATH, run_db)
    return run_db


def _cleanup_scenario_db(run_db: Path) -> None:
    for suffix in ("", "-wal", "-shm", "-journal"):
        p = Path(f"{run_db}{suffix}")
        if p.exists():
            try:
                p.unlink()
            except PermissionError:
                pass


def _start_uvicorn(*, rate_limiting: bool = False, db_path: Path = DB_PATH) -> subprocess.Popen[str]:
    env = os.environ.copy()
    env["APP_ENV"] = "test"
    env["DATABASE_URL"] = f"sqlite+aiosqlite:///{db_path.as_posix()}"
    env["JWT_SECRET_KEY"] = "loadtest-local-jwt-secret-key-at-least-32-bytes-long"
    env["ENCRYPTION_KEY"] = "NiqKCie38kNBqUdCmvOzYeTG-UxkJn4GDRGdNN_xkD8="
    env["ENABLE_RATE_LIMITING"] = "true" if rate_limiting else "false"
    env["ENABLE_AUTO_EMBEDDING"] = "false"
    env["ENABLE_GITHUB_POLLER"] = "false"
    env["ENABLE_RETENTION_CLEANUP"] = "false"
    env["PYTHONUNBUFFERED"] = "1"

    log_path = RESULTS_DIR / f"uvicorn_{'rl' if rate_limiting else 'uncapped'}.log"
    log_file = open(log_path, "a", encoding="utf-8")

    proc = subprocess.Popen(
        [
            str(BACKEND_PY),
            "-m",
            "uvicorn",
            "app.main:app",
            "--host",
            "127.0.0.1",
            "--port",
            "8009",
            "--log-level",
            "warning",
        ],
        cwd=str(BACKEND_DIR),
        env=env,
        stdout=log_file,
        stderr=log_file,
        text=True,
    )
    proc._log_file = log_file  # type: ignore[attr-defined]
    proc._db_path = db_path  # type: ignore[attr-defined]

    deadline = time.time() + 20.0
    while time.time() < deadline:
        if proc.poll() is not None:
            raise RuntimeError(f"Uvicorn exited early with code {proc.returncode}")
        try:
            with urllib.request.urlopen(f"{HOST}/api/v1/health", timeout=1.5) as resp:
                if resp.status == 200:
                    return proc
        except Exception:
            time.sleep(0.25)
    proc.terminate()
    raise RuntimeError("Uvicorn failed to become healthy within 20s")


def _stop_uvicorn(proc: subprocess.Popen[str]) -> None:
    children: list[psutil.Process] = []
    try:
        parent = psutil.Process(proc.pid)
        children = parent.children(recursive=True)
        for child in children:
            try:
                child.terminate()
            except (psutil.NoSuchProcess, psutil.AccessDenied):
                pass
    except (psutil.NoSuchProcess, psutil.AccessDenied):
        pass
    if proc.poll() is None:
        proc.terminate()
        try:
            proc.wait(timeout=8)
        except subprocess.TimeoutExpired:
            proc.kill()
            proc.wait(timeout=5)
    if children:
        _, alive = psutil.wait_procs(children, timeout=6)
        for p in alive:
            try:
                p.kill()
            except (psutil.NoSuchProcess, psutil.AccessDenied):
                pass
        psutil.wait_procs(alive, timeout=3)
    log_file = getattr(proc, "_log_file", None)
    if log_file is not None:
        log_file.close()
    time.sleep(0.3)


@dataclass
class ResourceMonitor:
    pid: int
    interval: float = 0.5
    samples: list[dict[str, Any]] = field(default_factory=list)
    _stop: threading.Event = field(default_factory=threading.Event)
    _thread: threading.Thread | None = None
    _tracked: dict[int, psutil.Process] = field(default_factory=dict)

    def _refresh_procs(self) -> list[psutil.Process]:
        """Track the root Uvicorn process and all child processes (Windows venv stub spawns real python.exe)."""
        root = self._tracked.get(self.pid)
        if root is None:
            root = psutil.Process(self.pid)
            root.cpu_percent(interval=None)
            self._tracked[self.pid] = root
        procs: list[psutil.Process] = []
        try:
            procs.append(root)
            for child in root.children(recursive=True):
                if child.pid not in self._tracked:
                    child.cpu_percent(interval=None)
                    self._tracked[child.pid] = child
                procs.append(self._tracked[child.pid])
        except (psutil.NoSuchProcess, psutil.AccessDenied):
            pass
        return procs

    def start(self) -> None:
        self._refresh_procs()
        psutil.cpu_percent(interval=None)
        self._thread = threading.Thread(target=self._loop, daemon=True)
        self._thread.start()

    def _loop(self) -> None:
        t0 = time.monotonic()
        while not self._stop.is_set():
            try:
                procs = self._refresh_procs()
                if not procs:
                    break
                cpu_raw = 0.0
                rss_bytes = 0
                threads = 0
                for p in procs:
                    try:
                        cpu_raw += p.cpu_percent(interval=None)
                        rss_bytes += p.memory_info().rss
                        threads += p.num_threads()
                    except (psutil.NoSuchProcess, psutil.AccessDenied):
                        continue
                sys_cpu = psutil.cpu_percent(interval=None)
                rss_mb = rss_bytes / (1024 * 1024)
                db_mb = DB_PATH.stat().st_size / (1024 * 1024) if DB_PATH.exists() else 0.0
                journal_exists = Path(f"{DB_PATH}-journal").exists()
                self.samples.append(
                    {
                        "t": round(time.monotonic() - t0, 2),
                        "uvicorn_cpu_pct": round(cpu_raw, 1),
                        "system_cpu_pct": round(sys_cpu, 1),
                        "uvicorn_rss_mb": round(rss_mb, 2),
                        "uvicorn_threads": threads,
                        "db_size_mb": round(db_mb, 3),
                        "journal_active": journal_exists,
                    }
                )
            except (psutil.NoSuchProcess, psutil.AccessDenied):
                break
            self._stop.wait(self.interval)

    def stop(self) -> dict[str, Any]:
        self._stop.set()
        if self._thread is not None:
            self._thread.join(timeout=3.0)
        if not self.samples:
            return {}
        cpus = [s["uvicorn_cpu_pct"] for s in self.samples]
        sys_cpus = [s["system_cpu_pct"] for s in self.samples]
        rss = [s["uvicorn_rss_mb"] for s in self.samples]
        threads = [s["uvicorn_threads"] for s in self.samples]
        return {
            "sample_count": len(self.samples),
            "uvicorn_cpu_avg_pct": round(sum(cpus) / len(cpus), 1),
            "uvicorn_cpu_peak_pct": round(max(cpus), 1),
            "system_cpu_avg_pct": round(sum(sys_cpus) / len(sys_cpus), 1),
            "system_cpu_peak_pct": round(max(sys_cpus), 1),
            "uvicorn_rss_start_mb": rss[0],
            "uvicorn_rss_end_mb": rss[-1],
            "uvicorn_rss_peak_mb": round(max(rss), 2),
            "uvicorn_threads_peak": max(threads),
            "timeline": self.samples,
        }


def _safe_float(val: str | None) -> float:
    if val is None:
        return 0.0
    s = val.strip()
    if not s or s.upper() == "N/A":
        return 0.0
    try:
        return float(s)
    except ValueError:
        return 0.0


def _parse_locust_csv(prefix: Path) -> dict[str, Any]:
    stats_path = Path(f"{prefix}_stats.csv")
    failures_path = Path(f"{prefix}_failures.csv")
    history_path = Path(f"{prefix}_stats_history.csv")

    endpoints: list[dict[str, Any]] = []
    aggregated: dict[str, Any] = {}

    if stats_path.exists():
        with open(stats_path, encoding="utf-8") as f:
            reader = csv.DictReader(f)
            for row in reader:
                req_cnt = int(row.get("Request Count") or 0)
                fail_cnt = int(row.get("Failure Count") or 0)
                item = {
                    "type": row.get("Type", ""),
                    "name": row.get("Name", ""),
                    "requests": req_cnt,
                    "failures": fail_cnt,
                    "error_rate_pct": round((fail_cnt / req_cnt) * 100.0, 2) if req_cnt else 0.0,
                    "rps": round(_safe_float(row.get("Requests/s")), 2),
                    "avg_ms": round(_safe_float(row.get("Average Response Time")), 1),
                    "min_ms": round(_safe_float(row.get("Min Response Time")), 1),
                    "p50_ms": round(_safe_float(row.get("50%")), 1),
                    "p95_ms": round(_safe_float(row.get("95%")), 1),
                    "p99_ms": round(_safe_float(row.get("99%")), 1),
                    "max_ms": round(_safe_float(row.get("Max Response Time")), 1),
                }
                if row.get("Name") == "Aggregated":
                    aggregated = item
                else:
                    endpoints.append(item)

    failures: list[dict[str, Any]] = []
    if failures_path.exists():
        with open(failures_path, encoding="utf-8") as f:
            for row in csv.DictReader(f):
                failures.append(
                    {
                        "method": row.get("Method", ""),
                        "name": row.get("Name", ""),
                        "error": row.get("Error", ""),
                        "occurrences": int(row.get("Occurrences") or 0),
                    }
                )

    history_points = 0
    if history_path.exists():
        with open(history_path, encoding="utf-8") as f:
            history_points = max(0, sum(1 for _ in f) - 1)

    return {
        "aggregated": aggregated,
        "endpoints": endpoints,
        "failures": failures,
        "history_rows": history_points,
    }


def run_locust_scenario(
    name: str,
    uvicorn_proc: subprocess.Popen[str],
    *,
    locustfile: str = "locustfile.py",
    user_class: str | None = None,
    users: int | None = None,
    spawn_rate: float | None = None,
    run_time: str | None = None,
    extra_env: dict[str, str] | None = None,
) -> dict[str, Any]:
    out_dir = RESULTS_DIR / name
    out_dir.mkdir(parents=True, exist_ok=True)
    csv_prefix = out_dir / "locust"

    cmd = [
        str(LOCUST_EXE),
        "-f",
        str(LOADTEST_DIR / locustfile),
        "--headless",
        "--host",
        HOST,
        "--csv",
        str(csv_prefix),
        "--csv-full-history",
        "--only-summary",
    ]
    if users is not None:
        cmd.extend(["-u", str(users)])
    if spawn_rate is not None:
        cmd.extend(["-r", str(spawn_rate)])
    if run_time is not None:
        cmd.extend(["-t", run_time])
    if user_class is not None:
        cmd.append(user_class)

    env = os.environ.copy()
    env["PYTHONPATH"] = str(LOADTEST_DIR)
    if extra_env:
        env.update(extra_env)

    db_path = getattr(uvicorn_proc, "_db_path", DB_PATH)
    db_before = _db_snapshot(db_path)
    monitor = ResourceMonitor(uvicorn_proc.pid, interval=0.5)
    monitor.start()
    t0 = time.perf_counter()

    proc = subprocess.run(
        cmd,
        cwd=str(LOADTEST_DIR),
        env=env,
        capture_output=True,
        text=True,
    )
    elapsed = round(time.perf_counter() - t0, 2)
    sys_metrics = monitor.stop()
    db_after = _db_snapshot(db_path)
    parsed = _parse_locust_csv(csv_prefix)

    # Save raw stdout/stderr
    (out_dir / "locust_output.txt").write_text(
        f"EXIT={proc.returncode}\n--- STDOUT ---\n{proc.stdout}\n--- STDERR ---\n{proc.stderr}",
        encoding="utf-8",
    )

    result = {
        "scenario": name,
        "elapsed_s": elapsed,
        "exit_code": proc.returncode,
        "locust": parsed,
        "resources": {k: v for k, v in sys_metrics.items() if k != "timeline"},
        "db_before": db_before,
        "db_after": db_after,
    }
    (out_dir / "summary.json").write_text(json.dumps(result, indent=2), encoding="utf-8")
    (out_dir / "resource_timeline.json").write_text(
        json.dumps(sys_metrics.get("timeline", []), indent=2), encoding="utf-8"
    )

    agg = parsed["aggregated"]
    print(
        f"[{name:26s}] rps={agg.get('rps', 0):6.1f} | "
        f"p50={agg.get('p50_ms', 0):6.1f}ms p95={agg.get('p95_ms', 0):6.1f}ms p99={agg.get('p99_ms', 0):6.1f}ms | "
        f"err={agg.get('error_rate_pct', 0):5.2f}% ({agg.get('failures', 0)}/{agg.get('requests', 0)}) | "
        f"cpu={result['resources'].get('uvicorn_cpu_avg_pct', 0):5.1f}% "
        f"rss={result['resources'].get('uvicorn_rss_peak_mb', 0):5.1f}MB"
    )
    return result


def main() -> None:
    RESULTS_DIR.mkdir(parents=True, exist_ok=True)
    mode = sys.argv[1] if len(sys.argv) > 1 else "all"

    # Ensure baseline DB snapshot exists
    if not DB_PATH.exists():
        raise RuntimeError("Run loadtest/seed_db.py first to create loadtest/perf_test.db")
    if not DB_BACKUP_PATH.exists():
        shutil.copy2(DB_PATH, DB_BACKUP_PATH)

    all_results: list[dict[str, Any]] = []

    if mode in ("all", "endpoints"):
        print("\n=== PART A: ISOLATED PER-ENDPOINT CAPACITY & BREAKING-POINT PROBES ===")
        _restore_baseline_db()
        srv = _start_uvicorn(rate_limiting=False)
        try:
            # Read-only / lightweight endpoints first
            for cname, ucls, vu_list, dur in [
                ("ep_health", "HealthUser", [10, 30], "12s"),
                ("ep_incidents", "IncidentsUser", [10, 30], "12s"),
                ("ep_llm", "LlmMetricsUser", [5, 15, 30], "12s"),
                ("ep_routes", "RoutesUser", [1, 3, 6], "22s"),
                ("ep_overview", "OverviewUser", [2, 6, 15, 25], "12s"),
                ("ep_login", "AuthLoginUser", [4, 10, 18], "12s"),
            ]:
                for vus in vu_list:
                    res = run_locust_scenario(
                        f"{cname}_{vus}vu",
                        srv,
                        user_class=ucls,
                        users=vus,
                        spawn_rate=vus,
                        run_time=dur,
                    )
                    all_results.append(res)
        finally:
            _stop_uvicorn(srv)

        # Isolated ingest tests (restore clean DB before ingest so rows don't distort earlier reads)
        for vus in [2, 6, 15, 25]:
            _restore_baseline_db()
            srv = _start_uvicorn(rate_limiting=False)
            try:
                res = run_locust_scenario(
                    f"ep_ingest_{vus}vu",
                    srv,
                    user_class="IngestUser",
                    users=vus,
                    spawn_rate=vus,
                    run_time="12s",
                )
                all_results.append(res)
            finally:
                _stop_uvicorn(srv)

        # Default rate-limiting verification (ENABLE_RATE_LIMITING=true)
        print("\n=== PART B: DEFAULT RATE-LIMITING CEILING VERIFICATION (429 CHECK) ===")
        _restore_baseline_db()
        srv = _start_uvicorn(rate_limiting=True)
        try:
            all_results.append(
                run_locust_scenario(
                    "ratelimit_ingest_10vu",
                    srv,
                    user_class="IngestUser",
                    users=10,
                    spawn_rate=10,
                    run_time="15s",
                )
            )
            all_results.append(
                run_locust_scenario(
                    "ratelimit_login_5vu",
                    srv,
                    user_class="AuthLoginUser",
                    users=5,
                    spawn_rate=5,
                    run_time="12s",
                )
            )
        finally:
            _stop_uvicorn(srv)

    if mode == "remaining":
        print("\n=== REMAINING ENDPOINT PROBES + RATE-LIMIT CHECKS ===")
        _restore_baseline_db()
        srv = _start_uvicorn(rate_limiting=False)
        try:
            all_results.append(
                run_locust_scenario(
                    "ep_overview_2vu_clean",
                    srv,
                    user_class="OverviewUser",
                    users=2,
                    spawn_rate=2,
                    run_time="12s",
                )
            )
            all_results.append(
                run_locust_scenario(
                    "ep_login_25vu",
                    srv,
                    user_class="AuthLoginUser",
                    users=25,
                    spawn_rate=25,
                    run_time="12s",
                )
            )
        finally:
            _stop_uvicorn(srv)

        _restore_baseline_db()
        srv = _start_uvicorn(rate_limiting=False)
        try:
            all_results.append(
                run_locust_scenario(
                    "ep_ingest_25vu",
                    srv,
                    user_class="IngestUser",
                    users=25,
                    spawn_rate=25,
                    run_time="12s",
                )
            )
        finally:
            _stop_uvicorn(srv)

        print("\n=== DEFAULT RATE-LIMITING CEILING VERIFICATION (429 CHECK) ===")
        _restore_baseline_db()
        srv = _start_uvicorn(rate_limiting=True)
        try:
            all_results.append(
                run_locust_scenario(
                    "ratelimit_ingest_10vu",
                    srv,
                    user_class="IngestUser",
                    users=10,
                    spawn_rate=10,
                    run_time="15s",
                )
            )
            all_results.append(
                run_locust_scenario(
                    "ratelimit_login_5vu",
                    srv,
                    user_class="AuthLoginUser",
                    users=5,
                    spawn_rate=5,
                    run_time="12s",
                )
            )
        finally:
            _stop_uvicorn(srv)

    if mode in ("all", "scenarios", "remaining"):
        print("\n=== PART C: CORE STRESS SCENARIOS (BASELINE, RAMP-UP, SOAK, SPIKE) ===")

        # 1. Baseline Run (3 VUs mixed workload, 30s)
        _restore_baseline_db()
        srv = _start_uvicorn(rate_limiting=False)
        try:
            all_results.append(
                run_locust_scenario(
                    "01_baseline_3vu_30s",
                    srv,
                    user_class="MixedWorkloadUser",
                    users=3,
                    spawn_rate=3,
                    run_time="30s",
                )
            )
        finally:
            _stop_uvicorn(srv)

        # 2. Ramp-Up to Breaking Point (staged 2 -> 5 -> 10 -> 15 -> 25 -> 40 VUs, 90s continuous)
        _restore_baseline_db()
        srv = _start_uvicorn(rate_limiting=False)
        try:
            all_results.append(
                run_locust_scenario(
                    "02_ramp_up_2_to_40vu_90s",
                    srv,
                    locustfile="locust_shapes.py",
                    extra_env={"LOCUST_SHAPE": "ramp"},
                )
            )
        finally:
            _stop_uvicorn(srv)

        # 3. Sustained Load (Soak) Test (6 VUs mixed workload, 90s)
        _restore_baseline_db()
        srv = _start_uvicorn(rate_limiting=False)
        try:
            all_results.append(
                run_locust_scenario(
                    "03_soak_6vu_90s",
                    srv,
                    user_class="MixedWorkloadUser",
                    users=6,
                    spawn_rate=3,
                    run_time="90s",
                )
            )
        finally:
            _stop_uvicorn(srv)

        # 4. Spike Test (3 VUs -> sudden 35 VUs -> recover at 3 VUs, 60s)
        _restore_baseline_db()
        srv = _start_uvicorn(rate_limiting=False)
        try:
            all_results.append(
                run_locust_scenario(
                    "04_spike_3_to_35_to_3vu_60s",
                    srv,
                    locustfile="locust_shapes.py",
                    extra_env={"LOCUST_SHAPE": "spike"},
                )
            )
        finally:
            _stop_uvicorn(srv)

    if mode == "core3":
        print("\n=== CORE STRESS SCENARIOS: RAMP-UP, SOAK, SPIKE ===")
        for tag, scen_name, kwargs in [
            (
                "ramp",
                "02_ramp_up_2_to_40vu_90s",
                {"locustfile": "locust_shapes.py", "extra_env": {"LOCUST_SHAPE": "ramp"}},
            ),
            (
                "soak",
                "03_soak_6vu_90s",
                {"user_class": "MixedWorkloadUser", "users": 6, "spawn_rate": 3, "run_time": "90s"},
            ),
            (
                "spike",
                "04_spike_3_to_35_to_3vu_60s",
                {"locustfile": "locust_shapes.py", "extra_env": {"LOCUST_SHAPE": "spike"}},
            ),
        ]:
            run_db = _prepare_scenario_db(tag)
            srv = _start_uvicorn(rate_limiting=False, db_path=run_db)
            try:
                all_results.append(run_locust_scenario(scen_name, srv, **kwargs))
            finally:
                _stop_uvicorn(srv)
                _cleanup_scenario_db(run_db)

    summary_file = RESULTS_DIR / f"suite_summary_{mode}.json"
    summary_file.write_text(json.dumps(all_results, indent=2), encoding="utf-8")
    print(f"\nSaved suite summary to {summary_file}")


if __name__ == "__main__":
    main()
