from __future__ import annotations

import math
from datetime import datetime, timezone
from typing import Any

from .models import NodeConnectivity, SensorHealthReport, TelemetryPayload

# Physical measurement bounds for realistic NER landslide sensors.
SENSOR_BOUNDS: dict[str, tuple[float, float]] = {
    "rainfall_mm_hr": (0.0, 300.0),
    "soil_moisture_pct": (0.0, 100.0),
    "tilt_deg": (0.0, 90.0),
    "vibration_g": (0.0, 10.0),
    "temperature_c": (-15.0, 60.0),
    "humidity_pct": (0.0, 100.0),
    "battery_v": (2.8, 4.4),
}

CRITICAL_SENSORS = ("rainfall_mm_hr", "soil_moisture_pct", "tilt_deg")


def _is_valid_number(value: Any) -> bool:
    return isinstance(value, (int, float)) and not math.isnan(value) and not math.isinf(value)


def evaluate_sensor_health(
    payload: TelemetryPayload,
    recent_history: list[dict[str, Any]] | None = None,
) -> SensorHealthReport:
    """
    Validates raw sensor telemetry before AI/rule risk scoring.
    Separates hardware faults (open-circuit probes, out-of-range ADC readings,
    low battery) from genuine geotechnical risk to prevent false evacuation alarms.
    """
    faulty_sensors: list[str] = []
    warnings: list[str] = []
    sensor_states: dict[str, str] = {}

    data = payload.model_dump()
    for field, (low, high) in SENSOR_BOUNDS.items():
        val = data.get(field)
        if not _is_valid_number(val):
            faulty_sensors.append(field)
            sensor_states[field] = "FAULT"
            warnings.append(f"{field} is missing or NaN (possible disconnected sensor).")
            continue

        if val < low or val > high:
            faulty_sensors.append(field)
            sensor_states[field] = "FAULT"
            warnings.append(
                f"{field}={val} is outside physical range [{low}, {high}]."
            )
            continue

        sensor_states[field] = "OK"

    # Battery health warning (non-fatal until below 3.2V)
    if _is_valid_number(payload.battery_v) and payload.battery_v is not None:
        if payload.battery_v < 3.4:
            warnings.append(
                f"Low node battery ({payload.battery_v:.2f} V) — check solar/Li-ion pack."
            )

    # Flatline / stuck-sensor check for soil moisture when >= 6 identical non-zero readings occur
    if recent_history and len(recent_history) >= 6 and sensor_states.get("soil_moisture_pct") == "OK":
        last_vals = [
            r.get("soil_moisture_pct")
            for r in recent_history[-6:]
            if _is_valid_number(r.get("soil_moisture_pct"))
        ]
        if len(last_vals) == 6 and len(set(round(v, 3) for v in last_vals)) == 1:
            if payload.soil_moisture_pct is not None and round(payload.soil_moisture_pct, 3) == round(last_vals[0], 3):
                if payload.rainfall_mm_hr and payload.rainfall_mm_hr > 15.0:
                    warnings.append(
                        "Soil moisture reading appears flatlined despite active rainfall."
                    )

    critical_fault = any(s in CRITICAL_SENSORS for s in faulty_sensors)
    if critical_fault:
        status = "FAULT"
        is_healthy = False
    elif faulty_sensors or warnings:
        status = "DEGRADED"
        is_healthy = True
    else:
        status = "OK"
        is_healthy = True

    return SensorHealthReport(
        is_healthy=is_healthy,
        status=status,
        faulty_sensors=faulty_sensors,
        warnings=warnings,
        sensor_states=sensor_states,  # type: ignore[arg-type]
    )


def compute_connectivity(
    last_seen_iso: str | None,
    online_window_sec: int = 45,
    stale_window_sec: int = 180,
) -> NodeConnectivity:
    if not last_seen_iso:
        return "OFFLINE"
    try:
        dt = datetime.fromisoformat(last_seen_iso)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        age_sec = (datetime.now(timezone.utc) - dt).total_seconds()
    except ValueError:
        return "OFFLINE"

    if age_sec <= online_window_sec:
        return "ONLINE"
    if age_sec <= stale_window_sec:
        return "STALE"
    return "OFFLINE"
