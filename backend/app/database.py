from __future__ import annotations

import json
import os
import sqlite3
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Iterator

DEFAULT_DB_PATH = Path(__file__).resolve().parent.parent / "terraguard.db"

SEED_NODES = [
    {
        "node_id": "NER-MZ-01",
        "name": "Aizawl — Thuampui Slope",
        "state": "Mizoram",
        "corridor": "NH-54 / Aizawl East Corridor",
        "latitude": 23.7367,
        "longitude": 92.7346,
        "elevation_m": 1132,
        "dem_elevation_m": 1132,
        "static_susceptibility": "High",
        "gsi_nlsm_zone": "Very High",
        "slope_angle_deg": 37.5,
        "drainage_density_km_km2": 3.45,
        "soil_composition": "Silty Clay & Colluvium",
        "lithology": "Bhuban Sandstone–Shale Interbeds",
        "imd_rainfall_threshold_mm_24h": 115.0,
    },
    {
        "node_id": "NER-ML-02",
        "name": "Cherrapunji — Sohra Escarpment",
        "state": "Meghalaya",
        "corridor": "NH-40 / Shillong–Sohra Corridor",
        "latitude": 25.2702,
        "longitude": 91.7323,
        "elevation_m": 1484,
        "dem_elevation_m": 1484,
        "static_susceptibility": "High",
        "gsi_nlsm_zone": "Very High",
        "slope_angle_deg": 41.2,
        "drainage_density_km_km2": 4.10,
        "soil_composition": "Weathered Lateritic Loam",
        "lithology": "Cherra Sandstone & Sylhet Limestone",
        "imd_rainfall_threshold_mm_24h": 180.0,
    },
    {
        "node_id": "NER-SK-03",
        "name": "Gangtok — Tadong Hill Slope",
        "state": "Sikkim",
        "corridor": "NH-10 / Gangtok–Singtam Corridor",
        "latitude": 27.3189,
        "longitude": 88.6015,
        "elevation_m": 1540,
        "dem_elevation_m": 1540,
        "static_susceptibility": "High",
        "gsi_nlsm_zone": "Very High",
        "slope_angle_deg": 39.8,
        "drainage_density_km_km2": 3.82,
        "soil_composition": "Micaceous Sandy Loam & Debris",
        "lithology": "Daling Phyllite & Darjeeling Gneiss",
        "imd_rainfall_threshold_mm_24h": 110.0,
    },
    {
        "node_id": "NER-ML-04",
        "name": "Shillong Peripherals — Mawphlang / NH-6 Escarpment",
        "state": "Meghalaya",
        "corridor": "NH-6 / Shillong Peripherals Escarpment",
        "latitude": 25.4486,
        "longitude": 91.7510,
        "elevation_m": 1525,
        "dem_elevation_m": 1525,
        "static_susceptibility": "High",
        "gsi_nlsm_zone": "High",
        "slope_angle_deg": 34.6,
        "drainage_density_km_km2": 3.20,
        "soil_composition": "Residual Red Clay & Regolith",
        "lithology": "Shillong Group Quartzite & Phyllite",
        "imd_rainfall_threshold_mm_24h": 130.0,
    },
]

DEFAULT_GEOTECH = {
    "dem_elevation_m": 320,
    "gsi_nlsm_zone": "Moderate",
    "slope_angle_deg": 24.0,
    "drainage_density_km_km2": 2.1,
    "soil_composition": "Alluvial Silty Loam",
    "lithology": "Tertiary Sandstone",
    "imd_rainfall_threshold_mm_24h": 125.0,
}


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


