from __future__ import annotations

import math
import time
from datetime import datetime, timezone
from typing import Any

import httpx

OPEN_METEO_URL = "https://api.open-meteo.com/v1/forecast"
CACHE_TTL_SECONDS = 300  # 5-minute TTL to avoid upstream API spam

# 5x5 regional wind-vector grid over Northeast India (lat 22.0..28.5, lon 88.0..97.0)
WIND_GRID_LATS = [22.0, 23.625, 25.25, 26.875, 28.5]
WIND_GRID_LONS = [88.0, 90.25, 92.5, 94.75, 97.0]
WIND_GRID_POINTS: list[tuple[float, float]] = [
    (lat, lon) for lat in WIND_GRID_LATS for lon in WIND_GRID_LONS
]


def compass_direction(degrees: float | None) -> str:
    if degrees is None:
        return "N"
    dirs = [
        "N", "NNE", "NE", "ENE",
        "E", "ESE", "SE", "SSE",
        "S", "SSW", "SW", "WSW",
        "W", "WNW", "NW", "NNW",
    ]
    idx = int(((float(degrees) % 360.0) / 22.5) + 0.5) % 16
    return dirs[idx]


def volumetric_to_soil_moisture_pct(
    sm_0_1: float | None,
    sm_1_3: float | None,
    sm_3_9: float | None,
    rainfall_mm_hr: float | None = None,
    rainfall_24h_mm: float | None = None,
) -> tuple[float, float | None]:
    """
    Converts Open-Meteo volumetric soil moisture (m^3/m^3) into a realistic
    0..100% NER hill-soil effective saturation curve (dry floor 0.12, saturation
    ceiling 0.55 m^3/m^3).

    In humid Northeast Indian hill soils, shallow VWC naturally sits around
    0.25..0.38 m^3/m^3 even on dry winter days with 0.0 mm rainfall. When there
    is no active or recent rainfall recharge (rain == 0 and 24h < 5 mm), the
    effective saturation is damped into a realistic dry-season field-capacity
    range (25%..48%) so dry slopes do not read as monsoon saturation.

    Returns: (soil_moisture_pct, weighted_volumetric_m3_m3)
    """
    weighted_vals: list[tuple[float, float]] = []
    if sm_0_1 is not None:
        weighted_vals.append((float(sm_0_1), 0.25))
    if sm_1_3 is not None:
        weighted_vals.append((float(sm_1_3), 0.35))
    if sm_3_9 is not None:
        weighted_vals.append((float(sm_3_9), 0.40))

    if not weighted_vals:
        return 36.0, None

    total_w = sum(w for _, w in weighted_vals)
    avg_vol = sum(v * w for v, w in weighted_vals) / max(total_w, 1e-6)
    avg_vol_rounded = round(avg_vol, 3)

    # Effective saturation over hill-soil VWC range [0.12, 0.55] m^3/m^3
    dry_floor = 0.12
    sat_ceiling = 0.55
    eff_sat = max(0.0, min(1.0, (avg_vol - dry_floor) / (sat_ceiling - dry_floor)))
    pct = (eff_sat ** 0.85) * 100.0

    # Dry-season field-capacity damping when no active or recent rainfall recharge exists
    rain_hr = float(rainfall_mm_hr or 0.0)
    rain_24h = float(rainfall_24h_mm or 0.0)
    if (
        rainfall_mm_hr is not None
        and rainfall_24h_mm is not None
        and rain_hr == 0.0
        and rain_24h < 5.0
    ):
        pct = 25.0 + (pct / 100.0) * 23.0
        pct = max(25.0, min(48.0, pct))

    return round(max(0.0, min(100.0, pct)), 1), avg_vol_rounded


