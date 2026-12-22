# TerraGuard AI — Landslide Risk Monitoring & Early Warning Prototype (NER, India)

**TerraGuard AI** is a local-first, zero-API-key, offline-resilient landslide risk monitoring and early-warning prototype tailored to India's North Eastern Region (NER). It combines live meteorological feeds (Open-Meteo), virtual edge-sensor simulation, hardware fault isolation, a dual-component explainable AI/ML risk engine (classical tabular ML + deterministic geotechnical rules), NDMA (2024) color-coded multi-channel alerting in five regional languages, and an interactive React monitoring dashboard featuring a 60 FPS Three.js WebGL 3D geotechnical slope cutaway.

**Tech Stack:** `Python` · `FastAPI` · `SQLite` · `scikit-learn` · `React 18` · `Vite 6` · `Tailwind CSS v4` · `Three.js (WebGL)` · `Leaflet` · `Recharts`

> **Academic Prototype Disclaimer:** TerraGuard AI is an undergraduate Design Engineering decision-support prototype developed for India's North Eastern Region (NER). It is **not** a certified operational disaster-warning system and does **not** predict the exact time or location of landslides. Its ML classifier is trained on a deterministic, physics-informed geotechnical calibration dataset (not real multi-year field failure records). Real-world operational deployment requires site-specific subsurface instrumentation and multi-monsoon calibration with agencies such as GSI, IMD, NESAC, and SDMA/DDMA.

---

## Key Features

- **Dual-Component Explainable AI/ML Risk Engine** ([`backend/app/risk_engine.py`](backend/app/risk_engine.py))
  - Separates static **Long-Term Susceptibility (0–100)** from dynamic **Short-Term Trigger Probability (0–100%)**.
  - Fuses deterministic geotechnical safety guardrails with classical tabular ML via `scikit-learn` (`RandomForestClassifier` + `IsolationForest`, with an automatic pure-Python fallback if `scikit-learn` is unavailable). **No LLM or SLM is used**—all scores, reason codes, and advisories are fast, deterministic, offline-capable, and auditable.
  - Includes an **Active-Trigger Geotechnical Gate** so steep, high-susceptibility NER slopes stay at `Low` (`NDMA Green: Watch`) during calm, dry weather instead of producing false-positive alerts.

- **Live Open-Meteo Meteorological Integration** ([`backend/app/live_weather.py`](backend/app/live_weather.py))
  - Zero-API-key live hourly/24h precipitation, temperature, humidity, cloud cover, and a 5×5 regional NER wind-vector grid (with Inverse Distance Weighting interpolation fallback).
  - Normalizes shallow volumetric soil moisture (`0–9 cm`, `m³/m³`) using a calibrated hill-soil effective saturation curve (`0.12–0.55 m³/m³`) with dry-season field-capacity damping (`25%–48%`) when there is no active or recent rainfall recharge (`rainfall_mm_hr == 0` and `rainfall_24h_mm < 5.0`), while exposing raw `volumetric_soil_moisture_m3_m3`.
  - Uses a 5-minute TTL cache and falls back gracefully to seasonal NER offline baselines when upstream APIs are unreachable.

- **Sensor Health Validation & False-Positive Suppression** ([`backend/app/sensor_health.py`](backend/app/sensor_health.py))
  - Validates physical measurement bounds, flags missing/NaN readings, detects low battery (`< 3.4 V`), checks soil-moisture flatlines during active rain, and computes node connectivity (`ONLINE` / `STALE` / `OFFLINE`).
  - Critical sensor faults (`rainfall_mm_hr`, `soil_moisture_pct`, `tilt_deg`) pause automated landslide escalation and emit a `SENSOR_FAULT` maintenance alert instead of triggering false evacuation warnings.

