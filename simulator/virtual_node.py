"""
TerraGuard AI — Python Virtual-Sensor Node Simulator
====================================================
Simulates field landslide-monitoring sensor nodes deployed across India's
North Eastern Region (NER) without requiring physical ESP32 hardware.

Features:
- Realistic hydro-mechanical telemetry (rainfall, soil moisture, tilt, vibration, temp/humidity, battery, RSSI)
- Virtual local edge failsafe alarm (fires locally even during network outage)
- Offline ring-buffer queueing and automatic batch sync upon reconnection
- Demo scenarios: normal, monsoon_ramp, critical_tilt, sensor_fault, offline_recovery, multi_node

Usage:
    python virtual_node.py --scenario monsoon_ramp --node NER-MZ-01 --interval 1.5 --steps 12
"""

from __future__ import annotations

import argparse
import json
import random
import sys
import time
import urllib.error
import urllib.request
from collections import deque
from datetime import datetime, timezone
from typing import Any

DEFAULT_NODES = ["NER-MZ-01", "NER-ML-02", "NER-SK-03", "NER-ML-04"]


class VirtualSensorNode:
    def __init__(self, node_id: str, api_url: str, buffer_size: int = 100) -> None:
        self.node_id = node_id
        self.api_url = api_url.rstrip("/")
        self.offline_buffer: deque[dict[str, Any]] = deque(maxlen=buffer_size)
        self.battery_v = round(random.uniform(3.92, 4.10), 2)
        self.soil_moisture = random.uniform(32.0, 42.0)
        self.tilt_deg = random.uniform(0.30, 0.55)

    @staticmethod
    def _evaluate_edge_failsafe(packet: dict[str, Any]) -> bool:
        """
        Mirrors on-node deterministic edge safety rules so local buzzer/LED
        activates immediately even if cellular/Wi-Fi connectivity is down.
        """
        rain = packet.get("rainfall_mm_hr") or 0.0
        moist = packet.get("soil_moisture_pct") or 0.0
        tilt = packet.get("tilt_deg") or 0.0
        vib = packet.get("vibration_g") or 0.0
        if moist > 100.0 or moist < 0.0 or tilt > 90.0:
            # Do not fire evacuation buzzer on obvious sensor hardware fault
            return False
        return (
            tilt >= 3.8
            or vib >= 0.65
            or (rain >= 70.0 and moist >= 82.0)
        )

    def generate_packet(self, scenario: str, step: int, total_steps: int) -> dict[str, Any]:
        progress = step / max(1, total_steps - 1)
        temp_c = round(random.uniform(18.5, 24.0), 1)
        humidity_pct = round(random.uniform(74.0, 96.0), 1)
        rssi_dbm = random.randint(-78, -58)
        self.battery_v = max(3.35, round(self.battery_v - random.uniform(0.0, 0.005), 3))

        if scenario == "normal":
            rain = round(max(0.0, random.gauss(3.5, 1.8)), 1)
            self.soil_moisture = round(min(48.0, max(25.0, self.soil_moisture + random.uniform(-0.6, 0.6))), 1)
            self.tilt_deg = round(max(0.1, min(0.85, self.tilt_deg + random.uniform(-0.04, 0.04))), 2)
            vib = round(random.uniform(0.01, 0.04), 3)

        elif scenario == "monsoon_ramp":
            # Smoothly escalates from light monsoon -> heavy downpour -> saturated slope -> critical tilt
            rain = round(5.0 + progress * 88.0 + random.uniform(-2.0, 2.0), 1)
            self.soil_moisture = round(min(96.0, 38.0 + progress * 55.0 + random.uniform(-0.8, 0.8)), 1)
            self.tilt_deg = round(0.45 + (progress ** 1.6) * 4.1 + random.uniform(-0.05, 0.05), 2)
            vib = round(0.02 + (progress ** 2) * 0.68, 3)
            humidity_pct = round(min(99.0, 82.0 + progress * 16.0), 1)

        elif scenario == "critical_tilt":
            rain = round(random.uniform(20.0, 35.0), 1)
            self.soil_moisture = round(random.uniform(74.0, 84.0), 1)
            if step >= max(1, total_steps // 3):
                self.tilt_deg = round(random.uniform(4.4, 6.8), 2)
                vib = round(random.uniform(0.72, 1.25), 3)
            else:
                self.tilt_deg = round(random.uniform(1.0, 1.5), 2)
                vib = round(random.uniform(0.05, 0.12), 3)

        elif scenario == "sensor_fault":
            rain = round(random.uniform(8.0, 14.0), 1)
            # Inject physically impossible open-circuit soil moisture reading halfway through
            if step >= 2:
                self.soil_moisture = 152.4
                self.battery_v = 3.28
            else:
                self.soil_moisture = round(random.uniform(35.0, 42.0), 1)
            self.tilt_deg = round(random.uniform(0.35, 0.55), 2)
            vib = round(random.uniform(0.01, 0.04), 3)

        elif scenario == "offline_recovery":
            rain = round(18.0 + progress * 38.0, 1)
            self.soil_moisture = round(55.0 + progress * 26.0, 1)
            self.tilt_deg = round(1.1 + progress * 1.9, 2)
            vib = round(0.08 + progress * 0.24, 3)
            rssi_dbm = -94

        else:
            raise ValueError(f"Unsupported scenario: {scenario}")

        packet: dict[str, Any] = {
            "node_id": self.node_id,
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "rainfall_mm_hr": rain,
            "rainfall_24h_mm": round(rain * 2.4 + (35.0 if scenario in ("monsoon_ramp", "offline_recovery") else 8.0), 1),
            "soil_moisture_pct": self.soil_moisture,
            "tilt_deg": self.tilt_deg,
            "vibration_g": vib,
            "temperature_c": temp_c,
            "humidity_pct": humidity_pct,
            "battery_v": self.battery_v,
            "rssi_dbm": rssi_dbm,
            "buffered_offline": False,
        }
        packet["edge_alarm_active"] = self._evaluate_edge_failsafe(packet)
        return packet

    def _post_json(self, path: str, body: dict[str, Any]) -> dict[str, Any]:
        req = urllib.request.Request(
            url=f"{self.api_url}{path}",
            data=json.dumps(body).encode("utf-8"),
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=5.0) as resp:
            return json.loads(resp.read().decode("utf-8"))

    def send_or_buffer(self, packet: dict[str, Any], force_offline: bool = False) -> None:
        if packet["edge_alarm_active"]:
            print(
                f"  [LOCAL EDGE BUZZER ALARM] {self.node_id} -> "
                f"Tilt={packet['tilt_deg']} deg | Rain={packet['rainfall_mm_hr']} mm/hr | "
                f"Moisture={packet['soil_moisture_pct']}% | Vib={packet['vibration_g']} g"
            )

        if force_offline:
            packet["buffered_offline"] = True
            self.offline_buffer.append(packet)
            print(
                f"  [OFFLINE BUFFER] {self.node_id} queued packet "
                f"(buffer={len(self.offline_buffer)}) | Rain={packet['rainfall_mm_hr']} mm/hr"
            )
            return

        # Flush any queued offline readings first
        if self.offline_buffer:
            queued = list(self.offline_buffer)
            try:
                res = self._post_json("/api/telemetry/batch", {"packets": queued})
                self.offline_buffer.clear()
                latest_risk = res["latest"]["telemetry"]["risk"]["risk_level"]
                print(
                    f"  [RECOVERY SYNC] {self.node_id} flushed {res['synced_count']} buffered packets "
                    f"-> Latest Risk: {latest_risk}"
                )
            except (urllib.error.URLError, TimeoutError) as exc:
                packet["buffered_offline"] = True
                self.offline_buffer.append(packet)
                print(f"  [RETRY BUFFER] Backend unreachable ({exc}); buffer={len(self.offline_buffer)}")
                return

        try:
            res = self._post_json("/api/telemetry", packet)
            risk = res["telemetry"]["risk"]
            health = res["telemetry"]["health"]
            alert = res.get("alert")
            alert_tag = (
                f" | ALERT: {alert['severity']} ({alert.get('ndma_advisory', alert['alert_type'])})"
                if alert
                else ""
            )
            lt_susc = risk.get("long_term_susceptibility", {}).get("score", 0.0)
            st_prob = risk.get("short_term_probability", {}).get("probability_pct", 0.0)
            print(
                f"  [TX OK] {self.node_id} | Rain={packet['rainfall_mm_hr']:5.1f} mm/hr "
                f"| Moist={packet['soil_moisture_pct']:5.1f}% | Tilt={packet['tilt_deg']:4.2f} deg "
                f"| Health={health['status']:8s} | Risk={risk['risk_level']:8s} ({risk['risk_score']:5.1f}) "
                f"| Susc={lt_susc:4.1f} Prob={st_prob:4.1f}%{alert_tag}"
            )
        except (urllib.error.URLError, TimeoutError) as exc:
            packet["buffered_offline"] = True
            self.offline_buffer.append(packet)
            print(f"  [TX FAILED -> BUFFERED] {self.node_id} ({exc}); buffer={len(self.offline_buffer)}")


def main() -> None:
    parser = argparse.ArgumentParser(description="TerraGuard AI Python Virtual-Sensor Simulator")
    parser.add_argument(
        "--api",
        default="http://127.0.0.1:8000",
        help="TerraGuard AI FastAPI backend URL (default: http://127.0.0.1:8000)",
    )
    parser.add_argument(
        "--node",
        default="NER-MZ-01",
        help="Target node ID (NER-MZ-01, NER-ML-02, NER-SK-03, NER-ML-04)",
    )
    parser.add_argument(
        "--scenario",
        default="monsoon_ramp",
        choices=["normal", "monsoon_ramp", "critical_tilt", "sensor_fault", "offline_recovery", "multi_node"],
        help="Simulation scenario to run",
    )
    parser.add_argument("--steps", type=int, default=10, help="Number of telemetry steps to simulate")
    parser.add_argument("--interval", type=float, default=1.5, help="Delay between steps in seconds")
    args = parser.parse_args()

    print("=" * 78)
    print(f"TerraGuard AI Virtual-Sensor Simulator | Scenario: {args.scenario}")
    print(f"Backend: {args.api} | Steps: {args.steps} | Interval: {args.interval}s")
    print("=" * 78)

    if args.scenario == "multi_node":
        nodes = [VirtualSensorNode(nid, args.api) for nid in DEFAULT_NODES]
        scenarios = ["normal", "monsoon_ramp", "critical_tilt", "offline_recovery"]
        for step in range(args.steps):
            print(f"\n--- Tick {step + 1}/{args.steps} ---")
            for node, sc in zip(nodes, scenarios):
                pkt = node.generate_packet(sc, step, args.steps)
                node.send_or_buffer(pkt)
            if step < args.steps - 1:
                time.sleep(args.interval)
        return

    node = VirtualSensorNode(args.node, args.api)
    for step in range(args.steps):
        pkt = node.generate_packet(args.scenario, step, args.steps)
        # In offline_recovery, simulate network outage during middle steps then reconnect
        simulate_outage = args.scenario == "offline_recovery" and (1 <= step <= max(2, args.steps - 3))
        node.send_or_buffer(pkt, force_offline=simulate_outage)
        if step < args.steps - 1:
            time.sleep(args.interval)

    # Ensure any remaining buffered packets are flushed at the end
    if node.offline_buffer:
        final_pkt = node.generate_packet(args.scenario, args.steps - 1, args.steps)
        node.send_or_buffer(final_pkt, force_offline=False)


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        print("\nSimulator stopped by user.")
        sys.exit(0)
