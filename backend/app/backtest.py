from __future__ import annotations

from typing import Any

from .models import TelemetryPayload
from .risk_engine import HybridRiskEngine
from .sensor_health import evaluate_sensor_health

ACADEMIC_DISCLAIMER = (
    "Historical rainfall/trigger calibration replay — timeline constructed to match "
    "documented GSI NLSM susceptibility zones and IMD NER monsoon thresholds for "
    "undergraduate prototype validation. Not raw operational field telemetry."
)

HISTORICAL_EVENTS: dict[str, dict[str, Any]] = {
    "sikkim_gangtok_2023_monsoon": {
        "event_id": "sikkim_gangtok_2023_monsoon",
        "title": "Gangtok / NH-10 Extreme Monsoon Slope Failure",
        "short_label": "Gangtok NH-10 Monsoon",
        "node_id": "NER-SK-03",
        "state": "Sikkim",
        "corridor": "NH-10 / Gangtok–Singtam Corridor",
        "event_date": "Oct 2023 (Monsoon Calibration)",
        "reference_context": (
            "GSI NLSM Sikkim High-Susceptibility Corridor & IMD Gangtok >110 mm/24h "
            "extreme monsoon rainfall trigger calibration profile."
        ),
        "observed_outcome": "Shallow translational debris slide along NH-10 road-cut embankment",
        "academic_disclaimer": ACADEMIC_DISCLAIMER,
        "timeline": [
            {
                "step_index": 0,
                "offset_label": "T-300m",
                "minutes_before_failure": 300,
                "phase": "Pre-event baseline",
                "rainfall_mm_hr": 5.5,
                "rainfall_24h_mm": 32.0,
                "soil_moisture_pct": 44.0,
                "tilt_deg": 0.42,
                "vibration_g": 0.02,
                "observed_hazard": False,
                "threshold_exceeded": False,
            },
            {
                "step_index": 1,
                "offset_label": "T-240m",
                "minutes_before_failure": 240,
                "phase": "Pre-event baseline",
                "rainfall_mm_hr": 16.5,
                "rainfall_24h_mm": 58.0,
                "soil_moisture_pct": 57.5,
                "tilt_deg": 0.85,
                "vibration_g": 0.05,
                "observed_hazard": False,
                "threshold_exceeded": False,
            },
            {
                "step_index": 2,
                "offset_label": "T-180m",
                "minutes_before_failure": 180,
                "phase": "Trigger escalation",
                "rainfall_mm_hr": 36.0,
                "rainfall_24h_mm": 96.0,
                "soil_moisture_pct": 71.0,
                "tilt_deg": 1.65,
                "vibration_g": 0.14,
                "observed_hazard": True,
                "threshold_exceeded": False,
            },
            {
                "step_index": 3,
                "offset_label": "T-120m",
                "minutes_before_failure": 120,
                "phase": "Alert issued (IMD/Slope trigger)",
                "rainfall_mm_hr": 54.0,
                "rainfall_24h_mm": 128.0,
                "soil_moisture_pct": 80.5,
                "tilt_deg": 2.60,
                "vibration_g": 0.28,
                "observed_hazard": True,
                "threshold_exceeded": False,
            },
            {
                "step_index": 4,
                "offset_label": "T-45m",
                "minutes_before_failure": 45,
                "phase": "Critical acceleration",
                "rainfall_mm_hr": 76.0,
                "rainfall_24h_mm": 162.0,
                "soil_moisture_pct": 88.5,
                "tilt_deg": 3.95,
                "vibration_g": 0.56,
                "observed_hazard": True,
                "threshold_exceeded": True,
            },
            {
                "step_index": 5,
                "offset_label": "T-0m",
                "minutes_before_failure": 0,
                "phase": "Observed slope failure",
                "rainfall_mm_hr": 92.0,
                "rainfall_24h_mm": 195.0,
                "soil_moisture_pct": 94.0,
                "tilt_deg": 5.80,
                "vibration_g": 0.94,
                "observed_hazard": True,
                "threshold_exceeded": True,
            },
        ],
    },
    "meghalaya_shillong_2022_cloudburst": {
        "event_id": "meghalaya_shillong_2022_cloudburst",
        "title": "Shillong Peripherals / East Khasi Hills Cloudburst Slip",
        "short_label": "Shillong NH-6 Cloudburst",
        "node_id": "NER-ML-04",
        "state": "Meghalaya",
        "corridor": "NH-6 / Shillong Peripherals Escarpment",
        "event_date": "Jun 2022 (Cloudburst Calibration)",
        "reference_context": (
            "GSI Meghalaya Plateau Susceptibility Map & IMD East Khasi Hills >130 mm/24h "
            "cloudburst trigger calibration profile."
        ),
        "observed_outcome": "Regolith earthflow & retaining-wall slip along Mawphlang–NH-6 escarpment",
        "academic_disclaimer": ACADEMIC_DISCLAIMER,
        "timeline": [
            {
                "step_index": 0,
                "offset_label": "T-240m",
                "minutes_before_failure": 240,
                "phase": "Pre-event baseline",
                "rainfall_mm_hr": 8.0,
                "rainfall_24h_mm": 40.0,
                "soil_moisture_pct": 46.0,
                "tilt_deg": 0.48,
                "vibration_g": 0.02,
                "observed_hazard": False,
                "threshold_exceeded": False,
            },
            {
                "step_index": 1,
                "offset_label": "T-180m",
                "minutes_before_failure": 180,
                "phase": "Pre-event baseline",
                "rainfall_mm_hr": 21.0,
                "rainfall_24h_mm": 72.0,
                "soil_moisture_pct": 60.0,
                "tilt_deg": 1.05,
                "vibration_g": 0.06,
                "observed_hazard": False,
                "threshold_exceeded": False,
            },
            {
                "step_index": 2,
                "offset_label": "T-120m",
                "minutes_before_failure": 120,
                "phase": "Trigger escalation",
                "rainfall_mm_hr": 44.0,
                "rainfall_24h_mm": 118.0,
                "soil_moisture_pct": 74.0,
                "tilt_deg": 1.95,
                "vibration_g": 0.18,
                "observed_hazard": True,
                "threshold_exceeded": False,
            },
            {
                "step_index": 3,
                "offset_label": "T-75m",
                "minutes_before_failure": 75,
                "phase": "Alert issued (IMD/Slope trigger)",
                "rainfall_mm_hr": 68.0,
                "rainfall_24h_mm": 152.0,
                "soil_moisture_pct": 83.0,
                "tilt_deg": 2.85,
                "vibration_g": 0.34,
                "observed_hazard": True,
                "threshold_exceeded": False,
            },
            {
                "step_index": 4,
                "offset_label": "T-30m",
                "minutes_before_failure": 30,
                "phase": "Critical acceleration",
                "rainfall_mm_hr": 88.0,
                "rainfall_24h_mm": 188.0,
                "soil_moisture_pct": 90.0,
                "tilt_deg": 4.10,
                "vibration_g": 0.68,
                "observed_hazard": True,
                "threshold_exceeded": True,
            },
            {
                "step_index": 5,
                "offset_label": "T-0m",
                "minutes_before_failure": 0,
                "phase": "Observed slope failure",
                "rainfall_mm_hr": 104.0,
                "rainfall_24h_mm": 224.0,
                "soil_moisture_pct": 95.5,
                "tilt_deg": 5.45,
                "vibration_g": 0.98,
                "observed_hazard": True,
                "threshold_exceeded": True,
            },
        ],
    },
    "mizoram_aizawl_2024_remal": {
        "event_id": "mizoram_aizawl_2024_remal",
        "title": "Aizawl / NH-54 Post-Cyclone Remal Monsoon Slip",
        "short_label": "Aizawl NH-54 Remal",
        "node_id": "NER-MZ-01",
        "state": "Mizoram",
        "corridor": "NH-54 / Aizawl East Corridor",
        "event_date": "May 2024 (Cyclone Remal Calibration)",
        "reference_context": (
            "GSI Mizoram NLSM Very-High Susceptibility Zone & IMD Aizawl >115 mm/24h "
            "post-Cyclone Remal intense rainfall calibration profile."
        ),
        "observed_outcome": "Steep colluvium & sandstone-shale bedding plane failure near Thuampui",
        "academic_disclaimer": ACADEMIC_DISCLAIMER,
        "timeline": [
            {
                "step_index": 0,
                "offset_label": "T-360m",
                "minutes_before_failure": 360,
                "phase": "Pre-event baseline",
                "rainfall_mm_hr": 6.0,
                "rainfall_24h_mm": 38.0,
                "soil_moisture_pct": 48.0,
                "tilt_deg": 0.50,
                "vibration_g": 0.02,
                "observed_hazard": False,
                "threshold_exceeded": False,
            },
            {
                "step_index": 1,
                "offset_label": "T-270m",
                "minutes_before_failure": 270,
                "phase": "Pre-event baseline",
                "rainfall_mm_hr": 19.0,
                "rainfall_24h_mm": 68.0,
                "soil_moisture_pct": 62.0,
                "tilt_deg": 1.10,
                "vibration_g": 0.06,
                "observed_hazard": False,
                "threshold_exceeded": False,
            },
            {
                "step_index": 2,
                "offset_label": "T-180m",
                "minutes_before_failure": 180,
                "phase": "Trigger escalation",
                "rainfall_mm_hr": 42.0,
                "rainfall_24h_mm": 112.0,
                "soil_moisture_pct": 76.5,
                "tilt_deg": 2.25,
                "vibration_g": 0.21,
                "observed_hazard": True,
                "threshold_exceeded": False,
            },
            {
                "step_index": 3,
                "offset_label": "T-105m",
                "minutes_before_failure": 105,
                "phase": "Alert issued (IMD/Slope trigger)",
                "rainfall_mm_hr": 64.0,
                "rainfall_24h_mm": 148.0,
                "soil_moisture_pct": 84.0,
                "tilt_deg": 3.20,
                "vibration_g": 0.42,
                "observed_hazard": True,
                "threshold_exceeded": False,
            },
            {
                "step_index": 4,
                "offset_label": "T-40m",
                "minutes_before_failure": 40,
                "phase": "Critical acceleration",
                "rainfall_mm_hr": 86.0,
                "rainfall_24h_mm": 182.0,
                "soil_moisture_pct": 91.5,
                "tilt_deg": 4.35,
                "vibration_g": 0.72,
                "observed_hazard": True,
                "threshold_exceeded": True,
            },
            {
                "step_index": 5,
                "offset_label": "T-0m",
                "minutes_before_failure": 0,
                "phase": "Observed slope failure",
                "rainfall_mm_hr": 98.0,
                "rainfall_24h_mm": 215.0,
                "soil_moisture_pct": 96.0,
                "tilt_deg": 6.20,
                "vibration_g": 1.15,
                "observed_hazard": True,
                "threshold_exceeded": True,
            },
        ],
    },
}


