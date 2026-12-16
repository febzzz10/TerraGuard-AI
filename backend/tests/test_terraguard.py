import json
import sqlite3
from pathlib import Path
from typing import Any
from unittest.mock import AsyncMock, patch

import httpx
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
    assert health.json()["nodes_registered"] == 4

    nodes = client.get("/api/nodes").json()
    node_ids = [n["node_id"] for n in nodes]
    assert node_ids == ["NER-ML-02", "NER-ML-04", "NER-MZ-01", "NER-SK-03"]

    shillong = next(n for n in nodes if n["node_id"] == "NER-ML-04")
    assert "Shillong Peripherals" in shillong["name"]
    assert shillong["state"] == "Meghalaya"
    assert shillong["dem_elevation_m"] == 1525
    assert shillong["slope_angle_deg"] > 30.0
    assert shillong["drainage_density_km_km2"] > 2.5
    assert shillong["gsi_nlsm_zone"] in ("High", "Very High")
    assert shillong["imd_rainfall_threshold_mm_24h"] == 130.0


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
    assert body["telemetry"]["risk"]["risk_tier"] == "Low"
    assert body["telemetry"]["risk"]["ndma_color"] == "Green"
    assert body["alert"] is None


def test_dual_component_susceptibility_and_short_term_probability(tmp_path: Path) -> None:
    client = _make_client(tmp_path)
    res = client.post(
        "/api/telemetry",
        json={
            "node_id": "NER-ML-04",
            "rainfall_mm_hr": 52.0,
            "rainfall_24h_mm": 156.0,
            "soil_moisture_pct": 81.0,
            "tilt_deg": 2.6,
            "vibration_g": 0.28,
            "temperature_c": 18.5,
            "humidity_pct": 94.0,
            "battery_v": 3.92,
        },
    )
    assert res.status_code == 200
    risk = res.json()["telemetry"]["risk"]

    lt = risk["long_term_susceptibility"]
    st = risk["short_term_probability"]

    assert 0.0 <= lt["score"] <= 100.0
    assert lt["classification"] in ("High", "Very High")
    assert "slope_angle_deg" in lt["factor_weights"]
    assert "gsi_nlsm_zone" in lt["factor_weights"]

    assert 60.0 <= st["probability_pct"] <= 100.0
    assert st["rainfall_24h_mm"] == 156.0
    assert st["imd_threshold_mm_24h"] == 130.0
    assert st["imd_threshold_ratio"] >= 1.2
    assert risk["risk_tier"] in ("High", "Critical")
    assert risk["ndma_color"] in ("Orange", "Red")


def test_monsoon_ramp_escalates_to_critical_with_reason_codes(tmp_path: Path) -> None:
    client = _make_client(tmp_path)
    res = client.post("/api/simulate/NER-ML-02/monsoon_ramp")
    assert res.status_code == 200
    latest = res.json()["latest"]
    risk = latest["telemetry"]["risk"]
    assert risk["risk_level"] == "Critical"
    assert risk["risk_tier"] == "Critical"
    assert risk["risk_score"] >= 85.0
    assert len(risk["reason_codes"]) >= 1

    alerts = client.get("/api/alerts?node_id=NER-ML-02").json()
    assert len(alerts) >= 1
    top_alert = alerts[0]
    assert top_alert["severity"] == "Critical"
    assert top_alert["alert_type"] == "LANDSLIDE_RISK"
    assert top_alert["ndma_color"] == "Red"
    assert "Evacuate" in top_alert["ndma_advisory"]
    assert "SDMA Control Room" in top_alert["recipients"]
    assert "District Administration" in top_alert["recipients"]
    assert "Local Emergency Response Teams" in top_alert["recipients"]
    assert 20 <= len(top_alert["sms_preview"]) <= 160
    assert "SIM-GSM" in top_alert["sms_status"]

    # Acknowledge alert
    ack = client.post(f"/api/alerts/{top_alert['id']}/ack")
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
    assert body["telemetry"]["risk"]["short_term_probability"]["probability_pct"] == 0.0
    assert body["telemetry"]["risk"]["long_term_susceptibility"]["score"] > 50.0
    assert body["alert"]["alert_type"] == "SENSOR_FAULT"
    assert len(body["alert"]["sms_preview"]) <= 160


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