def _extract_last_24h_rain_and_soil(
    hourly: dict[str, Any],
    current_time: str | None,
    current_rain_mm_hr: float = 0.0,
) -> tuple[float, float, float | None]:
    times: list[str] = hourly.get("time") or []
    precip: list[float | None] = hourly.get("precipitation") or []
    sm01: list[float | None] = hourly.get("soil_moisture_0_to_1cm") or []
    sm13: list[float | None] = hourly.get("soil_moisture_1_to_3cm") or []
    sm39: list[float | None] = hourly.get("soil_moisture_3_to_9cm") or []

    if not times or not precip:
        return 0.0, 36.0, None

    # Find index matching current hour (Open-Meteo returns YYYY-MM-DDTHH:MM)
    end_idx = len(times) - 1
    if current_time:
        hour_prefix = str(current_time)[:13]
        for idx, t in enumerate(times):
            if str(t)[:13] == hour_prefix:
                end_idx = idx
                break
        else:
            # If current_time is not found, take the middle (past_days=1 -> ~24h in)
            end_idx = min(len(times) - 1, 24)

    start_idx = max(0, end_idx - 23)
    window_precip = [
        float(v) for v in precip[start_idx : end_idx + 1] if v is not None
    ]
    rain_24h = round(sum(window_precip), 1)

    def _latest_non_null(arr: list[float | None], idx: int) -> float | None:
        if not arr:
            return None
        for i in range(min(idx, len(arr) - 1), -1, -1):
            if arr[i] is not None:
                return float(arr[i])
        return None

    soil_pct, raw_vwc = volumetric_to_soil_moisture_pct(
        _latest_non_null(sm01, end_idx),
        _latest_non_null(sm13, end_idx),
        _latest_non_null(sm39, end_idx),
        rainfall_mm_hr=current_rain_mm_hr,
        rainfall_24h_mm=rain_24h,
    )
    return rain_24h, soil_pct, raw_vwc


