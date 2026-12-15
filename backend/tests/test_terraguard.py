from pathlib import Path
from fastapi.testclient import TestClient

from app.main import create_app


def _make_client(tmp_path: Path) -> TestClient:
    db_file = tmp_path / "test_terraguard.db"
    app = create_app(db_path=db_file, seed_demo_baseline=False)
    return TestClient(app)


def test_health_and_seeded_ner_nodes(tmp_path: Path) -> None:
    client = _make_client(tmp_path)
    health = client.get("/api/health")
    assert health.status_code == 200
    assert health.json()["nodes_registered"] == 3

    nodes = client.get("/api/nodes").json()
    node_ids = [n["node_id"] for n in nodes]
    assert node_ids == ["NER-ML-02", "NER-MZ-01", "NER-SK-03"]


def test_normal_telemetry_stays_low_and_creates_no_alert(tmp_path: Path) -> None:
    client = _make_client(tmp_path)
    res = client.post(
        "/api/telemetry",
        json={
            "node_id": "NER-MZ-01",
            "rainfall_mm_hr": 2.0,
            "soil_moisture_pct": 32.0,
            "tilt_deg": 0.3,
            "vibration_g": 0.01,
            "temperature_c": 22.0,
            "humidity_pct": 72.0,
            "battery_v": 4.05,
        },
    )
    assert res.status_code == 200
    body = res.json()
    assert body["telemetry"]["health"]["status"] == "OK"
    assert body["telemetry"]["risk"]["risk_level"] == "Low"
    assert body["alert"] is None


def test_monsoon_ramp_escalates_to_critical_with_reason_codes(tmp_path: Path) -> None:
    client = _make_client(tmp_path)
    res = client.post("/api/simulate/NER-ML-02/monsoon_ramp")
    assert res.status_code == 200
    latest = res.json()["latest"]
    risk = latest["telemetry"]["risk"]
    assert risk["risk_level"] == "Critical"
    assert risk["risk_score"] >= 85.0
    assert len(risk["reason_codes"]) >= 1

    alerts = client.get("/api/alerts?node_id=NER-ML-02").json()
    assert len(alerts) >= 1
    assert alerts[0]["severity"] == "Critical"
    assert alerts[0]["alert_type"] == "LANDSLIDE_RISK"

    # Acknowledge alert
    ack = client.post(f"/api/alerts/{alerts[0]['id']}/ack")
    assert ack.status_code == 200
    assert ack.json()["acknowledged"] is True


def test_sensor_fault_suppresses_false_landslide_alarm(tmp_path: Path) -> None:
    client = _make_client(tmp_path)
    res = client.post(
        "/api/telemetry",
        json={
            "node_id": "NER-SK-03",
            "rainfall_mm_hr": 5.0,
            "soil_moisture_pct": 180.0,  # Faulty open-circuit reading
            "tilt_deg": 0.4,
            "vibration_g": 0.02,
            "temperature_c": 18.0,
            "humidity_pct": 80.0,
            "battery_v": 3.9,
        },
    )
    assert res.status_code == 200
    body = res.json()
    assert body["telemetry"]["health"]["status"] == "FAULT"
    assert "soil_moisture_pct" in body["telemetry"]["health"]["faulty_sensors"]
    assert body["telemetry"]["risk"]["suppressed_due_to_fault"] is True
    assert body["telemetry"]["risk"]["risk_level"] == "Low"
    assert body["alert"]["alert_type"] == "SENSOR_FAULT"


def test_offline_batch_sync_flushes_buffered_packets(tmp_path: Path) -> None:
    client = _make_client(tmp_path)
    res = client.post(
        "/api/telemetry/batch",
        json={
            "packets": [
                {
                    "node_id": "NER-MZ-01",
                    "rainfall_mm_hr": 20.0,
                    "soil_moisture_pct": 60.0,
                    "tilt_deg": 1.3,
                    "vibration_g": 0.08,
                    "buffered_offline": True,
                },
                {
                    "node_id": "NER-MZ-01",
                    "rainfall_mm_hr": 45.0,
                    "soil_moisture_pct": 78.0,
                    "tilt_deg": 2.5,
                    "vibration_g": 0.22,
                    "buffered_offline": True,
                },
            ]
        },
    )
    assert res.status_code == 200
    assert res.json()["synced_count"] == 2
    assert res.json()["latest"]["telemetry"]["risk"]["risk_level"] in ("High", "Critical")

    history = client.get("/api/nodes/NER-MZ-01/telemetry").json()
    assert len(history) == 2
    assert all(item["buffered_offline"] is True for item in history)


def test_websocket_receives_connected_and_telemetry_broadcast(tmp_path: Path) -> None:
    client = _make_client(tmp_path)
    with client.websocket_connect("/ws/live") as ws:
        hello = ws.receive_json()
        assert hello["event"] == "connected"

        res = client.post(
            "/api/telemetry",
            json={
                "node_id": "NER-MZ-01",
                "rainfall_mm_hr": 5.0,
                "soil_moisture_pct": 35.0,
                "tilt_deg": 0.4,
                "vibration_g": 0.02,
            },
        )
        assert res.status_code == 200

        update = ws.receive_json()
        assert update["event"] == "telemetry_update"
        assert update["telemetry"]["node_id"] == "NER-MZ-01"