def test_historical_gsi_backtest_replay(tmp_path: Path) -> None:
    client = _make_client(tmp_path)
    profiles = client.get("/api/validation/backtests")
    assert profiles.status_code == 200
    items = profiles.json()
    assert len(items) == 3
    event_ids = {p["event_id"] for p in items}
    assert "sikkim_gangtok_2023_monsoon" in event_ids
    assert "meghalaya_shillong_2022_cloudburst" in event_ids
    assert "mizoram_aizawl_2024_remal" in event_ids

    res = client.post(
        "/api/validation/backtest",
        json={"event_id": "meghalaya_shillong_2022_cloudburst", "ingest_to_live": False},
    )
    assert res.status_code == 200
    data = res.json()
    assert data["node_id"] == "NER-ML-04"
    assert len(data["steps"]) == 6
    assert "calibration" in data["academic_disclaimer"].lower()

    summary = data["summary"]
    assert 0.5 <= summary["precision"] <= 1.0
    assert 0.5 <= summary["recall"] <= 1.0
    assert summary["lead_time_before_failure_min"] > 0
    assert summary["peak_risk_score"] >= 85.0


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


def _mock_open_meteo_corridors_payload() -> list[dict[str, Any]]:
    # 24 hourly slots summing to 48.0 mm for corridor 0, 72.0 mm for corridor 1, etc.
    hours = [f"2026-07-15T{h:02d}:00" for h in range(24)]
    configs = [
        (2.0, 0.34, 18.0, 210.0, 24.0, 19.5, 88.0, 82.0),  # NER-ML-02
        (3.0, 0.38, 15.0, 195.0, 21.0, 18.0, 91.0, 90.0),  # NER-ML-04
        (1.5, 0.30, 12.0, 220.0, 17.0, 23.0, 84.0, 70.0),  # NER-MZ-01
        (2.5, 0.36, 10.0, 180.0, 15.0, 16.0, 86.0, 78.0),  # NER-SK-03
    ]
    out: list[dict[str, Any]] = []
    for hr_rain, sm, wspd, wdir, wgust, temp, hum, cloud in configs:
        out.append(
            {
                "current": {
                    "time": "2026-07-15T23:00",
                    "temperature_2m": temp,
                    "relative_humidity_2m": hum,
                    "precipitation": hr_rain * 4.0,
                    "rain": hr_rain * 4.0,
                    "cloud_cover": cloud,
                    "wind_speed_10m": wspd,
                    "wind_direction_10m": wdir,
                    "wind_gusts_10m": wgust,
                },
                "hourly": {
                    "time": hours,
                    "precipitation": [hr_rain] * 24,
                    "soil_moisture_0_to_1cm": [sm] * 24,
                    "soil_moisture_1_to_3cm": [sm] * 24,
                    "soil_moisture_3_to_9cm": [sm] * 24,
                },
            }
        )
    return out


