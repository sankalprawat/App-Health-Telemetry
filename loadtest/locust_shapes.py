"""Locust LoadTestShape definitions for continuous Ramp-Up and Spike tests."""

from __future__ import annotations

import os
from locust import LoadTestShape

# Import MixedWorkloadUser so Locust discovers it when running this file
from locustfile import MixedWorkloadUser  # noqa: F401


class ConfiguredShape(LoadTestShape):
    """Switch between ramp and spike shapes via LOCUST_SHAPE env var."""

    def tick(self) -> tuple[int, float] | None:
        mode = os.environ.get("LOCUST_SHAPE", "ramp").strip().lower()
        t = self.get_run_time()

        if mode == "spike":
            # 0-15s: baseline 3 VUs; 15-40s: sudden spike to 35 VUs; 40-60s: recover at 3 VUs
            if t < 15:
                return (3, 3.0)
            if t < 40:
                return (35, 35.0)
            if t < 60:
                return (3, 35.0)
            return None

        # Default: ramp-up across 6 steps (2 -> 5 -> 10 -> 15 -> 25 -> 40 VUs, 15s each = 90s)
        stages = [
            (15, 2, 2.0),
            (30, 5, 5.0),
            (45, 10, 5.0),
            (60, 15, 5.0),
            (75, 25, 10.0),
            (90, 40, 15.0),
        ]
        for end_time, users, spawn_rate in stages:
            if t < end_time:
                return (users, spawn_rate)
        return None