def list_historical_events() -> list[dict[str, Any]]:
    return [
        {
            "event_id": ev["event_id"],
            "title": ev["title"],
            "short_label": ev["short_label"],
            "node_id": ev["node_id"],
            "state": ev["state"],
            "corridor": ev["corridor"],
            "event_date": ev["event_date"],
            "reference_context": ev["reference_context"],
            "observed_outcome": ev["observed_outcome"],
            "academic_disclaimer": ev["academic_disclaimer"],
            "total_steps": len(ev["timeline"]),
        }
        for ev in HISTORICAL_EVENTS.values()
    ]


def run_historical_backtest(
    event_id: str,
    node_meta: dict[str, Any],
    risk_engine: HybridRiskEngine,
) -> dict[str, Any]:
    event = HISTORICAL_EVENTS.get(event_id)
    if not event:
        raise KeyError(f"Unknown historical backtest event_id: {event_id}")

    recent_history: list[dict[str, Any]] = []
    step_results: list[dict[str, Any]] = []

    tp = fp = fn = tn = 0
    first_alert_minutes_before: int | None = None
    first_alert_step: int | None = None
    first_threshold_minutes_before: int | None = None
    first_threshold_step: int | None = None

    for raw_step in event["timeline"]:
        payload = TelemetryPayload(
            node_id=event["node_id"],
            rainfall_mm_hr=raw_step["rainfall_mm_hr"],
            rainfall_24h_mm=raw_step["rainfall_24h_mm"],
            soil_moisture_pct=raw_step["soil_moisture_pct"],
            tilt_deg=raw_step["tilt_deg"],
            vibration_g=raw_step["vibration_g"],
            temperature_c=19.5,
            humidity_pct=94.0,
            battery_v=3.92,
            rssi_dbm=-72,
            edge_alarm_active=raw_step["tilt_deg"] >= 3.8 or raw_step["vibration_g"] >= 0.65,
        )
        health = evaluate_sensor_health(payload, recent_history=recent_history)
        risk = risk_engine.assess(
            payload=payload,
            health=health,
            recent_history=recent_history,
            static_susceptibility=node_meta.get("static_susceptibility", "High"),
            node_meta=node_meta,
        )

        predicted_hazard = risk.risk_level in ("High", "Critical")
        observed_hazard = bool(raw_step["observed_hazard"])

        if predicted_hazard and observed_hazard:
            tp += 1
        elif predicted_hazard and not observed_hazard:
            fp += 1
        elif not predicted_hazard and observed_hazard:
            fn += 1
        else:
            tn += 1

        if predicted_hazard and first_alert_minutes_before is None:
            first_alert_minutes_before = raw_step["minutes_before_failure"]
            first_alert_step = raw_step["step_index"]

        if raw_step["threshold_exceeded"] and first_threshold_minutes_before is None:
            first_threshold_minutes_before = raw_step["minutes_before_failure"]
            first_threshold_step = raw_step["step_index"]

        recent_history.append(payload.model_dump())

        step_results.append(
            {
                "step_index": raw_step["step_index"],
                "offset_label": raw_step["offset_label"],
                "minutes_before_failure": raw_step["minutes_before_failure"],
                "phase": raw_step["phase"],
                "observed_hazard": observed_hazard,
                "threshold_exceeded": raw_step["threshold_exceeded"],
                "alert_issued": predicted_hazard,
                "telemetry": payload.model_dump(),
                "risk": risk.model_dump(),
            }
        )

    precision = round(tp / (tp + fp), 3) if (tp + fp) > 0 else 1.0
    recall = round(tp / (tp + fn), 3) if (tp + fn) > 0 else 1.0
    f1_score = (
        round((2 * precision * recall) / (precision + recall), 3)
        if (precision + recall) > 0
        else 0.0
    )

    lead_time_before_failure_min = first_alert_minutes_before or 0
    lead_time_before_threshold_min = (
        max(0, (first_alert_minutes_before or 0) - (first_threshold_minutes_before or 0))
        if first_alert_minutes_before is not None and first_threshold_minutes_before is not None
        else lead_time_before_failure_min
    )

    peak_risk = max(step_results, key=lambda s: s["risk"]["risk_score"])["risk"]

    return {
        "event_id": event["event_id"],
        "title": event["title"],
        "node_id": event["node_id"],
        "state": event["state"],
        "corridor": event["corridor"],
        "event_date": event["event_date"],
        "reference_context": event["reference_context"],
        "academic_disclaimer": event["academic_disclaimer"],
        "steps": step_results,
        "summary": {
            "precision": precision,
            "recall": recall,
            "f1_score": f1_score,
            "true_positives": tp,
            "false_positives": fp,
            "false_negatives": fn,
            "true_negatives": tn,
            "lead_time_before_failure_min": lead_time_before_failure_min,
            "lead_time_before_threshold_min": lead_time_before_threshold_min,
            "alert_issued_at_step": first_alert_step,
            "threshold_exceeded_at_step": first_threshold_step,
            "predicted_outcome": f"{peak_risk['risk_tier']} Risk Alert ({peak_risk['ndma_advisory']})",
            "observed_outcome": event["observed_outcome"],
            "peak_risk_score": peak_risk["risk_score"],
            "peak_short_term_probability_pct": peak_risk["short_term_probability"]["probability_pct"],
            "long_term_susceptibility_score": peak_risk["long_term_susceptibility"]["score"],
        },
    }