def test_live_weather_fetch_caching_and_sync_with_mocked_open_meteo(tmp_path: Path) -> None:
    client = _make_client(tmp_path)
    corridors_json = _mock_open_meteo_corridors_payload()
    grid_json = [
        {
            "current": {
                "wind_speed_10m": 14.5,
                "wind_direction_10m": 205.0,
                "wind_gusts_10m": 22.0,
            }
        }
        for _ in range(25)
    ]

    call_count = 0

    async def fake_get(self: Any, url: str, params: dict[str, Any] | None = None, **kwargs: Any) -> httpx.Response:
        nonlocal call_count
        call_count += 1
        req = httpx.Request("GET", url, params=params)
        if params and "hourly" in params:
            return httpx.Response(200, json=corridors_json, request=req)
        return httpx.Response(200, json=grid_json, request=req)

    with patch("httpx.AsyncClient.get", new=fake_get):
        res1 = client.get("/api/live-weather")
        assert res1.status_code == 200
        body1 = res1.json()
        assert body1["status"] == "live"
        assert body1["is_live"] is True
        assert body1["cached"] is False
        assert len(body1["corridors"]) == 4
        assert len(body1["wind_grid"]) == 25
        # Verify 24h cumulative rainfall sum and normalized soil moisture %
        ml04 = body1["corridors"]["NER-ML-04"]
        assert ml04["rainfall_24h_mm"] == 72.0
        assert 65.0 <= ml04["soil_moisture_pct"] <= 80.0
        assert ml04["wind_compass"] in ("SSW", "S")

        # Second call within TTL should hit cache without new HTTP calls
        calls_before = call_count
        res2 = client.get("/api/live-weather")
        assert res2.status_code == 200
        assert res2.json()["cached"] is True
        assert call_count == calls_before

        # Sync live weather into HybridRiskEngine and check WebSocket LIVE_OPEN_METEO tag
        with client.websocket_connect("/ws/live") as ws:
            hello = ws.receive_json()
            assert hello["event"] == "connected"

            sync_res = client.post("/api/live-weather/sync?node_id=NER-ML-04&refresh=false")
            assert sync_res.status_code == 200
            sync_body = sync_res.json()
            assert sync_body["source"] == "LIVE_OPEN_METEO"
            assert sync_body["synced_count"] == 1
            assert sync_body["results"][0]["telemetry"]["rainfall_24h_mm"] == 72.0

            ws_msg = ws.receive_json()
            assert ws_msg["event"] == "telemetry_update"
            assert ws_msg["source"] == "LIVE_OPEN_METEO"
            assert ws_msg["telemetry"]["node_id"] == "NER-ML-04"


def test_live_weather_graceful_offline_fallback(tmp_path: Path) -> None:
    client = _make_client(tmp_path)

    with patch(
        "httpx.AsyncClient.get",
        new=AsyncMock(side_effect=httpx.ConnectError("No internet connection")),
    ):
        res = client.get("/api/live-weather")
        assert res.status_code == 200
        body = res.json()
        assert body["status"] == "offline_fallback"
        assert body["is_live"] is False
        assert len(body["corridors"]) == 4
        assert len(body["wind_grid"]) == 25
        assert "NER-ML-04" in body["corridors"]

        sync_res = client.post("/api/live-weather/sync?refresh=true")
        assert sync_res.status_code == 200
        assert sync_res.json()["status"] == "offline_fallback"
        assert sync_res.json()["synced_count"] == 4


def test_dry_weather_live_readings_stay_low_across_high_susceptibility_corridors(tmp_path: Path) -> None:
    client = _make_client(tmp_path)
    hours = [f"2026-01-15T{h:02d}:00" for h in range(24)]
    dry_corridors_json = [
        {
            "current": {
                "time": "2026-01-15T23:00",
                "temperature_2m": 16.5,
                "relative_humidity_2m": 68.0,
                "precipitation": 0.0,
                "rain": 0.0,
                "cloud_cover": 15.0,
                "wind_speed_10m": 7.5,
                "wind_direction_10m": 195.0,
                "wind_gusts_10m": 11.0,
            },
            "hourly": {
                "time": hours,
                "precipitation": [0.0] * 24,
                "soil_moisture_0_to_1cm": [0.34] * 24,
                "soil_moisture_1_to_3cm": [0.34] * 24,
                "soil_moisture_3_to_9cm": [0.34] * 24,
            },
        }
        for _ in range(4)
    ]
    grid_json = [
        {"current": {"wind_speed_10m": 7.5, "wind_direction_10m": 195.0, "wind_gusts_10m": 11.0}}
        for _ in range(25)
    ]

    async def fake_dry_get(
        self: Any, url: str, params: dict[str, Any] | None = None, **kwargs: Any
    ) -> httpx.Response:
        req = httpx.Request("GET", url, params=params)
        if params and "hourly" in params:
            return httpx.Response(200, json=dry_corridors_json, request=req)
        return httpx.Response(200, json=grid_json, request=req)

    with patch("httpx.AsyncClient.get", new=fake_dry_get):
        weather_res = client.get("/api/live-weather?refresh=true")
        assert weather_res.status_code == 200
        weather_body = weather_res.json()

        for nid in ("NER-ML-02", "NER-ML-04", "NER-SK-03"):
            entry = weather_body["corridors"][nid]
            assert entry["rainfall_mm_hr"] == 0.0
            assert entry["rainfall_24h_mm"] == 0.0
            assert entry["volumetric_soil_moisture_m3_m3"] == 0.34
            assert 25.0 <= entry["soil_moisture_pct"] <= 48.0

        sync_res = client.post("/api/live-weather/sync?refresh=false")
        assert sync_res.status_code == 200

    nodes_by_id = {n["node_id"]: n for n in client.get("/api/nodes").json()}
    for nid in ("NER-ML-02", "NER-ML-04", "NER-SK-03"):
        risk = nodes_by_id[nid]["latest_risk"]
        assert risk["long_term_susceptibility"]["classification"] in ("High", "Very High")
        assert risk["risk_level"] == "Low"
        assert risk["risk_tier"] == "Low"
        assert risk["ndma_color"] == "Green"
        assert risk["ndma_advisory"] == "Green: Watch"
        assert risk["short_term_probability"]["probability_pct"] <= 18.0
        assert risk["anomaly_detected"] is False

    assert client.get("/api/alerts").json() == []


