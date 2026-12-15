# TerraGuard AI — System Design & Technical Diagrams

This document provides all technical architecture, data-flow, AI workflow, alert workflow, database, and UML diagrams for the **TerraGuard AI** Design Engineering report.

---

## 1. Overall System Architecture Diagram

```mermaid
flowchart TD
    subgraph VirtualNodes["Virtual-Sensor Node Layer (simulator/virtual_node.py)"]
        N1["NER-MZ-01: Aizawl, Mizoram"]
        N2["NER-ML-02: Cherrapunji, Meghalaya"]
        N3["NER-SK-03: Gangtok, Sikkim"]
        EDGE["Virtual Edge Controller: Local Failsafe Rules + Offline Ring Buffer"]
        N1 & N2 & N3 --> EDGE
    end

    subgraph Backend["FastAPI Backend (backend/app/)"]
        API["REST API (/api/telemetry, /api/telemetry/batch) & WebSocket (/ws/live)"]
        VAL["Sensor Health & Heartbeat Validator (sensor_health.py)"]
        DB[("SQLite DB: terraguard.db")]
        AI["Hybrid Explainable Risk Engine (risk_engine.py)"]
        ALERT["Alert Dispatcher & Multilingual Templates (alerts.py)"]
        API --> VAL
        VAL --> AI
        VAL --> DB
        AI --> DB
        AI --> ALERT
        ALERT --> DB
    end

    subgraph Frontend["React Monitoring Dashboard (dashboard/src/)"]
        SLOPE["3D Geotechnical Slope Cutaway (Three.js WebGL)"]
        MAP["Interactive NER Map (Leaflet)"]
        CARDS["Live Telemetry, Explainable Risk & Opt-In Audio Chime"]
        CHARTS["Historical Multi-Sensor Graphs (Recharts)"]
        CTRL["Scenario Simulator Controls & Alert Log"]
    end

    EDGE -->|"JSON Telemetry / Batch Sync"| API
    API -->|"WebSocket Live Broadcast"| Frontend
    ALERT -.->|"Optional High/Critical Push"| TG["Telegram Bot API"]
```

---

## 2. Node Hardware/Virtual Block Diagram (Proposed Physical Deployment Blueprint)

```mermaid
flowchart LR
    RAIN["Rain Gauge (Tipping Bucket / Resistive)"] --> MCU["Microcontroller / Virtual Node Engine"]
    MOIST["Capacitive Soil Moisture Sensor"] --> MCU
    IMU["MPU6050 (3-Axis Tilt & Vibration)"] --> MCU
    ENV["BME280 / DHT22 (Temp & Humidity)"] --> MCU
    PWR["Li-ion Battery + Solar Charger + Voltage Divider"] --> MCU
    MCU --> BUZZ["Local Buzzer & Risk LEDs (Offline Failsafe)"]
    MCU --> BUF["Local Ring Buffer (Offline Storage)"]
    MCU --> COMMS["Wi-Fi / LoRa 865 MHz Telemetry Link"]
```

---

## 3. Data Flow Diagram (DFD Level 1)

```mermaid
flowchart LR
    EXT1["Virtual Sensor Nodes"] -->|"1. Raw Telemetry JSON"| P1["1.0 Telemetry Ingestion & Validation"]
    P1 -->|"Valid/Fault Status"| D1[("D1: Telemetry Store")]
    P1 -->|"Validated Feature Vector"| P2["2.0 Hybrid AI/ML Risk Assessment"]
    D1 -->|"Recent History Window"| P2
    P2 -->|"Risk Tier, Score & Reason Codes"| D1
    P2 -->|"Risk / Fault Event"| P3["3.0 Alert Filtering & Dispatch"]
    D2[("D2: Alert Store")] <-->|"Cooldown Check & Log"| P3
    P3 -->|"WebSocket / Telegram"| EXT2["DDMA / Community Dashboard"]
    EXT2 -->|"Acknowledge / Scenario Trigger"| P3
```

---

## 4. AI/ML Processing Workflow

```mermaid
flowchart TD
    IN["Validated Telemetry + 5-Step Moisture Trend"] --> HCHK{"Critical Sensor Healthy?"}
    HCHK -->|"No (FAULT)"| SUP["Suspend Risk Scoring -> Emit SENSOR_FAULT"]
    HCHK -->|"Yes"| SPLIT["Parallel Evaluation"]
    SPLIT --> RULES["Deterministic Geotechnical Guardrails (Low/Mod/High/Crit)"]
    SPLIT --> RF["Random Forest Classifier (Calibration Dataset)"]
    SPLIT --> ISO["Isolation Forest Anomaly Detector (Normal Baseline)"]
    RULES & RF & ISO --> FUSE["Conservative Safety Fusion (Max of Rule & High-Conf ML)"]
    FUSE --> EXP["Generate Human-Readable Reason Codes + 0-100 Risk Score"]
    EXP --> OUT["Output RiskAssessment JSON"]
```