- **NDMA (2024) Multi-Channel Alerting & Multilingual Safety Actions** ([`backend/app/alerts.py`](backend/app/alerts.py))
  - Emits NDMA color-coded advisories (`Green: Watch`, `Yellow: Be Aware`, `Orange: Be Prepared`, `Red: Take Action - Evacuate`) with structured authority routing (`SDMA Control Room`, `District Administration`, `Local Emergency Response Teams`).
  - Generates strictly bounded 160-character simulated low-connectivity GSM SMS previews (`DISPATCHED (SIM-GSM)` / `MAINT-DISPATCH (SIM-GSM)`).
  - Enforces a 60-second per-node cooldown while allowing immediate escalation to higher severity tiers.
  - Supports optional **Telegram Bot push notifications** for `High` and `Critical` landslide risk alerts, plus opt-in **Web Audio API chimes** and **OS-level Browser Push notifications** in the dashboard.
  - Provides verified safety guidance templates in **5 languages**: English (`en`), Hindi (`hi`), Assamese (`as`), Mizo (`mizo`), and Khasi (`khasi`).

- **Interactive Monitoring Dashboard** ([`dashboard/`](dashboard/))
  - **Live 4-Stage Operational Pipeline Bar** (`01 MONITOR` → `02 ANALYZE` → `03 ESTIMATE` → `04 NOTIFY`).
  - **60 FPS Three.js WebGL 3D Geotechnical Slope Cutaway** ([`SlopeCrossSection.jsx`](dashboard/src/components/SlopeCrossSection.jsx)) featuring procedural PBR geological strata, terrain, asphalt highway, gabion/concrete retaining wall, village dwellings, Euler debris-flow physics, dynamic water table, borehole shear deflection, wind-driven rain/plumes, and 3 camera presets (`Isometric`, `Cutaway`, `Mast`).
  - **Leaflet Geospatial Susceptibility & Live Weather Map** ([`NerMap.jsx`](dashboard/src/components/NerMap.jsx)) with Esri Dark/Satellite/Topo basemaps, multi-ring GeoJSON susceptibility polygons, dendritic drainage lines, 5×5 wind-vector arrows, RainViewer live rain radar, and NASA GIBS overlays (GPM IMERG precipitation & VIIRS SNPP true-color clouds).
  - **Recharts Telemetry Chart** ([`TelemetryCharts.jsx`](dashboard/src/components/TelemetryCharts.jsx)) plotting rainfall, soil moisture, risk score, and slope inclination on dual axes.
  - **Historical GSI / IMD Backtest Replay** ([`BacktestPanel.jsx`](dashboard/src/components/BacktestPanel.jsx)) with interactive 6-step timeline playback and Precision, Recall, F1, and lead-time validation metrics.
  - **Expandable SDMA / NDMA Alert & SMS Gateway Log** with segmented filter pills (`All`, `Current corridor`, `High / Critical`, `Unacked`), 5-row default view with `Show all` toggle, and click-to-expand SMS/routing drawers.
  - **Datasets & Methodology Provenance Modal** ([`ProvenanceModal.jsx`](dashboard/src/components/ProvenanceModal.jsx)) documenting every scientific source and calibration boundary.

- **Offline-Resilient Virtual-Sensor Simulator** ([`simulator/virtual_node.py`](simulator/virtual_node.py))
  - Standalone Python stdlib CLI simulating field nodes with on-node deterministic edge failsafe alarm rules and a `deque` offline ring buffer that flushes automatically via `POST /api/telemetry/batch` on reconnection.

---

## System Architecture

```mermaid
flowchart TD
    subgraph Sources["Telemetry & Data Sources"]
        SIM["Virtual-Sensor Simulator (simulator/virtual_node.py)"]
        OM["Open-Meteo Live Weather API (zero API key)"]
        BT["Historical GSI/IMD Replay Profiles (backtest.py)"]
    end

    subgraph Backend["FastAPI Backend (backend/app/)"]
        API["REST API & WebSocket (/ws/live) (main.py)"]
        WEATHER["LiveWeatherService (live_weather.py)"]
        HEALTH["Sensor Health Validator (sensor_health.py)"]
        RISK["HybridRiskEngine: Rules + RF + IsolationForest (risk_engine.py)"]
        ALERT["AlertDispatcher: NDMA + SMS + Telegram (alerts.py)"]
        DB[("SQLite DB (terraguard.db)")]

        OM --> WEATHER
        WEATHER --> API
        SIM --> API
        BT --> API
        API --> HEALTH
        HEALTH --> RISK
        HEALTH --> DB
        RISK --> DB
        RISK --> ALERT
        ALERT --> DB
    end

    subgraph Outputs["Monitoring & Notification Channels"]
        UI["React Dashboard: App.jsx, PipelineBar, SlopeCrossSection, NerMap, TelemetryCharts, BacktestPanel, ProvenanceModal"]
        TG["Optional Telegram Bot API (High / Critical alerts)"]
    end

    API -- "REST + WebSocket (/ws/live)" --> UI
    ALERT -- "Optional HTTPS Push" --> TG
```

