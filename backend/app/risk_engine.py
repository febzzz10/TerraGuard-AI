from __future__ import annotations

import math
import random
from typing import Any

from .models import (
    LongTermSusceptibility,
    NdmaColor,
    RiskAssessment,
    RiskLevel,
    SensorHealthReport,
    ShortTermProbability,
    SusceptibilityClass,
    TelemetryPayload,
)

RISK_ORDER: dict[RiskLevel, int] = {
    "Low": 0,
    "Moderate": 1,
    "High": 2,
    "Critical": 3,
}
INT_TO_RISK: dict[int, RiskLevel] = {v: k for k, v in RISK_ORDER.items()}

NDMA_ADVISORY_MAP: dict[RiskLevel, tuple[NdmaColor, str]] = {
    "Low": ("Green", "Green: Watch"),
    "Moderate": ("Yellow", "Yellow: Be Aware"),
    "High": ("Orange", "Orange: Be Prepared"),
    "Critical": ("Red", "Red: Take Action - Evacuate"),
}

LONG_TERM_WEIGHTS: dict[str, float] = {
    "slope_angle_deg": 0.35,
    "drainage_density_km_km2": 0.20,
    "soil_composition": 0.20,
    "gsi_nlsm_zone": 0.25,
}

SHORT_TERM_WEIGHTS: dict[str, float] = {
    "rainfall_intensity": 0.22,
    "rainfall_24h_vs_imd": 0.18,
    "soil_moisture_saturation": 0.24,
    "slope_tilt_and_vibration": 0.26,
    "isolation_forest_anomaly": 0.10,
}

COMBINED_WEIGHTS: dict[str, float] = {
    "long_term_susceptibility": 0.25,
    "short_term_probability": 0.75,
}

try:
    import numpy as np
    from sklearn.ensemble import IsolationForest, RandomForestClassifier

    HAS_SKLEARN = True
except Exception:
    HAS_SKLEARN = False


def _generate_calibration_dataset(seed: int = 42) -> tuple[list[list[float]], list[int]]:
    """
    Generates a transparent, deterministic, physics-informed geotechnical calibration dataset
    for laboratory/simulator prototyping.

    IMPORTANT: This is NOT real-world field landslide monitoring data.
    It encodes standard rainfall-intensity, antecedent soil saturation, slope tilt delta,
    and ground vibration relationships used to train and validate the explainable prototype
    classifier prior to real-world field calibration with GSI/IMD/NESAC datasets.

    Features: [rainfall_mm_hr, soil_moisture_pct, tilt_deg, vibration_g, moisture_trend_pct]
    Labels: 0=Low, 1=Moderate, 2=High, 3=Critical
    """
    rng = random.Random(seed)
    X: list[list[float]] = []
    y: list[int] = []

    # Class 0a: Low risk — dry / post-rain damp NER hill baseline (prevents false IsolationForest anomalies)
    for _ in range(180):
        rain = rng.uniform(0.0, 2.0)
        moist = rng.uniform(20.0, 55.0)
        tilt = rng.uniform(0.1, 0.8)
        vib = rng.uniform(0.01, 0.05)
        trend = rng.uniform(-3.0, 3.0)
        X.append([rain, moist, tilt, vib, trend])
        y.append(0)

    # Class 0b: Low risk — light drizzle, low-to-moderate moisture, stable slope
    for _ in range(180):
        rain = rng.uniform(0.0, 10.0)
        moist = rng.uniform(18.0, 54.0)
        tilt = rng.uniform(0.0, 0.9)
        vib = rng.uniform(0.0, 0.08)
        trend = rng.uniform(-2.0, 3.0)
        X.append([rain, moist, tilt, vib, trend])
        y.append(0)

    # Class 1: Moderate risk (sustained monsoon rain, rising soil moisture, slight creep)
    for _ in range(160):
        rain = rng.uniform(12.0, 38.0)
        moist = rng.uniform(52.0, 72.0)
        tilt = rng.uniform(0.6, 1.9)
        vib = rng.uniform(0.04, 0.20)
        trend = rng.uniform(1.0, 8.0)
        X.append([rain, moist, tilt, vib, trend])
        y.append(1)

    # Class 2: High risk (heavy downpour, near-saturated soil, noticeable inclination)
    for _ in range(150):
        rain = rng.uniform(35.0, 75.0)
        moist = rng.uniform(70.0, 86.0)
        tilt = rng.uniform(1.8, 3.6)
        vib = rng.uniform(0.12, 0.45)
        trend = rng.uniform(4.0, 15.0)
        X.append([rain, moist, tilt, vib, trend])
        y.append(2)

    # Class 3: Critical risk (cloudburst / saturated slope / active displacement or vibration)
    for _ in range(150):
        rain = rng.uniform(65.0, 160.0)
        moist = rng.uniform(82.0, 99.0)
        tilt = rng.uniform(3.4, 14.0)
        vib = rng.uniform(0.35, 2.2)
        trend = rng.uniform(8.0, 25.0)
        X.append([rain, moist, tilt, vib, trend])
        y.append(3)

    # Edge-case Critical: sudden dry/post-rain slope failure (high tilt + vibration even if rain stopped)
    for _ in range(60):
        rain = rng.uniform(0.0, 25.0)
        moist = rng.uniform(62.0, 92.0)
        tilt = rng.uniform(4.2, 15.0)
        vib = rng.uniform(0.45, 2.5)
        trend = rng.uniform(0.0, 10.0)
        X.append([rain, moist, tilt, vib, trend])
        y.append(3)

    return X, y


