# TerraGuard AI — Landslide Risk Monitoring & Early Warning Prototype (NER, India)

> **Academic Prototype Disclaimer:** TerraGuard AI is an undergraduate Design Engineering decision-support and early-warning prototype developed for India's North Eastern Region (NER). It is **not** a certified operational disaster-warning system and does not predict the exact time or location of landslides.

## Architecture Overview

- **`backend/`** — Python FastAPI server, SQLite persistence, Sensor Health Validator, Hybrid Explainable AI/ML Risk Engine (Geotechnical Rules + ML Classifier + Anomaly Detection), multilingual Alert Dispatcher (`EN`, `HI`, `AS`, `Mizo`, `Khasi`), and WebSocket live stream (`/ws/live`).
- **`simulator/`** — Python Virtual-Sensor Node Simulator modeling 3 NER corridors (`NER-MZ-01` Aizawl, `NER-ML-02` Cherrapunji, `NER-SK-03` Gangtok) with virtual edge failsafe alarms, offline ring-buffer queueing/sync, and fault injection.
- **`dashboard/`** — React (Vite) + Tailwind CSS + Three.js WebGL 3D geotechnical slope cutaway + Leaflet NER Map + Recharts live monitoring dashboard with 1-click demo scenario triggers, opt-in Web Audio critical alert chimes, and multilingual safety actions.
- **`docs/`** — Complete Design Engineering academic report, Mermaid system diagrams, verified NER dataset/ML analysis, and testing/budget/demo documentation.

## Quickstart (3 Terminals)

### 1. Start the Backend API
```powershell
cd "C:\project\TerraGuard AI\backend"
python -m venv .venv
.\.venv\Scripts\pip install -r requirements.txt
.\.venv\Scripts\uvicorn app.main:app --reload --port 8000
```

### 2. Start the React Monitoring Dashboard
```powershell
cd "C:\project\TerraGuard AI\dashboard"
npm install
npm run dev
```
Open `http://localhost:5173` in your browser.

### 3. Run the Python Virtual-Sensor Simulator (Optional CLI alongside Dashboard controls)
```powershell
cd "C:\project\TerraGuard AI\simulator"
..\backend\.venv\Scripts\python virtual_node.py --scenario monsoon_ramp --interval 2 --steps 15
```
Available scenarios: `normal`, `monsoon_ramp`, `critical_tilt`, `sensor_fault`, `offline_recovery`, `multi_node`.

## Running Automated Tests
```powershell
cd "C:\project\TerraGuard AI\backend"
.\.venv\Scripts\pytest -v
```