### Repository Layout

```text
TerraGuard AI/
├── backend/
│   ├── app/
│   │   ├── main.py              # FastAPI app factory, REST & WebSocket endpoints, startup auto-rescoring
│   │   ├── models.py            # Pydantic v2 schemas (telemetry, health, dual risk, nodes, alerts, backtest)
│   │   ├── database.py          # SQLite persistence, schema migrations, 4 seeded NER corridors
│   │   ├── sensor_health.py     # Physical bounds, NaN/flatline/battery checks, connectivity state
│   │   ├── risk_engine.py       # Dual-component HybridRiskEngine + active-trigger gate + RF/IsoForest
│   │   ├── alerts.py            # NDMA (2024) routing, 160-char SMS preview, Telegram push, 5 languages
│   │   ├── live_weather.py      # Open-Meteo client, calibrated VWC normalization, 5x5 wind grid, fallback
│   │   └── backtest.py          # 3 historical NER monsoon/cloudburst replay profiles & metrics
│   ├── tests/
│   │   └── test_terraguard.py   # 12 automated pytest integration & regression tests
│   ├── .env.example             # Optional Telegram & SQLite path environment variables
│   ├── pytest.ini               # Pytest configuration
│   └── requirements.txt         # Python dependencies
├── dashboard/
│   ├── src/
│   │   ├── App.jsx              # Main workspace shell, mode toggle, scenario controls, alert log
│   │   ├── index.css            # Tailwind v4 theme, matte-graphite styles, responsive pipeline grid
│   │   ├── main.jsx             # React entry point
│   │   ├── components/
│   │   │   ├── PipelineBar.jsx      # Live 01–04 operational pipeline indicator
│   │   │   ├── SlopeCrossSection.jsx # Three.js WebGL 3D slope cutaway & Euler debris physics
│   │   │   ├── NerMap.jsx           # Leaflet map with GeoJSON zones, wind, RainViewer, NASA GIBS
│   │   │   ├── TelemetryCharts.jsx  # Dual-axis Recharts time-series graph
│   │   │   ├── BacktestPanel.jsx    # Interactive 6-step historical replay & validation metrics
│   │   │   └── ProvenanceModal.jsx  # Scientific data sources & methodology modal
│   │   └── utils/
│   │       ├── audioAlert.js        # Opt-in Web Audio API critical chime & ack tick
│   │       └── geotechTextures.js   # Procedural PBR canvas textures for Three.js cutaway
│   ├── index.html
│   ├── package.json
│   └── vite.config.js           # Vite dev proxy (/api and /ws -> 127.0.0.1:8000)
├── simulator/
│   └── virtual_node.py          # Standalone CLI virtual sensor node & offline ring buffer
├── docs/
│   ├── 01_design_engineering_report.md
│   ├── 02_system_design_and_diagrams.md
│   ├── 03_ai_ml_and_dataset_research.md
│   └── 04_testing_budget_and_demo_guide.md
└── README.md
```

---

## Monitored NER Pilot Corridors

Seeded automatically into SQLite by [`backend/app/database.py`](backend/app/database.py):