class HybridRiskEngine:
    """
    Dual-Component Explainable AI/ML Landslide Risk Engine:
    - Component A: Long-Term Susceptibility (0-100, Low/Moderate/High/Very High)
      from static DEM slope angle, drainage density, soil/lithology, and GSI NLSM baseline.
    - Component B: Short-Term Trigger Probability (0-100%)
      from active rainfall intensity, 24h cumulative rainfall vs. IMD threshold,
      soil moisture saturation, tilt/vibration, RandomForest + IsolationForest anomaly score.
    - Conservative Safety Fusion combining deterministic geotechnical guardrails and ML.
    """

    def __init__(self) -> None:
        self.features = [
            "rainfall_mm_hr",
            "soil_moisture_pct",
            "tilt_deg",
            "vibration_g",
            "moisture_trend_pct",
        ]
        X_cal, y_cal = _generate_calibration_dataset(seed=42)
        self.calibration_samples = len(X_cal)

        if HAS_SKLEARN:
            X_arr = np.array(X_cal, dtype=float)
            y_arr = np.array(y_cal, dtype=int)
            self.rf_model = RandomForestClassifier(
                n_estimators=80,
                max_depth=7,
                random_state=42,
            )
            self.rf_model.fit(X_arr, y_arr)

            # Fit IsolationForest on Low + Moderate baseline samples so High/Critical spikes surface as anomalies
            normal_mask = y_arr <= 1
            self.iso_model = IsolationForest(
                n_estimators=80,
                contamination=0.02,
                random_state=42,
            )
            self.iso_model.fit(X_arr[normal_mask])
            self.model_engine = (
                "Dual-Component Hybrid AI: Static GSI Susceptibility + "
                "Geotechnical Rules + scikit-learn (RandomForest + IsolationForest)"
            )
            self.feature_importances = {
                name: round(float(imp), 4)
                for name, imp in zip(self.features, self.rf_model.feature_importances_)
            }
        else:
            self.rf_model = None
            self.iso_model = None
            self.model_engine = (
                "Dual-Component Hybrid AI: Static GSI Susceptibility + "
                "Geotechnical Rules + Pure-Python Fallback Scorer"
            )
            self.feature_importances = {
                "rainfall_mm_hr": 0.24,
                "soil_moisture_pct": 0.28,
                "tilt_deg": 0.30,
                "vibration_g": 0.12,
                "moisture_trend_pct": 0.06,
            }

    def get_model_info(self) -> dict[str, Any]:
        return {
            "engine": self.model_engine,
            "sklearn_active": HAS_SKLEARN,
            "features": self.features,
            "feature_importances": self.feature_importances,
            "long_term_weights": LONG_TERM_WEIGHTS,
            "short_term_weights": SHORT_TERM_WEIGHTS,
            "combined_weights": COMBINED_WEIGHTS,
            "calibration_samples": self.calibration_samples,
            "calibration_disclaimer": (
                "Prototype ML classifier is trained on a deterministic, physics-informed "
                "geotechnical calibration dataset (not real field failure records). "
                "Real-world NER deployment requires site-specific geotechnical calibration "
                "against GSI NLSM, IMD rainfall, ISRO Bhuvan DEM, and historical slope logs."
            ),
            "risk_tiers": ["Low", "Moderate", "High", "Critical"],
            "ndma_advisory_levels": {
                k: {"color": v[0], "label": v[1]} for k, v in NDMA_ADVISORY_MAP.items()
            },
            "geotechnical_guardrails": {
                "Low": "Active-trigger gate: Rain < 2 mm/hr AND 24h Rain < 15 mm AND Tilt < 1.2 deg AND Vib < 0.12 g (short-term prob <= 18%)",
                "Moderate": "Rain >= 8 mm/hr OR 24h Rain >= 35 mm OR IMD >= 30% OR Tilt >= 1.5 deg OR Vib >= 0.20 g OR (Moisture >= 68% & 24h Rain >= 15 mm)",
                "High": "Rain >= 40 mm/hr OR (Soil Moisture >= 75% & active/recent rain) OR Tilt >= 2.2 deg OR (Rain >= 25 & Moisture >= 68%)",
                "Critical": "Tilt >= 3.8 deg OR Vibration >= 0.65 g OR (Rain >= 70 mm/hr & Moisture >= 82%) OR Edge Failsafe Alarm",
            },
        }

    @staticmethod
    def compute_long_term_susceptibility(
        node_meta: dict[str, Any] | None = None,
        static_susceptibility: str = "High",
    ) -> LongTermSusceptibility:
        meta = node_meta or {}
        slope_angle = float(meta.get("slope_angle_deg", 35.0))
        drainage_density = float(meta.get("drainage_density_km_km2", 3.2))
        soil_comp = str(meta.get("soil_composition", "Silty Clay & Colluvium"))
        lithology = str(meta.get("lithology", "Sandstone–Shale Interbeds"))
        gsi_zone = str(meta.get("gsi_nlsm_zone", static_susceptibility or "High"))

        # Normalized 0..100 sub-scores
        slope_sub = min(100.0, max(10.0, ((slope_angle - 10.0) / 35.0) * 100.0))
        drainage_sub = min(100.0, max(15.0, (drainage_density / 4.5) * 100.0))

        soil_lower = soil_comp.lower()
        if "colluvium" in soil_lower or "debris" in soil_lower or "micaceous" in soil_lower:
            soil_sub = 86.0
        elif "lateritic" in soil_lower or "clay" in soil_lower or "regolith" in soil_lower:
            soil_sub = 78.0
        elif "loam" in soil_lower:
            soil_sub = 62.0
        else:
            soil_sub = 48.0

        gsi_map = {
            "Low": 25.0,
            "Moderate": 52.0,
            "High": 78.0,
            "Very High": 94.0,
        }
        gsi_sub = gsi_map.get(gsi_zone, 75.0)

        score = (
            slope_sub * LONG_TERM_WEIGHTS["slope_angle_deg"]
            + drainage_sub * LONG_TERM_WEIGHTS["drainage_density_km_km2"]
            + soil_sub * LONG_TERM_WEIGHTS["soil_composition"]
            + gsi_sub * LONG_TERM_WEIGHTS["gsi_nlsm_zone"]
        )
        score = round(max(0.0, min(100.0, score)), 1)

        if score >= 78.0:
            classification: SusceptibilityClass = "Very High"
        elif score >= 58.0:
            classification = "High"
        elif score >= 35.0:
            classification = "Moderate"
        else:
            classification = "Low"

        return LongTermSusceptibility(
            score=score,
            classification=classification,
            factor_weights=dict(LONG_TERM_WEIGHTS),
            factors={
                "slope_angle_deg": round(slope_angle, 1),
                "drainage_density_km_km2": round(drainage_density, 2),
                "soil_composition": soil_comp,
                "lithology": lithology,
                "gsi_nlsm_zone": gsi_zone,
                "sub_scores": {
                    "slope": round(slope_sub, 1),
                    "drainage": round(drainage_sub, 1),
                    "soil": round(soil_sub, 1),
                    "gsi_nlsm": round(gsi_sub, 1),
                },
            },
        )

    @staticmethod
    def _estimate_rainfall_24h(
        payload: TelemetryPayload,
        recent_history: list[dict[str, Any]] | None,
    ) -> float:
        if payload.rainfall_24h_mm is not None:
            return max(0.0, float(payload.rainfall_24h_mm))
        rain = float(payload.rainfall_mm_hr or 0.0)
        # Estimate rolling 24h cumulative proxy from recent telemetry + active intensity
        hist_rates = [
            float(r.get("rainfall_mm_hr") or 0.0)
            for r in (recent_history or [])[-8:]
            if r.get("rainfall_mm_hr") is not None
        ]
        if hist_rates:
            avg_recent = (sum(hist_rates) + rain) / (len(hist_rates) + 1)
            est = max(rain * 2.2, avg_recent * 3.0)
        else:
            est = rain * 2.4
        return round(max(0.0, est), 1)

    def assess(
        self,
        payload: TelemetryPayload,
        health: SensorHealthReport,
        recent_history: list[dict[str, Any]] | None = None,
        static_susceptibility: str = "High",
        node_meta: dict[str, Any] | None = None,
    ) -> RiskAssessment:
        long_term = self.compute_long_term_susceptibility(
            node_meta=node_meta,
            static_susceptibility=static_susceptibility,
        )
        imd_threshold = float((node_meta or {}).get("imd_rainfall_threshold_mm_24h", 120.0))

        # Critical sensor faults suppress landslide escalation to prevent false alarms
        if not health.is_healthy:
            ndma_color, ndma_advisory = NDMA_ADVISORY_MAP["Low"]
            return RiskAssessment(
                risk_level="Low",
                risk_tier="Low",
                risk_score=0.0,
                long_term_susceptibility=long_term,
                short_term_probability=ShortTermProbability(
                    probability_pct=0.0,
                    rainfall_24h_mm=0.0,
                    imd_threshold_mm_24h=imd_threshold,
                    imd_threshold_ratio=0.0,
                    factor_weights=dict(SHORT_TERM_WEIGHTS),
                    factors={"suppressed_due_to_fault": True},
                ),
                combined_weights=dict(COMBINED_WEIGHTS),
                ndma_color=ndma_color,
                ndma_advisory=ndma_advisory,
                rule_level="Low",
                ml_predicted_level="Low",
                ml_confidence=0.0,
                anomaly_detected=False,
                anomaly_score=0.0,
                reason_codes=[
                    f"Risk scoring suspended due to critical sensor fault: {', '.join(health.faulty_sensors)}.",
                    "Maintenance inspection required before resuming automated warnings.",
                ],
                suppressed_due_to_fault=True,
                model_engine=self.model_engine,
            )

        rain = float(payload.rainfall_mm_hr or 0.0)
        rain_24h = self._estimate_rainfall_24h(payload, recent_history)
        imd_ratio = round(rain_24h / max(imd_threshold, 1.0), 3)
        moist = float(payload.soil_moisture_pct or 0.0)
        tilt = float(payload.tilt_deg or 0.0)
        vib = float(payload.vibration_g or 0.0)

        # Compute recent soil moisture trend over up to last 5 valid readings
        moisture_trend = 0.0
        if recent_history:
            valid_m = [
                float(r["soil_moisture_pct"])
                for r in recent_history[-5:]
                if r.get("soil_moisture_pct") is not None
            ]
            if valid_m:
                moisture_trend = moist - valid_m[0]

        # Active-trigger geotechnical gate: separate static terrain susceptibility from active hazard tier
        no_active_trigger = (
            rain < 2.0
            and rain_24h < 15.0
            and tilt < 1.2
            and vib < 0.12
            and not payload.edge_alarm_active
        )

        # 1. Deterministic Geotechnical Guardrails
        rule_level, reasons = self._evaluate_rules(
            rain,
            rain_24h,
            imd_threshold,
            imd_ratio,
            moist,
            tilt,
            vib,
            moisture_trend,
            payload.edge_alarm_active,
            long_term.classification,
            no_active_trigger=no_active_trigger,
        )

        # 2. ML Classification & Anomaly Detection
        ml_level, ml_conf, raw_anomaly_detected, anomaly_score = self._evaluate_ml(
            rain, moist, tilt, vib, moisture_trend
        )

        # Only allow anomaly detection to surface or boost risk when a physical trigger metric is elevated
        anomaly_detected = bool(raw_anomaly_detected and not no_active_trigger)
        if no_active_trigger:
            anomaly_score = min(anomaly_score, 0.15)

        if anomaly_detected:
            reasons.append(
                f"Multi-sensor anomaly detected (IsolationForest score={anomaly_score:.2f}) relative to baseline slope behavior."
            )

        # 3. Conservative Safety Fusion: take the higher of deterministic rule level and high-confidence ML level
        fused_int = RISK_ORDER[rule_level]
        ml_int = RISK_ORDER[ml_level]
        if not no_active_trigger and ml_int > fused_int and ml_conf >= 0.60:
            fused_int = ml_int
            reasons.append(
                f"ML classifier elevated risk to {ml_level} (confidence={ml_conf * 100:.0f}%)."
            )

        if no_active_trigger:
            fused_int = 0

        final_level = INT_TO_RISK[fused_int]

        # 4. Compute Short-Term Trigger Probability (0-100%)
        short_term = self._compute_short_term_probability(
            rain=rain,
            rain_24h=rain_24h,
            imd_threshold=imd_threshold,
            imd_ratio=imd_ratio,
            moist=moist,
            tilt=tilt,
            vib=vib,
            anomaly_score=anomaly_score,
            anomaly_detected=anomaly_detected,
            edge_alarm_active=payload.edge_alarm_active,
            final_level=final_level,
            no_active_trigger=no_active_trigger,
        )

        # 5. Compute Combined Risk Score (0-100) aligned with fused tier
        risk_score = self._compute_combined_risk_score(
            long_term_score=long_term.score,
            short_term_prob=short_term.probability_pct,
            final_level=final_level,
            anomaly_detected=anomaly_detected,
        )

        if not reasons:
            reasons.append(
                "All hydro-mechanical indicators (rainfall, 24h IMD budget, soil moisture, slope tilt, vibration) are within normal bounds."
            )

        ndma_color, ndma_advisory = NDMA_ADVISORY_MAP[final_level]

        return RiskAssessment(
            risk_level=final_level,
            risk_tier=final_level,
            risk_score=round(risk_score, 1),
            long_term_susceptibility=long_term,
            short_term_probability=short_term,
            combined_weights=dict(COMBINED_WEIGHTS),
            ndma_color=ndma_color,
            ndma_advisory=ndma_advisory,
            rule_level=rule_level,
            ml_predicted_level=ml_level,
            ml_confidence=round(ml_conf, 3),
            anomaly_detected=anomaly_detected,
            anomaly_score=round(anomaly_score, 3),
            reason_codes=reasons,
            suppressed_due_to_fault=False,
            model_engine=self.model_engine,
        )

    @staticmethod
    def _evaluate_rules(
        rain: float,
        rain_24h: float,
        imd_threshold: float,
        imd_ratio: float,
        moist: float,
        tilt: float,
        vib: float,
        moisture_trend: float,
        edge_alarm_active: bool,
        susceptibility_class: str,
        no_active_trigger: bool = False,
    ) -> tuple[RiskLevel, list[str]]:
        if no_active_trigger:
            return "Low", []

        reasons: list[str] = []
        level_int = 0

        # Critical guardrails
        if edge_alarm_active:
            level_int = max(level_int, 3)
            reasons.append("Local node offline failsafe alarm triggered on slope.")
        if tilt >= 3.8:
            level_int = max(level_int, 3)
            reasons.append(f"Critical slope inclination detected ({tilt:.2f}° >= 3.8° threshold).")
        if vib >= 0.65:
            level_int = max(level_int, 3)
            reasons.append(f"Severe ground vibration spike detected ({vib:.2f} g >= 0.65 g).")
        if rain >= 70.0 and moist >= 82.0:
            level_int = max(level_int, 3)
            reasons.append(
                f"Extreme rainfall ({rain:.1f} mm/hr) combined with near-saturated soil ({moist:.1f}%)."
            )
        if rain_24h >= imd_threshold * 1.25 and moist >= 80.0:
            level_int = max(level_int, 3)
            reasons.append(
                f"24h rainfall ({rain_24h:.0f} mm) exceeded 125% of IMD corridor threshold ({imd_threshold:.0f} mm) on saturated slope."
            )

        # High guardrails
        if level_int < 3:
            if tilt >= 2.2:
                level_int = max(level_int, 2)
                reasons.append(f"Significant slope tilt drift ({tilt:.2f}° >= 2.2°).")
            if moist >= 75.0 and (rain >= 2.0 or rain_24h >= 15.0):
                level_int = max(level_int, 2)
                reasons.append(
                    f"High soil saturation ({moist:.1f}% >= 75%) under active/recent rainfall ({rain_24h:.0f} mm/24h)."
                )
            if rain >= 40.0:
                level_int = max(level_int, 2)
                reasons.append(f"Heavy monsoon rainfall intensity ({rain:.1f} mm/hr >= 40 mm/hr).")
            if rain >= 25.0 and moist >= 68.0:
                level_int = max(level_int, 2)
                reasons.append(
                    f"Compound hydro-trigger: sustained rain ({rain:.1f} mm/hr) on wet slope ({moist:.1f}%)."
                )
            if rain_24h >= imd_threshold and moist >= 68.0:
                level_int = max(level_int, 2)
                reasons.append(
                    f"24h cumulative rainfall ({rain_24h:.0f} mm) reached IMD threshold ({imd_threshold:.0f} mm)."
                )

        # Moderate guardrails (require active rainfall, incipient movement, or rain-backed saturation)
        if level_int < 2:
            if tilt >= 1.5:
                level_int = max(level_int, 1)
                reasons.append(f"Incipient slope inclination change ({tilt:.2f}° >= 1.5°).")
            if vib >= 0.20:
                level_int = max(level_int, 1)
                reasons.append(f"Elevated ground vibration ({vib:.2f} g >= 0.20 g).")
            if rain >= 8.0:
                level_int = max(level_int, 1)
                reasons.append(f"Active rainfall intensity ({rain:.1f} mm/hr >= 8 mm/hr).")
            if rain_24h >= 35.0 or imd_ratio >= 0.30:
                level_int = max(level_int, 1)
                reasons.append(
                    f"Elevated 24h cumulative rainfall ({rain_24h:.0f} mm · {imd_ratio * 100:.0f}% of IMD limit)."
                )
            if moist >= 68.0 and rain_24h >= 15.0:
                level_int = max(level_int, 1)
                reasons.append(
                    f"Elevated soil saturation ({moist:.1f}% >= 68%) with recent rainfall recharge ({rain_24h:.0f} mm/24h)."
                )
            if moisture_trend >= 8.0 and (rain >= 2.0 or rain_24h >= 15.0):
                level_int = max(level_int, 1)
                reasons.append(f"Rapid soil moisture rise (+{moisture_trend:.1f}% over recent window).")

        if susceptibility_class in ("High", "Very High") and level_int >= 2:
            reasons.append(
                f"Located in a GSI NLSM {susceptibility_class}-Susceptibility NER hill corridor."
            )

        return INT_TO_RISK[level_int], reasons

    def _evaluate_ml(
        self,
        rain: float,
        moist: float,
        tilt: float,
        vib: float,
        moisture_trend: float,
    ) -> tuple[RiskLevel, float, bool, float]:
        if HAS_SKLEARN and self.rf_model is not None and self.iso_model is not None:
            vec = np.array([[rain, moist, tilt, vib, moisture_trend]], dtype=float)
            probs = self.rf_model.predict_proba(vec)[0]
            pred_idx = int(np.argmax(probs))
            confidence = float(probs[pred_idx])
            iso_pred = int(self.iso_model.predict(vec)[0])
            raw_decision = float(self.iso_model.decision_function(vec)[0])
            # Normalize anomaly score so higher = more anomalous (0..1)
            anomaly_score = max(0.0, min(1.0, 0.5 - raw_decision))
            return INT_TO_RISK[pred_idx], confidence, (iso_pred == -1), anomaly_score

        # Pure-Python deterministic fallback if scikit-learn is unavailable
        score = (
            min(rain / 100.0, 1.0) * 28.0
            + min(moist / 100.0, 1.0) * 30.0
            + min(tilt / 5.0, 1.0) * 30.0
            + min(vib / 1.0, 1.0) * 12.0
        )
        if score >= 75:
            lvl: RiskLevel = "Critical"
        elif score >= 52:
            lvl = "High"
        elif score >= 30:
            lvl = "Moderate"
        else:
            lvl = "Low"
        z_anom = math.sqrt(
            ((rain - 10.0) / 25.0) ** 2
            + ((moist - 42.0) / 20.0) ** 2
            + ((tilt - 0.5) / 1.2) ** 2
        )
        anom_norm = min(1.0, z_anom / 5.0)
        return lvl, 0.78, (z_anom > 2.6), anom_norm

    @staticmethod
    def _compute_short_term_probability(
        rain: float,
        rain_24h: float,
        imd_threshold: float,
        imd_ratio: float,
        moist: float,
        tilt: float,
        vib: float,
        anomaly_score: float,
        anomaly_detected: bool,
        edge_alarm_active: bool,
        final_level: RiskLevel,
        no_active_trigger: bool = False,
    ) -> ShortTermProbability:
        rain_sub = min(100.0, (rain / 85.0) * 100.0)
        imd_sub = min(100.0, (imd_ratio / 1.25) * 100.0)
        moist_sub = min(100.0, max(0.0, ((moist - 20.0) / 75.0) * 100.0))
        mech_sub = min(100.0, max((tilt / 4.2) * 100.0, (vib / 0.75) * 100.0))
        anom_sub = min(100.0, anomaly_score * 100.0 + (15.0 if anomaly_detected else 0.0))

        prob = (
            rain_sub * SHORT_TERM_WEIGHTS["rainfall_intensity"]
            + imd_sub * SHORT_TERM_WEIGHTS["rainfall_24h_vs_imd"]
            + moist_sub * SHORT_TERM_WEIGHTS["soil_moisture_saturation"]
            + mech_sub * SHORT_TERM_WEIGHTS["slope_tilt_and_vibration"]
            + anom_sub * SHORT_TERM_WEIGHTS["isolation_forest_anomaly"]
        )
        if edge_alarm_active:
            prob = max(prob, 92.0)

        # Keep probability coherent with fused tier
        prob_floors = {"Low": 2.0, "Moderate": 28.0, "High": 60.0, "Critical": 84.0}
        prob_ceilings = {"Low": 24.0, "Moderate": 58.0, "High": 82.0, "Critical": 99.0}
        prob = max(prob_floors[final_level], min(prob_ceilings[final_level], prob))
        if no_active_trigger:
            prob = min(prob, 18.0)

        return ShortTermProbability(
            probability_pct=round(prob, 1),
            rainfall_24h_mm=round(rain_24h, 1),
            imd_threshold_mm_24h=round(imd_threshold, 1),
            imd_threshold_ratio=round(imd_ratio, 3),
            factor_weights=dict(SHORT_TERM_WEIGHTS),
            factors={
                "rainfall_mm_hr": round(rain, 1),
                "soil_moisture_pct": round(moist, 1),
                "tilt_deg": round(tilt, 2),
                "vibration_g": round(vib, 3),
                "anomaly_score": round(anomaly_score, 3),
                "sub_scores": {
                    "rainfall_intensity": round(rain_sub, 1),
                    "rainfall_24h_vs_imd": round(imd_sub, 1),
                    "soil_moisture": round(moist_sub, 1),
                    "mechanical_tilt_vib": round(mech_sub, 1),
                    "anomaly": round(anom_sub, 1),
                },
            },
        )

    @staticmethod
    def _compute_combined_risk_score(
        long_term_score: float,
        short_term_prob: float,
        final_level: RiskLevel,
        anomaly_detected: bool,
    ) -> float:
        raw = (
            long_term_score * COMBINED_WEIGHTS["long_term_susceptibility"]
            + short_term_prob * COMBINED_WEIGHTS["short_term_probability"]
        )
        if anomaly_detected:
            raw += 4.0

        # Ensure score aligns monotonically with the fused risk tier
        floors = {"Low": 0.0, "Moderate": 32.0, "High": 62.0, "Critical": 85.0}
        ceilings = {"Low": 29.0, "Moderate": 59.0, "High": 83.0, "Critical": 100.0}
        return max(floors[final_level], min(ceilings[final_level], raw))
