from __future__ import annotations

import math
import random
from typing import Any

from .models import RiskAssessment, RiskLevel, SensorHealthReport, TelemetryPayload

RISK_ORDER: dict[RiskLevel, int] = {
    "Low": 0,
    "Moderate": 1,
    "High": 2,
    "Critical": 3,
}
INT_TO_RISK: dict[int, RiskLevel] = {v: k for k, v in RISK_ORDER.items()}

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

    # Class 0: Low risk (dry or light rain, low moisture, stable slope)
    for _ in range(180):
        rain = rng.uniform(0.0, 12.0)
        moist = rng.uniform(15.0, 52.0)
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
    Combines:
    1. Deterministic geotechnical safety guardrails (transparent hard thresholds)
    2. Explainable ML classification (RandomForestClassifier when scikit-learn is available,
       with a deterministic weighted geotechnical score fallback)
    3. Unsupervised anomaly detection (IsolationForest on normal baseline)
    4. Human-readable reason codes explaining every risk decision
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
                contamination=0.05,
                random_state=42,
            )
            self.iso_model.fit(X_arr[normal_mask])
            self.model_engine = "Hybrid Geotechnical Rules + scikit-learn (RandomForest + IsolationForest)"
            self.feature_importances = {
                name: round(float(imp), 4)
                for name, imp in zip(self.features, self.rf_model.feature_importances_)
            }
        else:
            self.rf_model = None
            self.iso_model = None
            self.model_engine = "Hybrid Geotechnical Rules + Pure-Python Fallback Scorer"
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
            "calibration_samples": self.calibration_samples,
            "calibration_disclaimer": (
                "Prototype ML classifier is trained on a deterministic, physics-informed "
                "geotechnical calibration dataset (not real field failure records). "
                "Real-world NER deployment requires site-specific geotechnical calibration "
                "against GSI NLSM, IMD rainfall, and historical slope displacement logs."
            ),
            "risk_tiers": ["Low", "Moderate", "High", "Critical"],
            "geotechnical_guardrails": {
                "Moderate": "Rain >= 15 mm/hr OR Soil Moisture >= 55% OR Tilt >= 1.2 deg",
                "High": "Rain >= 40 mm/hr OR Soil Moisture >= 75% OR Tilt >= 2.2 deg OR (Rain >= 25 & Moisture >= 68%)",
                "Critical": "Tilt >= 3.8 deg OR Vibration >= 0.65 g OR (Rain >= 70 mm/hr & Moisture >= 82%) OR Edge Failsafe Alarm",
            },
        }

    def assess(
        self,
        payload: TelemetryPayload,
        health: SensorHealthReport,
        recent_history: list[dict[str, Any]] | None = None,
        static_susceptibility: str = "High",
    ) -> RiskAssessment:
        # Critical sensor faults suppress landslide escalation to prevent false alarms
        if not health.is_healthy:
            return RiskAssessment(
                risk_level="Low",
                risk_score=0.0,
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

        # 1. Deterministic Geotechnical Guardrails
        rule_level, reasons = self._evaluate_rules(
            rain, moist, tilt, vib, moisture_trend, payload.edge_alarm_active, static_susceptibility
        )

        # 2. ML Classification & Anomaly Detection
        ml_level, ml_conf, anomaly_detected, anomaly_score = self._evaluate_ml(
            rain, moist, tilt, vib, moisture_trend
        )

        if anomaly_detected:
            reasons.append(
                f"Multi-sensor anomaly detected (score={anomaly_score:.2f}) relative to baseline slope behavior."
            )

        # 3. Conservative Safety Fusion: take the higher of deterministic rule level and high-confidence ML level
        fused_int = RISK_ORDER[rule_level]
        ml_int = RISK_ORDER[ml_level]
        if ml_int > fused_int and ml_conf >= 0.60:
            fused_int = ml_int
            reasons.append(
                f"ML classifier elevated risk to {ml_level} (confidence={ml_conf * 100:.0f}%)."
            )

        final_level = INT_TO_RISK[fused_int]
        risk_score = self._compute_risk_score(
            rain, moist, tilt, vib, final_level, anomaly_detected
        )

        if not reasons:
            reasons.append(
                "All hydro-mechanical indicators (rainfall, soil moisture, slope tilt, vibration) are within normal bounds."
            )

        return RiskAssessment(
            risk_level=final_level,
            risk_score=round(risk_score, 1),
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
        moist: float,
        tilt: float,
        vib: float,
        moisture_trend: float,
        edge_alarm_active: bool,
        static_susceptibility: str,
    ) -> tuple[RiskLevel, list[str]]:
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

        # High guardrails
        if level_int < 3:
            if tilt >= 2.2:
                level_int = max(level_int, 2)
                reasons.append(f"Significant slope tilt drift ({tilt:.2f}° >= 2.2°).")
            if moist >= 75.0:
                level_int = max(level_int, 2)
                reasons.append(f"High soil saturation ({moist:.1f}% >= 75%).")
            if rain >= 40.0:
                level_int = max(level_int, 2)
                reasons.append(f"Heavy monsoon rainfall intensity ({rain:.1f} mm/hr >= 40 mm/hr).")
            if rain >= 25.0 and moist >= 68.0:
                level_int = max(level_int, 2)
                reasons.append(
                    f"Compound hydro-trigger: sustained rain ({rain:.1f} mm/hr) on wet slope ({moist:.1f}%)."
                )

        # Moderate guardrails
        if level_int < 2:
            if tilt >= 1.2:
                level_int = max(level_int, 1)
                reasons.append(f"Minor slope inclination change ({tilt:.2f}° >= 1.2°).")
            if moist >= 55.0:
                level_int = max(level_int, 1)
                reasons.append(f"Elevated antecedent soil moisture ({moist:.1f}% >= 55%).")
            if rain >= 15.0:
                level_int = max(level_int, 1)
                reasons.append(f"Moderate rainfall intensity ({rain:.1f} mm/hr >= 15 mm/hr).")
            if moisture_trend >= 8.0:
                level_int = max(level_int, 1)
                reasons.append(f"Rapid soil moisture rise (+{moisture_trend:.1f}% over recent window).")

        if static_susceptibility == "High" and level_int >= 2:
            reasons.append("Located in a GSI High-Susceptibility NER hill corridor.")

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
            # Normalize anomaly score so higher = more anomalous (0..1+)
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
    def _compute_risk_score(
        rain: float,
        moist: float,
        tilt: float,
        vib: float,
        final_level: RiskLevel,
        anomaly_detected: bool,
    ) -> float:
        raw = (
            min(rain / 90.0, 1.0) * 26.0
            + min(moist / 95.0, 1.0) * 28.0
            + min(tilt / 4.5, 1.0) * 34.0
            + min(vib / 0.8, 1.0) * 12.0
        )
        if anomaly_detected:
            raw += 6.0

        # Ensure score aligns monotonically with the fused risk tier
        floors = {"Low": 0.0, "Moderate": 32.0, "High": 62.0, "Critical": 85.0}
        ceilings = {"Low": 29.0, "Moderate": 59.0, "High": 83.0, "Critical": 100.0}
        return max(floors[final_level], min(ceilings[final_level], raw))