| Node ID | Corridor Site Name | State | Highway Corridor | DEM Elev. | Slope | Drainage Density | GSI NLSM Zone | IMD 24h Threshold | Lithology |
| :--- | :--- | :--- | :--- | :---: | :---: | :---: | :---: | :---: | :--- |
| `NER-MZ-01` | Aizawl — Thuampui Slope | Mizoram | NH-54 / Aizawl East Corridor | 1,132 m | 37.5° | 3.45 km/km² | Very High | 115 mm/24h | Bhuban Sandstone–Shale Interbeds |
| `NER-ML-02` | Cherrapunji — Sohra Escarpment | Meghalaya | NH-40 / Shillong–Sohra Corridor | 1,484 m | 41.2° | 4.10 km/km² | Very High | 180 mm/24h | Cherra Sandstone & Sylhet Limestone |
| `NER-SK-03` | Gangtok — Tadong Hill Slope | Sikkim | NH-10 / Gangtok–Singtam Corridor | 1,540 m | 39.8° | 3.82 km/km² | Very High | 110 mm/24h | Daling Phyllite & Darjeeling Gneiss |
| `NER-ML-04` | Shillong Peripherals — Mawphlang / NH-6 Escarpment | Meghalaya | NH-6 / Shillong Peripherals Escarpment | 1,525 m | 34.6° | 3.20 km/km² | High | 130 mm/24h | Shillong Group Quartzite & Phyllite |

---

## Dual-Component Risk Scoring Methodology

Implemented in [`backend/app/risk_engine.py`](backend/app/risk_engine.py):

### Combined Risk Score (0–100)
```text
Combined Score = (0.25 × Long-Term Susceptibility) + (0.75 × Short-Term Trigger Probability) [+ 4.0 if active anomaly]
```
The combined score is clamped monotonically to stay aligned with the fused risk tier (`Low: 0–29`, `Moderate: 32–59`, `High: 62–83`, `Critical: 85–100`). Conservative safety fusion takes the higher of the deterministic rule tier and any ML prediction with confidence `>= 0.60`.

| Component | Factor | Weight |
| :--- | :--- | :---: |
| **Long-Term Susceptibility** | DEM Slope Angle (`slope_angle_deg`) | 35% |
| *(Static terrain baseline)* | GSI NLSM Zone (`gsi_nlsm_zone`) | 25% |
| | Drainage Density (`drainage_density_km_km2`) | 20% |
| | Soil Composition (`soil_composition`) | 20% |
| **Short-Term Trigger Probability** | Slope Tilt & Ground Vibration | 26% |
| *(Dynamic hydro-mechanical triggers)* | Soil Moisture Saturation | 24% |
| | Hourly Rainfall Intensity (`mm/hr`) | 22% |
| | 24h Cumulative Rainfall vs. IMD Threshold | 18% |
| | `IsolationForest` Anomaly Score | 10% |

### Active-Trigger Geotechnical Gate
To prevent false-positive alerts on steep slopes during dry weather, when **all** of the following hold:
- `rainfall_mm_hr < 2.0 mm/hr`
- `rainfall_24h_mm < 15.0 mm`
- `tilt_deg < 1.2°`
- `vibration_g < 0.12 g`
- `edge_alarm_active == False`

the engine keeps the node's static `long_term_susceptibility` (`High` / `Very High`) intact while capping the active alert tier at **`Low`** (`NDMA Green: Watch`), capping `short_term_probability` at **`<= 18%`**, and suppressing unsupervised `IsolationForest` escalations.

### Deterministic Tier Guardrails

| Risk Tier | NDMA (2024) Advisory | Trigger Guardrails |
| :--- | :--- | :--- |
| **Low** | `Green: Watch` | Active-trigger gate satisfied (no active rain, movement, or edge alarm). |
| **Moderate** | `Yellow: Be Aware` | `Rain >= 8 mm/hr` OR `24h Rain >= 35 mm` OR `IMD ratio >= 30%` OR `Tilt >= 1.5°` OR `Vib >= 0.20 g` OR (`Moisture >= 68%` & `24h Rain >= 15 mm`) OR rapid moisture rise with active/recent rain. |
| **High** | `Orange: Be Prepared` | `Rain >= 40 mm/hr` OR (`Moisture >= 75%` & active/recent rain) OR `Tilt >= 2.2°` OR (`Rain >= 25 mm/hr` & `Moisture >= 68%`) OR (`24h Rain >= IMD threshold` & `Moisture >= 68%`). |
| **Critical** | `Red: Take Action - Evacuate` | `Tilt >= 3.8°` OR `Vibration >= 0.65 g` OR (`Rain >= 70 mm/hr` & `Moisture >= 82%`) OR (`24h Rain >= 125% IMD threshold` & `Moisture >= 80%`) OR `edge_alarm_active == True`. |