def _interpolate_wind_grid(corridor_items: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """IDW spatial interpolation fallback for the 5x5 NER wind-vector grid."""
    grid: list[dict[str, Any]] = []
    if not corridor_items:
        return grid

    for lat, lon in WIND_GRID_POINTS:
        u_acc = 0.0
        v_acc = 0.0
        g_acc = 0.0
        w_acc = 0.0
        for item in corridor_items:
            d2 = (lat - item["latitude"]) ** 2 + (lon - item["longitude"]) ** 2 + 0.15
            w = 1.0 / d2
            spd = float(item.get("wind_speed_kmh") or 8.0)
            gust = float(item.get("wind_gusts_kmh") or spd * 1.3)
            rad = math.radians(float(item.get("wind_direction_deg") or 210.0))
            u_acc += w * spd * math.sin(rad)
            v_acc += w * spd * math.cos(rad)
            g_acc += w * gust
            w_acc += w

        u = u_acc / w_acc
        v = v_acc / w_acc
        speed = round(math.hypot(u, v), 1)
        direction = round((math.degrees(math.atan2(u, v)) + 360.0) % 360.0, 0)
        grid.append(
            {
                "latitude": lat,
                "longitude": lon,
                "wind_speed_kmh": speed,
                "wind_direction_deg": direction,
                "wind_compass": compass_direction(direction),
                "wind_gusts_kmh": round(g_acc / w_acc, 1),
            }
        )
    return grid


class LiveWeatherService:
    """
    Zero-API-key Open-Meteo live meteorological fetcher with 5-minute TTL cache
    and graceful offline fallback.
    """

    def __init__(self, ttl_seconds: int = CACHE_TTL_SECONDS) -> None:
        self.ttl_seconds = ttl_seconds
        self._cache: dict[str, Any] | None = None
        self._cache_expires_at: float = 0.0

    def invalidate_cache(self) -> None:
        self._cache = None
        self._cache_expires_at = 0.0

    async def get_live_weather(
        self,
        nodes: list[dict[str, Any]],
        force_refresh: bool = False,
    ) -> dict[str, Any]:
        now_mono = time.monotonic()
        if not force_refresh and self._cache is not None and now_mono < self._cache_expires_at:
            return {**self._cache, "cached": True}

        target_nodes = [
            n
            for n in nodes
            if n.get("node_id") in ("NER-MZ-01", "NER-ML-02", "NER-SK-03", "NER-ML-04")
        ] or nodes[:4]

        try:
            data = await self._fetch_from_open_meteo(target_nodes)
            self._cache = data
            self._cache_expires_at = now_mono + self.ttl_seconds
            return {**data, "cached": False}
        except Exception as exc:
            fallback = self._build_offline_fallback(target_nodes, reason=str(exc))
            # Short 30s cache on fallback so recovery is quick once internet returns
            self._cache = fallback
            self._cache_expires_at = now_mono + 30.0
            return {**fallback, "cached": False}

    async def _fetch_from_open_meteo(self, nodes: list[dict[str, Any]]) -> dict[str, Any]:
        lats = ",".join(f"{n['latitude']:.4f}" for n in nodes)
        lons = ",".join(f"{n['longitude']:.4f}" for n in nodes)

        corridor_params = {
            "latitude": lats,
            "longitude": lons,
            "current": (
                "temperature_2m,relative_humidity_2m,precipitation,rain,"
                "cloud_cover,wind_speed_10m,wind_direction_10m,wind_gusts_10m"
            ),
            "hourly": (
                "precipitation,soil_moisture_0_to_1cm,"
                "soil_moisture_1_to_3cm,soil_moisture_3_to_9cm"
            ),
            "past_days": 1,
            "forecast_days": 1,
            "timezone": "Asia/Kolkata",
        }

        grid_lats = ",".join(f"{lat:.3f}" for lat, _ in WIND_GRID_POINTS)
        grid_lons = ",".join(f"{lon:.3f}" for _, lon in WIND_GRID_POINTS)
        grid_params = {
            "latitude": grid_lats,
            "longitude": grid_lons,
            "current": "wind_speed_10m,wind_direction_10m,wind_gusts_10m",
            "forecast_days": 1,
            "timezone": "Asia/Kolkata",
        }

        async with httpx.AsyncClient(timeout=8.0) as client:
            resp = await client.get(OPEN_METEO_URL, params=corridor_params)
            resp.raise_for_status()
            raw = resp.json()

            # Open-Meteo returns a dict for 1 coordinate or a list of dicts for multiple coordinates
            records = raw if isinstance(raw, list) else [raw]

            corridors: dict[str, dict[str, Any]] = {}
            corridor_list: list[dict[str, Any]] = []
            fetched_at = datetime.now(timezone.utc).isoformat()

            for idx, node in enumerate(nodes):
                rec = records[idx] if idx < len(records) else records[-1]
                cur = rec.get("current") or {}
                hourly = rec.get("hourly") or {}

                rain_hr = max(
                    0.0,
                    float(
                        cur.get("rain")
                        if cur.get("rain") is not None
                        else (cur.get("precipitation") or 0.0)
                    ),
                )
                rain_24h, soil_pct, raw_vwc = _extract_last_24h_rain_and_soil(
                    hourly, cur.get("time"), current_rain_mm_hr=rain_hr
                )
                wind_spd = float(cur.get("wind_speed_10m") or 0.0)
                wind_dir = float(cur.get("wind_direction_10m") or 0.0)
                wind_gust = float(cur.get("wind_gusts_10m") or wind_spd)

                entry = {
                    "node_id": node["node_id"],
                    "name": node["name"],
                    "state": node["state"],
                    "latitude": node["latitude"],
                    "longitude": node["longitude"],
                    "rainfall_mm_hr": round(rain_hr, 1),
                    "rainfall_24h_mm": rain_24h,
                    "soil_moisture_pct": soil_pct,
                    "volumetric_soil_moisture_m3_m3": raw_vwc,
                    "temperature_c": round(float(cur.get("temperature_2m") or 20.0), 1),
                    "humidity_pct": round(float(cur.get("relative_humidity_2m") or 75.0), 1),
                    "cloud_cover_pct": round(float(cur.get("cloud_cover") or 0.0), 1),
                    "wind_speed_kmh": round(wind_spd, 1),
                    "wind_direction_deg": round(wind_dir, 0),
                    "wind_compass": compass_direction(wind_dir),
                    "wind_gusts_kmh": round(wind_gust, 1),
                    "observed_time": cur.get("time") or fetched_at,
                }
                corridors[node["node_id"]] = entry
                corridor_list.append(entry)

            # Fetch 5x5 regional wind-vector grid (fall back to IDW interpolation on error)
            wind_grid: list[dict[str, Any]] = []
            try:
                g_resp = await client.get(OPEN_METEO_URL, params=grid_params)
                g_resp.raise_for_status()
                g_raw = g_resp.json()
                g_records = g_raw if isinstance(g_raw, list) else [g_raw]
                if len(g_records) == len(WIND_GRID_POINTS):
                    for (glat, glon), grec in zip(WIND_GRID_POINTS, g_records):
                        gcur = grec.get("current") or {}
                        gspd = round(float(gcur.get("wind_speed_10m") or 0.0), 1)
                        gdir = round(float(gcur.get("wind_direction_10m") or 0.0), 0)
                        ggust = round(float(gcur.get("wind_gusts_10m") or gspd), 1)
                        wind_grid.append(
                            {
                                "latitude": glat,
                                "longitude": glon,
                                "wind_speed_kmh": gspd,
                                "wind_direction_deg": gdir,
                                "wind_compass": compass_direction(gdir),
                                "wind_gusts_kmh": ggust,
                            }
                        )
                else:
                    wind_grid = _interpolate_wind_grid(corridor_list)
            except Exception:
                wind_grid = _interpolate_wind_grid(corridor_list)

        return {
            "status": "live",
            "is_live": True,
            "fetched_at": fetched_at,
            "ttl_seconds": self.ttl_seconds,
            "source": "Open-Meteo (CC BY 4.0) — Live NER Meteorological Feed",
            "corridors": corridors,
            "wind_grid": wind_grid,
        }

    def _build_offline_fallback(
        self,
        nodes: list[dict[str, Any]],
        reason: str = "Upstream unreachable",
    ) -> dict[str, Any]:
        fetched_at = datetime.now(timezone.utc).isoformat()
        defaults = {
            "NER-MZ-01": (3.2, 18.4, 42.0, 0.275, 22.8, 79.0, 62.0, 11.4, 215.0, 18.2),
            "NER-ML-02": (9.6, 48.2, 54.0, 0.330, 19.2, 88.0, 84.0, 16.8, 205.0, 26.5),
            "NER-SK-03": (2.4, 14.5, 38.0, 0.258, 15.6, 76.0, 58.0, 9.2, 190.0, 14.8),
            "NER-ML-04": (5.1, 29.0, 46.5, 0.295, 18.1, 83.0, 74.0, 14.2, 210.0, 22.0),
        }
        corridors: dict[str, dict[str, Any]] = {}
        corridor_list: list[dict[str, Any]] = []
        for node in nodes:
            r, r24, sm, vwc, temp, hum, cloud, wspd, wdir, wgust = defaults.get(
                node["node_id"], (2.5, 15.0, 40.0, 0.265, 20.0, 78.0, 55.0, 10.0, 200.0, 16.0)
            )
            entry = {
                "node_id": node["node_id"],
                "name": node["name"],
                "state": node["state"],
                "latitude": node["latitude"],
                "longitude": node["longitude"],
                "rainfall_mm_hr": r,
                "rainfall_24h_mm": r24,
                "soil_moisture_pct": sm,
                "volumetric_soil_moisture_m3_m3": vwc,
                "temperature_c": temp,
                "humidity_pct": hum,
                "cloud_cover_pct": cloud,
                "wind_speed_kmh": wspd,
                "wind_direction_deg": wdir,
                "wind_compass": compass_direction(wdir),
                "wind_gusts_kmh": wgust,
                "observed_time": fetched_at,
            }
            corridors[node["node_id"]] = entry
            corridor_list.append(entry)

        return {
            "status": "offline_fallback",
            "is_live": False,
            "fallback_reason": reason,
            "fetched_at": fetched_at,
            "ttl_seconds": 30,
            "source": "Offline NER Seasonal Fallback (Open-Meteo unreachable)",
            "corridors": corridors,
            "wind_grid": _interpolate_wind_grid(corridor_list),
        }