def test_startup_auto_rescores_stale_sqlite_snapshots(tmp_path: Path) -> None:
    db_file = tmp_path / "stale_terraguard.db"
    # First boot creates schema and seeds nodes
    first_app = create_app(db_path=db_file, seed_demo_baseline=False)
    first_client = TestClient(first_app)
    res = first_client.post(
        "/api/telemetry",
        json={
            "node_id": "NER-ML-02",
            "rainfall_mm_hr": 0.0,
            "rainfall_24h_mm": 0.0,
            "soil_moisture_pct": 64.0,
            "tilt_deg": 0.45,
            "vibration_g": 0.02,
            "temperature_c": 17.0,
            "humidity_pct": 70.0,
            "battery_v": 4.02,
        },
    )
    assert res.status_code == 200
    tel_id = res.json()["telemetry"]["id"]

    # Overwrite stored risk_json with a stale pre-calibration Moderate/High snapshot
    stale_risk = res.json()["telemetry"]["risk"]
    stale_risk["risk_level"] = "Moderate"
    stale_risk["risk_tier"] = "Moderate"
    stale_risk["ndma_color"] = "Yellow"
    stale_risk["ndma_advisory"] = "Yellow: Be Aware"
    stale_risk["anomaly_detected"] = True
    stale_risk["short_term_probability"]["probability_pct"] = 42.0
    with sqlite3.connect(str(db_file)) as conn:
        conn.execute(
            "UPDATE telemetry SET risk_json = ? WHERE id = ?",
            (json.dumps(stale_risk), tel_id),
        )
        conn.commit()

    # Reboot app: startup should auto-rescore and persist calibrated Low risk
    rebooted_app = create_app(db_path=db_file, seed_demo_baseline=False)
    rebooted_client = TestClient(rebooted_app)
    nodes = {n["node_id"]: n for n in rebooted_client.get("/api/nodes").json()}
    ml02_risk = nodes["NER-ML-02"]["latest_risk"]
    assert ml02_risk["long_term_susceptibility"]["classification"] == "Very High"
    assert ml02_risk["risk_level"] == "Low"
    assert ml02_risk["ndma_color"] == "Green"
    assert ml02_risk["short_term_probability"]["probability_pct"] <= 18.0
    assert ml02_risk["anomaly_detected"] is False

    # Confirm refreshed risk_json was persisted back to SQLite
    with sqlite3.connect(str(db_file)) as conn:
        raw_risk = conn.execute("SELECT risk_json FROM telemetry WHERE id = ?", (tel_id,)).fetchone()[0]
    persisted = json.loads(raw_risk)
    assert persisted["risk_level"] == "Low"
    assert persisted["ndma_color"] == "Green"