class Database:
    def __init__(self, db_path: str | Path | None = None) -> None:
        env_path = os.getenv("TERRAGUARD_DB_PATH")
        self.db_path = Path(db_path or env_path or DEFAULT_DB_PATH)
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self._init_schema()
        self._migrate_schema()
        self._seed_nodes()

    @contextmanager
    def _connect(self) -> Iterator[sqlite3.Connection]:
        conn = sqlite3.connect(str(self.db_path), timeout=10.0)
        conn.row_factory = sqlite3.Row
        try:
            yield conn
            conn.commit()
        finally:
            conn.close()

    def _init_schema(self) -> None:
        with self._connect() as conn:
            conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS nodes (
                    node_id TEXT PRIMARY KEY,
                    name TEXT NOT NULL,
                    state TEXT NOT NULL,
                    corridor TEXT NOT NULL,
                    latitude REAL NOT NULL,
                    longitude REAL NOT NULL,
                    elevation_m INTEGER NOT NULL,
                    dem_elevation_m INTEGER NOT NULL DEFAULT 1000,
                    static_susceptibility TEXT NOT NULL,
                    gsi_nlsm_zone TEXT NOT NULL DEFAULT 'High',
                    slope_angle_deg REAL NOT NULL DEFAULT 32.0,
                    drainage_density_km_km2 REAL NOT NULL DEFAULT 3.0,
                    soil_composition TEXT NOT NULL DEFAULT 'Silty Clay & Colluvium',
                    lithology TEXT NOT NULL DEFAULT 'Sandstone–Shale Interbeds',
                    imd_rainfall_threshold_mm_24h REAL NOT NULL DEFAULT 120.0,
                    last_seen TEXT
                );

                CREATE TABLE IF NOT EXISTS telemetry (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    node_id TEXT NOT NULL,
                    timestamp TEXT NOT NULL,
                    received_at TEXT NOT NULL,
                    rainfall_mm_hr REAL,
                    rainfall_24h_mm REAL,
                    soil_moisture_pct REAL,
                    tilt_deg REAL,
                    vibration_g REAL,
                    temperature_c REAL,
                    humidity_pct REAL,
                    battery_v REAL,
                    rssi_dbm INTEGER,
                    edge_alarm_active INTEGER NOT NULL DEFAULT 0,
                    buffered_offline INTEGER NOT NULL DEFAULT 0,
                    health_json TEXT NOT NULL,
                    risk_json TEXT NOT NULL,
                    FOREIGN KEY (node_id) REFERENCES nodes(node_id)
                );

                CREATE INDEX IF NOT EXISTS idx_telemetry_node_time
                ON telemetry(node_id, id DESC);

                CREATE TABLE IF NOT EXISTS alerts (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    node_id TEXT NOT NULL,
                    created_at TEXT NOT NULL,
                    alert_type TEXT NOT NULL,
                    severity TEXT NOT NULL,
                    title TEXT NOT NULL,
                    message TEXT NOT NULL,
                    reason_codes_json TEXT NOT NULL,
                    acknowledged INTEGER NOT NULL DEFAULT 0,
                    acknowledged_at TEXT,
                    telegram_dispatched INTEGER NOT NULL DEFAULT 0,
                    ndma_color TEXT NOT NULL DEFAULT 'Yellow',
                    ndma_advisory TEXT NOT NULL DEFAULT 'Yellow: Be Aware',
                    recipients_json TEXT NOT NULL DEFAULT '[]',
                    sms_preview TEXT NOT NULL DEFAULT '',
                    sms_status TEXT NOT NULL DEFAULT 'DISPATCHED (SIM-GSM)',
                    cooldown_seconds INTEGER NOT NULL DEFAULT 60,
                    FOREIGN KEY (node_id) REFERENCES nodes(node_id)
                );

                CREATE INDEX IF NOT EXISTS idx_alerts_created
                ON alerts(id DESC);
                """
            )

    def _migrate_schema(self) -> None:
        """Safely adds new columns when opening an older SQLite database file."""
        node_columns = {
            "dem_elevation_m": "INTEGER NOT NULL DEFAULT 1000",
            "gsi_nlsm_zone": "TEXT NOT NULL DEFAULT 'High'",
            "slope_angle_deg": "REAL NOT NULL DEFAULT 32.0",
            "drainage_density_km_km2": "REAL NOT NULL DEFAULT 3.0",
            "soil_composition": "TEXT NOT NULL DEFAULT 'Silty Clay & Colluvium'",
            "lithology": "TEXT NOT NULL DEFAULT 'Sandstone–Shale Interbeds'",
            "imd_rainfall_threshold_mm_24h": "REAL NOT NULL DEFAULT 120.0",
        }
        telemetry_columns = {
            "rainfall_24h_mm": "REAL",
        }
        alert_columns = {
            "ndma_color": "TEXT NOT NULL DEFAULT 'Yellow'",
            "ndma_advisory": "TEXT NOT NULL DEFAULT 'Yellow: Be Aware'",
            "recipients_json": "TEXT NOT NULL DEFAULT '[]'",
            "sms_preview": "TEXT NOT NULL DEFAULT ''",
            "sms_status": "TEXT NOT NULL DEFAULT 'DISPATCHED (SIM-GSM)'",
            "cooldown_seconds": "INTEGER NOT NULL DEFAULT 60",
        }
        with self._connect() as conn:
            for table, cols in (
                ("nodes", node_columns),
                ("telemetry", telemetry_columns),
                ("alerts", alert_columns),
            ):
                existing = {
                    row["name"]
                    for row in conn.execute(f"PRAGMA table_info({table})").fetchall()
                }
                for col_name, col_def in cols.items():
                    if col_name not in existing:
                        conn.execute(f"ALTER TABLE {table} ADD COLUMN {col_name} {col_def}")

    def _seed_nodes(self) -> None:
        with self._connect() as conn:
            for node in SEED_NODES:
                conn.execute(
                    """
                    INSERT OR IGNORE INTO nodes (
                        node_id, name, state, corridor,
                        latitude, longitude, elevation_m, dem_elevation_m,
                        static_susceptibility, gsi_nlsm_zone,
                        slope_angle_deg, drainage_density_km_km2,
                        soil_composition, lithology, imd_rainfall_threshold_mm_24h
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        node["node_id"],
                        node["name"],
                        node["state"],
                        node["corridor"],
                        node["latitude"],
                        node["longitude"],
                        node["elevation_m"],
                        node["dem_elevation_m"],
                        node["static_susceptibility"],
                        node["gsi_nlsm_zone"],
                        node["slope_angle_deg"],
                        node["drainage_density_km_km2"],
                        node["soil_composition"],
                        node["lithology"],
                        node["imd_rainfall_threshold_mm_24h"],
                    ),
                )
                # Ensure existing seeded rows have up-to-date static geospatial attributes
                conn.execute(
                    """
                    UPDATE nodes SET
                        dem_elevation_m = ?,
                        gsi_nlsm_zone = ?,
                        slope_angle_deg = ?,
                        drainage_density_km_km2 = ?,
                        soil_composition = ?,
                        lithology = ?,
                        imd_rainfall_threshold_mm_24h = ?
                    WHERE node_id = ?
                    """,
                    (
                        node["dem_elevation_m"],
                        node["gsi_nlsm_zone"],
                        node["slope_angle_deg"],
                        node["drainage_density_km_km2"],
                        node["soil_composition"],
                        node["lithology"],
                        node["imd_rainfall_threshold_mm_24h"],
                        node["node_id"],
                    ),
                )

    def ensure_node_exists(self, node_id: str) -> dict[str, Any]:
        with self._connect() as conn:
            row = conn.execute(
                "SELECT * FROM nodes WHERE node_id = ?", (node_id,)
            ).fetchone()
            if row:
                return dict(row)
            default_node = {
                "node_id": node_id,
                "name": f"NER Field Node {node_id}",
                "state": "Assam",
                "corridor": "Custom NER Slope",
                "latitude": 26.1445,
                "longitude": 91.7362,
                "elevation_m": 320,
                "static_susceptibility": "Moderate",
                **DEFAULT_GEOTECH,
            }
            conn.execute(
                """
                INSERT INTO nodes (
                    node_id, name, state, corridor,
                    latitude, longitude, elevation_m, dem_elevation_m,
                    static_susceptibility, gsi_nlsm_zone,
                    slope_angle_deg, drainage_density_km_km2,
                    soil_composition, lithology, imd_rainfall_threshold_mm_24h
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    default_node["node_id"],
                    default_node["name"],
                    default_node["state"],
                    default_node["corridor"],
                    default_node["latitude"],
                    default_node["longitude"],
                    default_node["elevation_m"],
                    default_node["dem_elevation_m"],
                    default_node["static_susceptibility"],
                    default_node["gsi_nlsm_zone"],
                    default_node["slope_angle_deg"],
                    default_node["drainage_density_km_km2"],
                    default_node["soil_composition"],
                    default_node["lithology"],
                    default_node["imd_rainfall_threshold_mm_24h"],
                ),
            )
            return default_node

    def get_all_nodes(self) -> list[dict[str, Any]]:
        with self._connect() as conn:
            rows = conn.execute("SELECT * FROM nodes ORDER BY node_id ASC").fetchall()
            return [dict(r) for r in rows]

    def get_node(self, node_id: str) -> dict[str, Any] | None:
        with self._connect() as conn:
            row = conn.execute(
                "SELECT * FROM nodes WHERE node_id = ?", (node_id,)
            ).fetchone()
            return dict(row) if row else None

    def insert_telemetry(
        self,
        payload: dict[str, Any],
        health: dict[str, Any],
        risk: dict[str, Any],
    ) -> dict[str, Any]:
        received_at = utc_now_iso()
        ts = payload.get("timestamp") or received_at
        self.ensure_node_exists(payload["node_id"])

        with self._connect() as conn:
            cur = conn.execute(
                """
                INSERT INTO telemetry (
                    node_id, timestamp, received_at,
                    rainfall_mm_hr, rainfall_24h_mm, soil_moisture_pct, tilt_deg, vibration_g,
                    temperature_c, humidity_pct, battery_v, rssi_dbm,
                    edge_alarm_active, buffered_offline, health_json, risk_json
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    payload["node_id"],
                    ts,
                    received_at,
                    payload.get("rainfall_mm_hr"),
                    payload.get("rainfall_24h_mm"),
                    payload.get("soil_moisture_pct"),
                    payload.get("tilt_deg"),
                    payload.get("vibration_g"),
                    payload.get("temperature_c"),
                    payload.get("humidity_pct"),
                    payload.get("battery_v"),
                    payload.get("rssi_dbm"),
                    1 if payload.get("edge_alarm_active") else 0,
                    1 if payload.get("buffered_offline") else 0,
                    json.dumps(health),
                    json.dumps(risk),
                ),
            )
            conn.execute(
                "UPDATE nodes SET last_seen = ? WHERE node_id = ?",
                (received_at, payload["node_id"]),
            )
            row_id = cur.lastrowid

        return {
            "id": row_id,
            **payload,
            "timestamp": ts,
            "received_at": received_at,
            "health": health,
            "risk": risk,
        }

    def get_recent_telemetry(self, node_id: str, limit: int = 60) -> list[dict[str, Any]]:
        with self._connect() as conn:
            rows = conn.execute(
                """
                SELECT * FROM telemetry
                WHERE node_id = ?
                ORDER BY id DESC
                LIMIT ?
                """,
                (node_id, limit),
            ).fetchall()

        records: list[dict[str, Any]] = []
        for r in reversed(rows):
            d = dict(r)
            d["edge_alarm_active"] = bool(d["edge_alarm_active"])
            d["buffered_offline"] = bool(d["buffered_offline"])
            d["health"] = json.loads(d.pop("health_json"))
            d["risk"] = json.loads(d.pop("risk_json"))
            records.append(d)
        return records

    def get_latest_telemetry(self, node_id: str) -> dict[str, Any] | None:
        items = self.get_recent_telemetry(node_id, limit=1)
        return items[0] if items else None

    def get_latest_alert_for_node(
        self, node_id: str, alert_type: str
    ) -> dict[str, Any] | None:
        with self._connect() as conn:
            row = conn.execute(
                """
                SELECT * FROM alerts
                WHERE node_id = ? AND alert_type = ?
                ORDER BY id DESC
                LIMIT 1
                """,
                (node_id, alert_type),
            ).fetchone()
            return self._deserialize_alert(dict(row)) if row else None

    def insert_alert(
        self,
        node_id: str,
        alert_type: str,
        severity: str,
        title: str,
        message: str,
        reason_codes: list[str],
        telegram_dispatched: bool = False,
        ndma_color: str = "Yellow",
        ndma_advisory: str = "Yellow: Be Aware",
        recipients: list[str] | None = None,
        sms_preview: str = "",
        sms_status: str = "DISPATCHED (SIM-GSM)",
        cooldown_seconds: int = 60,
    ) -> dict[str, Any]:
        created_at = utc_now_iso()
        with self._connect() as conn:
            cur = conn.execute(
                """
                INSERT INTO alerts (
                    node_id, created_at, alert_type, severity,
                    title, message, reason_codes_json,
                    acknowledged, acknowledged_at, telegram_dispatched,
                    ndma_color, ndma_advisory, recipients_json,
                    sms_preview, sms_status, cooldown_seconds
                ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, NULL, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    node_id,
                    created_at,
                    alert_type,
                    severity,
                    title,
                    message,
                    json.dumps(reason_codes),
                    1 if telegram_dispatched else 0,
                    ndma_color,
                    ndma_advisory,
                    json.dumps(recipients or []),
                    sms_preview,
                    sms_status,
                    cooldown_seconds,
                ),
            )
            row = conn.execute(
                "SELECT * FROM alerts WHERE id = ?", (cur.lastrowid,)
            ).fetchone()
            return self._deserialize_alert(dict(row))

    def get_alerts(self, limit: int = 50, node_id: str | None = None) -> list[dict[str, Any]]:
        with self._connect() as conn:
            if node_id:
                rows = conn.execute(
                    "SELECT * FROM alerts WHERE node_id = ? ORDER BY id DESC LIMIT ?",
                    (node_id, limit),
                ).fetchall()
            else:
                rows = conn.execute(
                    "SELECT * FROM alerts ORDER BY id DESC LIMIT ?", (limit,)
                ).fetchall()
        return [self._deserialize_alert(dict(r)) for r in rows]

    def acknowledge_alert(self, alert_id: int) -> dict[str, Any] | None:
        ack_time = utc_now_iso()
        with self._connect() as conn:
            conn.execute(
                "UPDATE alerts SET acknowledged = 1, acknowledged_at = ? WHERE id = ?",
                (ack_time, alert_id),
            )
            row = conn.execute(
                "SELECT * FROM alerts WHERE id = ?", (alert_id,)
            ).fetchone()
            return self._deserialize_alert(dict(row)) if row else None

    @staticmethod
    def _deserialize_alert(row: dict[str, Any]) -> dict[str, Any]:
        row["reason_codes"] = json.loads(row.pop("reason_codes_json"))
        row["recipients"] = json.loads(row.pop("recipients_json", "[]") or "[]")
        row["acknowledged"] = bool(row["acknowledged"])
        row["telegram_dispatched"] = bool(row["telegram_dispatched"])
        return row