---

## Quickstart Guide

### Prerequisites
- **Python 3.10+**
- **Node.js 18+** (with `npm`)
- **No API keys required** to run locally.

### 1. Start the Backend API (FastAPI + SQLite)

**Windows (PowerShell):**
```powershell
cd "C:\project\TerraGuard AI\backend"
python -m venv .venv
.\.venv\Scripts\pip install -r requirements.txt
.\.venv\Scripts\uvicorn app.main:app --reload --port 8000
```

**macOS / Linux:**
```bash
cd "TerraGuard AI/backend"
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

On startup, the backend automatically seeds calm baseline readings on an empty database and re-scores every node's latest stored SQLite snapshot against the current calibrated `HybridRiskEngine`. Interactive API docs are available at `http://localhost:8000/docs`.

### 2. Start the React Monitoring Dashboard

```powershell
cd "C:\project\TerraGuard AI\dashboard"
npm install
npm run dev
```

Open **`http://localhost:5173`**. Vite automatically proxies `/api` and `/ws` requests to `http://127.0.0.1:8000` (configured in [`dashboard/vite.config.js`](dashboard/vite.config.js)).

### 3. Run the Python Virtual-Sensor Simulator (Optional CLI)

```powershell
cd "C:\project\TerraGuard AI\simulator"
..\backend\.venv\Scripts\python virtual_node.py --node NER-MZ-01 --scenario monsoon_ramp --interval 1.5 --steps 12
```

**CLI Flags:**
- `--api` — FastAPI backend URL (default: `http://127.0.0.1:8000`)
- `--node` — Target node ID (`NER-MZ-01`, `NER-ML-02`, `NER-SK-03`, `NER-ML-04`; default: `NER-MZ-01`)
- `--scenario` — Scenario name (default: `monsoon_ramp`)
- `--steps` — Number of telemetry steps to send (default: `10`)
- `--interval` — Delay between steps in seconds (default: `1.5`)

**Available Scenarios:**

| Scenario | Behavior |
| :--- | :--- |
| `normal` | Calm rainfall, low soil moisture, stable tilt/vibration baseline. |
| `monsoon_ramp` | Progressive escalation from light rain to cloudburst, saturation, and critical tilt with edge alarm. |
| `critical_tilt` | Sudden slope displacement (`4.4°–6.8°`) and severe ground vibration spike (`0.72–1.25 g`). |
| `sensor_fault` | Injects physically impossible open-circuit soil moisture (`> 100%`) and low battery to test false-alarm suppression. |
| `offline_recovery` | Buffers packets in a local `deque` ring buffer during simulated outage, then flushes via `/api/telemetry/batch`. |
| `multi_node` | Runs all 4 NER corridors concurrently with mixed scenarios (`normal`, `monsoon_ramp`, `critical_tilt`, `offline_recovery`). |

---

## Configuration & Optional Telegram Alerts

TerraGuard AI runs locally with zero configuration. Optional variables live in `backend/.env` (copy from [`backend/.env.example`](backend/.env.example)):

| Variable | Location | Description |
| :--- | :--- | :--- |
| `TELEGRAM_BOT_TOKEN` | `backend/.env` | Optional Bot API token from `@BotFather` for push notifications. |
| `TELEGRAM_CHAT_ID` | `backend/.env` | Optional personal or group chat ID receiving alerts. |
| `TERRAGUARD_DB_PATH` | `backend/.env` | Optional custom SQLite DB path (defaults to `backend/terraguard.db`). |
| `VITE_API_URL` | `dashboard/` env | Optional backend origin override if not using the Vite dev proxy. |

### Setting Up Telegram Push Alerts
1. Open Telegram, message **`@BotFather`**, send `/newbot`, and copy the **HTTP API token**.
2. Open your new bot and click **Start** (or send a message). For a group chat, add the bot and send a message in the group.
3. Visit `https://api.telegram.org/bot<YOUR_TOKEN>/getUpdates` and copy `"chat":{"id": ...}` (group IDs start with `-`).
4. Add `TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHAT_ID` to `backend/.env` and restart Uvicorn.

