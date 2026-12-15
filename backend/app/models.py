from __future__ import annotations

from typing import Any, Literal
from pydantic import BaseModel, Field

RiskLevel = Literal["Low", "Moderate", "High", "Critical"]
NodeConnectivity = Literal["ONLINE", "STALE", "OFFLINE"]


class TelemetryPayload(BaseModel):
    node_id: str = Field(..., examples=["NER-MZ-01"])
    timestamp: str | None = Field(
        default=None,
        description="ISO-8601 UTC timestamp from node; defaults to server UTC time if omitted.",
    )
    rainfall_mm_hr: float | None = Field(default=0.0, description="Rainfall intensity in mm/hr")
    soil_moisture_pct: float | None = Field(default=30.0, description="Volumetric soil moisture %")
    tilt_deg: float | None = Field(default=0.5, description="Slope inclination delta in degrees")
    vibration_g: float | None = Field(default=0.02, description="Ground vibration RMS in g")
    temperature_c: float | None = Field(default=22.0, description="Ambient temperature in Celsius")
    humidity_pct: float | None = Field(default=75.0, description="Relative humidity %")
    battery_v: float | None = Field(default=3.95, description="Node battery voltage in V")
    rssi_dbm: int | None = Field(default=-68, description="Signal strength in dBm")
    edge_alarm_active: bool = Field(
        default=False,
        description="Whether the virtual/edge node triggered its local offline failsafe alarm.",
    )
    buffered_offline: bool = Field(
        default=False,
        description="True when packet was buffered locally during connectivity loss and flushed later.",
    )


class BatchTelemetryPayload(BaseModel):
    packets: list[TelemetryPayload] = Field(..., min_length=1)


class SensorHealthReport(BaseModel):
    is_healthy: bool
    status: Literal["OK", "DEGRADED", "FAULT"]
    faulty_sensors: list[str] = Field(default_factory=list)
    warnings: list[str] = Field(default_factory=list)
    sensor_states: dict[str, Literal["OK", "FAULT"]] = Field(default_factory=dict)


class RiskAssessment(BaseModel):
    risk_level: RiskLevel
    risk_score: float = Field(..., ge=0.0, le=100.0)
    rule_level: RiskLevel
    ml_predicted_level: RiskLevel
    ml_confidence: float = Field(..., ge=0.0, le=1.0)
    anomaly_detected: bool
    anomaly_score: float
    reason_codes: list[str]
    suppressed_due_to_fault: bool = False
    model_engine: str


class NodeSummary(BaseModel):
    node_id: str
    name: str
    state: str
    corridor: str
    latitude: float
    longitude: float
    elevation_m: int
    static_susceptibility: Literal["Low", "Moderate", "High"]
    connectivity: NodeConnectivity
    last_seen: str | None
    latest_telemetry: dict[str, Any] | None
    latest_risk: RiskAssessment | None
    latest_health: SensorHealthReport | None


class AlertRecord(BaseModel):
    id: int
    node_id: str
    created_at: str
    alert_type: Literal["LANDSLIDE_RISK", "SENSOR_FAULT", "NODE_OFFLINE"]
    severity: Literal["Info", "Moderate", "High", "Critical"]
    title: str
    message: str
    reason_codes: list[str]
    acknowledged: bool
    acknowledged_at: str | None = None
    telegram_dispatched: bool = False