---

## 5. Alert Generation & Cooldown Workflow

```mermaid
flowchart TD
    EV["Incoming RiskAssessment + HealthReport"] --> FCHK{"Sensor Fault?"}
    FCHK -->|"Yes"| FCOOL{"Within Cooldown?"}
    FCOOL -->|"No"| FDISP["Create SENSOR_FAULT Alert (Moderate)"]
    FCOOL -->|"Yes"| SKIP["Suppress Duplicate Alert"]
    FCHK -->|"No"| RCHK{"Risk >= Moderate?"}
    RCHK -->|"No (Low)"| NONE["No Alert Required"]
    RCHK -->|"Yes"| ESCA{"Higher Severity than Last Alert OR Cooldown Expired?"}
    ESCA -->|"No"| SKIP
    ESCA -->|"Yes"| RDISP["Create LANDSLIDE_RISK Alert + Broadcast Dashboard"]
    RDISP --> TGCHK{"Severity >= High & Telegram Configured?"}
    TGCHK -->|"Yes"| TG["Dispatch Telegram Push Notification"]
    TGCHK -->|"No"| DONE["Complete"]
```

---

## 6. Database Entity-Relationship (ER) Diagram

```mermaid
erDiagram
    NODES ||--o{ TELEMETRY : generates
    NODES ||--o{ ALERTS : triggers

    NODES {
        TEXT node_id PK
        TEXT name
        TEXT state
        TEXT corridor
        REAL latitude
        REAL longitude
        INTEGER elevation_m
        TEXT static_susceptibility
        TEXT last_seen
    }

    TELEMETRY {
        INTEGER id PK
        TEXT node_id FK
        TEXT timestamp
        TEXT received_at
        REAL rainfall_mm_hr
        REAL soil_moisture_pct
        REAL tilt_deg
        REAL vibration_g
        REAL temperature_c
        REAL humidity_pct
        REAL battery_v
        INTEGER rssi_dbm
        INTEGER edge_alarm_active
        INTEGER buffered_offline
        TEXT health_json
        TEXT risk_json
    }

    ALERTS {
        INTEGER id PK
        TEXT node_id FK
        TEXT created_at
        TEXT alert_type
        TEXT severity
        TEXT title
        TEXT message
        TEXT reason_codes_json
        INTEGER acknowledged
        TEXT acknowledged_at
        INTEGER telegram_dispatched
    }
```

---

## 7. UML Sequence Diagram (End-to-End Telemetry to Warning)

```mermaid
sequenceDiagram
    participant Node as Virtual Sensor Node
    participant API as FastAPI Backend
    participant Health as SensorHealthValidator
    participant AI as HybridRiskEngine
    participant Alert as AlertDispatcher
    participant UI as React Dashboard

    Node->>API: POST /api/telemetry (JSON)
    API->>Health: evaluate_sensor_health(payload, history)
    Health-->>API: SensorHealthReport (OK / FAULT)
    API->>AI: assess(payload, health, history)
    AI-->>API: RiskAssessment (tier, score, reason_codes)
    API->>Alert: process_telemetry_alerts(node, health, risk)
    Alert-->>API: AlertRecord (or None if cooldown/Low)
    API-->>Node: 200 OK (saved telemetry + risk)
    API->>UI: WebSocket broadcast (telemetry_update)
    UI->>UI: Update Map, Charts, Reason Codes & Safety Actions
```

---

## 8. Dashboard Wireframe Layout

```text
+-----------------------------------------------------------------------------------+
| [Logo] TerraGuard AI (NER India)  [Audio Chime] [EN/HI/AS/Mizo/Khasi] [Live WS]   |
+---------------------+-------------------------------------------------------------+
| LEFT RAIL           | 4 PRIMARY STAT CARDS: [Rain] [Moisture] [Tilt] [Vibration]  |
| - Corridors (1/2/3) +-----------------------------------+-------------------------+
|   Aizawl / Sohra /  | 3D GEOTECHNICAL SLOPE CUTAWAY     | EXPLAINABLE AI RISK     |
|   Gangtok           | (Three.js WebGL + Camera Presets) | Score/100 + Reasons     |
| - Virtual-Sensor    +-----------------------------------+-------------------------+
|   Simulator         | NER INTERACTIVE MAP (Leaflet)     | RECOMMENDED SAFETY      |
|   [Normal][Monsoon] | Dark / Satellite / Terrain layers | ACTIONS (5 Languages)   |
|   [Tilt][Fault]     +-----------------------------------+-------------------------+
|   [Offline]         | HYDRO-MECHANICAL TELEMETRY CHART  | NODE & SENSOR HEALTH    |
| - Model Info Card   | (Recharts Dual-Axis Trends)       | Temp/Hum, Batt/RSSI     |
|                     +-----------------------------------+-------------------------+
|                     | ALERT DISPATCH LOG (with Acknowledge button)                |
+---------------------+-------------------------------------------------------------+
```
