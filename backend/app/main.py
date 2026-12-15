from __future__ import annotations

import asyncio
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware

load_dotenv(Path(__file__).resolve().parent.parent / ".env")

from .alerts import MULTILINGUAL_SAFETY_ACTIONS, AlertDispatcher
from .database import Database
from .models import BatchTelemetryPayload, NodeSummary, TelemetryPayload
from .risk_engine import HybridRiskEngine
from .sensor_health import compute_connectivity, evaluate_sensor_health


class ConnectionManager:
    def __init__(self) -> None:
        self.active_connections: list[WebSocket] = []

    async def connect(self, websocket: WebSocket) -> None:
        await websocket.accept()
        self.active_connections.append(websocket)

    def disconnect(self, websocket: WebSocket) -> None:
        if websocket in self.active_connections:
            self.active_connections.remove(websocket)

    async def broadcast(self, message: dict[str, Any]) -> None:
        dead: list[WebSocket] = []
        for conn in self.active_connections:
            try:
                await conn.send_json(message)
            except Exception:
                dead.append(conn)
        for conn in dead:
            self.disconnect(conn)


def create_app(db_path: str | Path | None = None, seed_demo_baseline: bool = True) -> FastAPI:
    app = FastAPI(
        title="TerraGuard AI — Landslide Risk Monitoring API",
        version="1.0.0",
        description=(
            "AI-Based Early Warning and Landslide Risk Monitoring prototype for "
            "India's North Eastern Region (NER). Decision-support prototype only."
        ),
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=["*"],
        allow_credentials=False,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    db = Database(db_path=db_path)
    risk_engine = HybridRiskEngine()
    alert_dispatcher = AlertDispatcher(db=db, cooldown_seconds=60)
    ws_manager = ConnectionManager()

    def _ingest_single(payload: TelemetryPayload) -> dict[str, Any]:
        node = db.ensure_node_exists(payload.node_id)
        recent = db.get_recent_telemetry(payload.node_id, limit=12)
        health = evaluate_sensor_health(payload, recent_history=recent)
        risk = risk_engine.assess(
            payload=payload,
            health=health,
            recent_history=recent,
            static_susceptibility=node["static_susceptibility"],
        )
        saved = db.insert_telemetry(
            payload=payload.model_dump(),
            health=health.model_dump(),
            risk=risk.model_dump(),
        )
        alert = alert_dispatcher.process_telemetry_alerts(node=node, health=health, risk=risk)
        return {"telemetry": saved, "alert": alert}

    if seed_demo_baseline:
        # Seed a few calm baseline readings on first run so the dashboard renders immediately
        for node in db.get_all_nodes():
            if not db.get_latest_telemetry(node["node_id"]):
                now = datetime.now(timezone.utc)
                baselines = {
                    "NER-MZ-01": (4.2, 38.5, 0.45, 0.02, 23.4, 78.0, 4.02, -64),
                    "NER-ML-02": (11.5, 48.0, 0.65, 0.03, 19.8, 86.0, 3.96, -71),
                    "NER-SK-03": (2.8, 34.0, 0.38, 0.02, 16.5, 74.0, 4.08, -62),
                }
                rain, moist, tilt, vib, temp, hum, batt, rssi = baselines.get(
                    node["node_id"], (3.0, 35.0, 0.4, 0.02, 22.0, 75.0, 4.0, -65)
                )
                for step in range(4):
                    ts = (now - timedelta(seconds=(4 - step) * 20)).isoformat()
                    _ingest_single(
                        TelemetryPayload(
                            node_id=node["node_id"],
                            timestamp=ts,
                            rainfall_mm_hr=round(rain + step * 0.4, 1),
                            soil_moisture_pct=round(moist + step * 0.5, 1),
                            tilt_deg=round(tilt + step * 0.02, 2),
                            vibration_g=vib,
                            temperature_c=temp,
                            humidity_pct=hum,
                            battery_v=batt,
                            rssi_dbm=rssi,
                        )
                    )

    @app.get("/api/health")
    def health_check() -> dict[str, Any]:
        return {
            "status": "ok",
            "service": "TerraGuard AI Backend",
            "nodes_registered": len(db.get_all_nodes()),
            "model_engine": risk_engine.model_engine,
        }

    @app.get("/api/model/info")
    def model_info() -> dict[str, Any]:
        return risk_engine.get_model_info()

    @app.get("/api/safety-actions")
    def safety_actions() -> dict[str, Any]:
        return MULTILINGUAL_SAFETY_ACTIONS

    @app.get("/api/nodes", response_model=list[NodeSummary])
    def list_nodes() -> list[NodeSummary]:
        summaries: list[NodeSummary] = []
        for node in db.get_all_nodes():
            latest = db.get_latest_telemetry(node["node_id"])
            summaries.append(
                NodeSummary(
                    node_id=node["node_id"],
                    name=node["name"],
                    state=node["state"],
                    corridor=node["corridor"],
                    latitude=node["latitude"],
                    longitude=node["longitude"],
                    elevation_m=node["elevation_m"],
                    static_susceptibility=node["static_susceptibility"],
                    connectivity=compute_connectivity(node.get("last_seen")),
                    last_seen=node.get("last_seen"),
                    latest_telemetry=latest,
                    latest_risk=latest["risk"] if latest else None,
                    latest_health=latest["health"] if latest else None,
                )
            )
        return summaries

    @app.get("/api/nodes/{node_id}/telemetry")
    def get_node_telemetry(node_id: str, limit: int = 60) -> list[dict[str, Any]]:
        if not db.get_node(node_id):
            raise HTTPException(status_code=404, detail=f"Node {node_id} not found")
        return db.get_recent_telemetry(node_id, limit=min(max(limit, 1), 300))

    @app.post("/api/telemetry")
    async def ingest_telemetry(payload: TelemetryPayload) -> dict[str, Any]:
        result = await asyncio.to_thread(_ingest_single, payload)
        await ws_manager.broadcast({"event": "telemetry_update", **result})
        return result

    @app.post("/api/telemetry/batch")
    async def ingest_telemetry_batch(batch: BatchTelemetryPayload) -> dict[str, Any]:
        results = await asyncio.to_thread(lambda: [_ingest_single(pkt) for pkt in batch.packets])
        last = results[-1]
        await ws_manager.broadcast(
            {
                "event": "batch_synced",
                "node_id": batch.packets[-1].node_id,
                "synced_count": len(results),
                **last,
            }
        )
        return {"synced_count": len(results), "latest": last}

    @app.get("/api/alerts")
    def list_alerts(limit: int = 50, node_id: str | None = None) -> list[dict[str, Any]]:
        return db.get_alerts(limit=min(max(limit, 1), 200), node_id=node_id)

    @app.post("/api/alerts/{alert_id}/ack")
    async def acknowledge_alert(alert_id: int) -> dict[str, Any]:
        updated = db.acknowledge_alert(alert_id)
        if not updated:
            raise HTTPException(status_code=404, detail="Alert not found")
        await ws_manager.broadcast({"event": "alert_acknowledged", "alert": updated})
        return updated

    @app.post("/api/simulate/{node_id}/{scenario}")
    async def trigger_ui_scenario(node_id: str, scenario: str) -> dict[str, Any]:
        """
        Triggers a realistic multi-step scenario for live Design Engineering demonstrations
        directly from the dashboard (mirroring the standalone Python CLI simulator).
        """
        if not db.get_node(node_id):
            raise HTTPException(status_code=404, detail=f"Node {node_id} not found")

        now = datetime.now(timezone.utc)
        packets: list[TelemetryPayload] = []

        if scenario == "normal":
            packets.append(
                TelemetryPayload(
                    node_id=node_id,
                    rainfall_mm_hr=3.5,
                    soil_moisture_pct=36.0,
                    tilt_deg=0.42,
                    vibration_g=0.02,
                    temperature_c=21.5,
                    humidity_pct=76.0,
                    battery_v=4.04,
                    rssi_dbm=-63,
                )
            )
        elif scenario == "monsoon_ramp":
            steps = [
                (18.0, 58.0, 1.15, 0.08, False),
                (38.0, 71.0, 1.85, 0.16, False),
                (56.0, 81.5, 2.65, 0.29, False),
                (84.0, 91.0, 3.95, 0.54, True),
            ]
            for idx, (r, m, t, v, edge_alarm) in enumerate(steps):
                packets.append(
                    TelemetryPayload(
                        node_id=node_id,
                        timestamp=(now + timedelta(seconds=idx)).isoformat(),
                        rainfall_mm_hr=r,
                        soil_moisture_pct=m,
                        tilt_deg=t,
                        vibration_g=v,
                        temperature_c=19.2,
                        humidity_pct=95.0,
                        battery_v=3.84,
                        rssi_dbm=-76,
                        edge_alarm_active=edge_alarm,
                    )
                )
        elif scenario == "critical_tilt":
            packets.append(
                TelemetryPayload(
                    node_id=node_id,
                    rainfall_mm_hr=26.0,
                    soil_moisture_pct=79.0,
                    tilt_deg=5.4,
                    vibration_g=0.88,
                    temperature_c=20.1,
                    humidity_pct=88.0,
                    battery_v=3.89,
                    rssi_dbm=-72,
                    edge_alarm_active=True,
                )
            )
        elif scenario == "sensor_fault":
            packets.append(
                TelemetryPayload(
                    node_id=node_id,
                    rainfall_mm_hr=12.0,
                    soil_moisture_pct=145.0,  # Physically impossible (> 100%)
                    tilt_deg=0.5,
                    vibration_g=0.02,
                    temperature_c=21.0,
                    humidity_pct=79.0,
                    battery_v=3.32,
                    rssi_dbm=-82,
                )
            )
        elif scenario == "offline_recovery":
            # Simulates 3 packets buffered locally during network outage and flushed together
            for idx, (r, m, t) in enumerate([(22.0, 62.0, 1.3), (34.0, 70.0, 1.9), (46.0, 77.5, 2.45)]):
                packets.append(
                    TelemetryPayload(
                        node_id=node_id,
                        timestamp=(now - timedelta(seconds=(3 - idx) * 15)).isoformat(),
                        rainfall_mm_hr=r,
                        soil_moisture_pct=m,
                        tilt_deg=t,
                        vibration_g=0.14 + idx * 0.06,
                        temperature_c=19.8,
                        humidity_pct=92.0,
                        battery_v=3.78,
                        rssi_dbm=-85,
                        buffered_offline=True,
                    )
                )
        else:
            raise HTTPException(
                status_code=400,
                detail="Unknown scenario. Use: normal, monsoon_ramp, critical_tilt, sensor_fault, offline_recovery",
            )

        results = await asyncio.to_thread(lambda: [_ingest_single(pkt) for pkt in packets])
        await ws_manager.broadcast(
            {
                "event": "scenario_executed",
                "node_id": node_id,
                "scenario": scenario,
                "count": len(results),
                **results[-1],
            }
        )
        return {"scenario": scenario, "node_id": node_id, "ingested": len(results), "latest": results[-1]}

    @app.websocket("/ws/live")
    async def websocket_endpoint(websocket: WebSocket) -> None:
        await ws_manager.connect(websocket)
        try:
            await websocket.send_json({"event": "connected", "message": "TerraGuard AI live stream active"})
            while True:
                try:
                    # Keepalive receive loop
                    await asyncio.wait_for(websocket.receive_text(), timeout=30.0)
                except asyncio.TimeoutError:
                    # Periodic ping; keep listening until client disconnects
                    await websocket.send_json({"event": "ping"})
        except WebSocketDisconnect:
            ws_manager.disconnect(websocket)
        except Exception:
            ws_manager.disconnect(websocket)

    return app


app = create_app()