Telegram alerts fire for **`High`** and **`Critical`** landslide risk alerts (respecting the 60-second per-node cooldown, with immediate escalation bypass) using an 8-second HTTP timeout. Delivered alerts display a `TG ✓` / `Telegram OK` badge in the dashboard.

---

## API & WebSocket Reference

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/health` | Service status, registered node count, and active risk engine label. |
| `GET` | `/api/model/info` | Model engine details, feature importances, dual-component weights, guardrails, and disclaimer. |
| `GET` | `/api/safety-actions` | Multilingual NDMA/SDMA safety action templates (`en`, `hi`, `as`, `mizo`, `khasi`). |
| `GET` | `/api/nodes` | All 4 NER corridors with static geotech metadata, connectivity, latest telemetry, health, and risk. |
| `GET` | `/api/nodes/{node_id}/telemetry?limit=60` | Recent telemetry history for a node (`limit` clamped to `1–300`). |
| `POST` | `/api/telemetry` | Ingest a single telemetry packet, run health & risk checks, trigger alerts, and broadcast via WS. |
| `POST` | `/api/telemetry/batch` | Flush an array of offline-buffered packets (`{"packets": [...]}`) and broadcast `batch_synced`. |
| `GET` | `/api/alerts?limit=50&node_id=...` | Retrieve recent alerts (`limit` clamped to `1–200`), optionally filtered by `node_id`. |
| `POST` | `/api/alerts/{alert_id}/ack` | Acknowledge an alert and broadcast `alert_acknowledged` over WebSocket. |
| `GET` | `/api/live-weather?refresh=false` | Cached or fresh Open-Meteo telemetry & 5×5 NER wind grid (with offline fallback). |
| `POST` | `/api/live-weather/sync?node_id=...&refresh=true` | Ingest Open-Meteo weather into `HybridRiskEngine` for one or all corridors and broadcast updates. |
| `GET` | `/api/validation/backtests` | List the 3 historical GSI/IMD calibration backtest profiles. |
| `POST` | `/api/validation/backtest` | Run a historical replay (`event_id`, optional `ingest_to_live`) and return step-by-step metrics. |
| `POST` | `/api/simulate/{node_id}/{scenario}` | Trigger a demo scenario (`normal`, `monsoon_ramp`, `critical_tilt`, `sensor_fault`, `offline_recovery`). |
| `WS` | `/ws/live` | Live WebSocket event stream (`connected`, `ping`, `telemetry_update`, `batch_synced`, `scenario_executed`, `backtest_replayed`, `alert_acknowledged`). |

---

## Dashboard Controls & Keyboard Shortcuts

- **Live Weather vs. Simulator Mode Toggle** — Switch unambiguously between real-time Open-Meteo weather (auto-calls `POST /api/live-weather/sync` and enables map wind/radar overlays) and virtual-sensor simulator mode (dims the atmosphere strip to `LIVE WEATHER REFERENCE (PAUSED — SIMULATOR ACTIVE)`).
- **1-Click Scenario Triggers** — Run `Normal baseline`, `Monsoon ramp`, `Critical tilt`, `Sensor fault`, or `Offline recovery` directly on the selected corridor from the sidebar.
- **Historical GSI Backtest Replays** — Play back 6-step calibration profiles for:
  - `sikkim_gangtok_2023_monsoon` (`NER-SK-03`)
  - `meghalaya_shillong_2022_cloudburst` (`NER-ML-04`)
  - `mizoram_aizawl_2024_remal` (`NER-MZ-01`)
- **Alert Log Filters & Progressive Disclosure** — Filter by `All`, `Current corridor`, `High / Critical`, or `Unacked`; view the latest 5 rows by default or toggle `Show all`; click any row to inspect the 160-char GSM SMS payload, NDMA advisory, dual-component scores, and authority routing tags.
- **Language & Notifications** — Switch safety guidance between `English`, `हिन्दी`, `অসমীয়া`, `Mizo`, and `Khasi`; toggle opt-in **Chime** (Web Audio) and **Push** (OS Browser Notifications) in the header.
- **Keyboard Shortcuts:**
  - `1` / `2` / `3` / `4` — Switch active NER corridor
  - `M` — Toggle opt-in critical alert chime

---

## Testing & Verification

### Backend Test Suite (12 Automated Tests)
```powershell
cd "C:\project\TerraGuard AI\backend"
.\.venv\Scripts\pytest -v
```
Tests in [`backend/tests/test_terraguard.py`](backend/tests/test_terraguard.py) cover:
- Health endpoint and 4 seeded NER corridors with geotech attributes
- Calm baseline staying `Low` with zero alerts
- Dual-component susceptibility and short-term probability scoring
- `monsoon_ramp` escalation to `Critical`, NDMA/SMS/authority routing, and alert acknowledgment
- `sensor_fault` isolation and false-alarm suppression
- Offline batch sync via `/api/telemetry/batch`
- Historical GSI/IMD backtest replay metrics
- WebSocket live broadcast (`connected` and `telemetry_update`)
- Mocked Open-Meteo fetching, caching, syncing, and graceful offline fallback
- Dry-weather active-trigger gate across `NER-ML-02`, `NER-ML-04`, and `NER-SK-03`
- Startup auto-rescoring of stale SQLite risk snapshots

### Frontend Production Build
```powershell
cd "C:\project\TerraGuard AI\dashboard"
npm run build
```

---

## Scientific Data Sources & Project Documentation

| Source | Role in TerraGuard AI |
| :--- | :--- |
| **GSI (NLSM)** | Static long-term susceptibility baseline (High / Very High NER corridors, lithology context). |
| **IMD (Rainfall Thresholds)** | 24-hour cumulative rainfall budgets (`110–180 mm/24h`) and hourly monsoon trigger calibration. |
| **ISRO NRSC (Bhuvan)** | Cartosat DEM elevation, terrain slope angles (`34.6°–41.2°`), and drainage density (`3.20–4.10 km/km²`). |
| **NDMA Guidelines (2024)** | Color-coded advisory tiers (`Green` / `Yellow` / `Orange` / `Red`) and authority routing structure. |
| **Open-Meteo (CC BY 4.0)** | Live zero-API-key rainfall, volumetric soil moisture (`0–9 cm`), atmosphere, and 5×5 NER wind grid. |
| **NASA GIBS / GPM IMERG & VIIRS** | Keyless WMTS satellite precipitation and true-color cloud reflectance overlays on Leaflet. |
| **RainViewer** | Keyless near-real-time precipitation radar overlay on Leaflet. |

### Academic & Engineering Docs
- [Design Engineering Academic Report](docs/01_design_engineering_report.md)
- [System Design & Technical Diagrams](docs/02_system_design_and_diagrams.md)
- [AI/ML Research & Dataset Analysis](docs/03_ai_ml_and_dataset_research.md)
- [Testing, Budget, Feasibility & Demo Guide](docs/04_testing_budget_and_demo_guide.md)

---

## Known Limitations & Future Work

- **Calibration Dataset:** The `RandomForestClassifier` and `IsolationForest` models are currently trained on a deterministic, physics-informed geotechnical calibration dataset rather than real multi-year field failure logs. Training on historical NER landslide inventories (e.g., NASA Global Landslide Catalog / GSI Bhukosh) matched with Open-Meteo ERA5-Land / IMD rainfall archives is the primary software-only upgrade path.
- **Surface vs. Subsurface Sensing:** Open-Meteo soil moisture reflects shallow layers (`0–9 cm`), not deep pore-water pressure or slip-plane deformation. Certified operational accuracy on live slopes requires subsurface instrumentation (piezometers, borehole inclinometers) calibrated over multiple monsoon cycles.
- **Physical Hardware Blueprint:** A proposed low-cost student lab sensor node (`ESP32` + capacitive soil moisture v2.0 + `MPU6050` IMU + tipping-bucket rain gauge) that streams directly into `POST /api/telemetry` is documented in [`docs/04_testing_budget_and_demo_guide.md`](docs/04_testing_budget_and_demo_guide.md).
- **Bundle Size & Docs Sync:** The Vite production build bundles Three.js, Leaflet, and Recharts eagerly (~1.4 MB minified); code-splitting is a candidate optimization. Some older sections of [`docs/`](docs/) still reference the earlier 3-corridor v1 prototype.
