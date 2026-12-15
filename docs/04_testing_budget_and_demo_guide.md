# TerraGuard AI — Testing, Budget, Feasibility & Live Demo Guide

> **Safety Rule:** Never intentionally destabilize a real slope or conduct unsafe physical landslide experiments. All prototype verification is performed safely in software/simulation (and, for future hardware builds, on a controlled benchtop soil box).

---

## 1. Testing & Evaluation Strategy

### A. Verifiable in Software / Laboratory Environment (In-Scope)

| Test Case | Method / Scenario | Measurable Pass Criterion |
| :--- | :--- | :--- |
| **T1: API & Node Registry** | `pytest` (`test_health_and_seeded_ner_nodes`) | HTTP 200; all 3 NER nodes (`NER-MZ-01`, `NER-ML-02`, `NER-SK-03`) seeded with valid coordinates. |
| **T2: Baseline Normal Behavior** | `normal` scenario (rain < 10 mm/hr, moist < 50%, tilt < 0.8°) | Health=`OK`, Risk=`Low`, 0 alerts generated (0% false positives). |
| **T3: Progressive Monsoon Escalation** | `monsoon_ramp` scenario (rain 18→84 mm/hr, moist 58→91%, tilt 1.15→3.95°) | Monotonic risk progression Low → Moderate → High → Critical; reason codes explain triggers; alert logged. |
| **T4: Sudden Slope Failure Detection** | `critical_tilt` scenario (tilt = 5.4°, vib = 0.88 g) | Edge failsafe flag = `True`, Risk = `Critical` (score ≥ 85), immediate alert dispatch. |
| **T5: Sensor Fault Isolation (False-Positive Prevention)** | `sensor_fault` scenario (`soil_moisture_pct = 145%`) | Health=`FAULT`, `suppressed_due_to_fault=True`, Risk stays `Low`, `SENSOR_FAULT` alert created (no false evacuation). |
| **T6: Offline Buffering & Recovery Sync** | `offline_recovery` scenario via CLI simulator or `/api/telemetry/batch` | Packets queued locally during outage; zero packet loss on reconnection; `buffered_offline=True` preserved in DB. |
| **T7: Alert Cooldown & Acknowledgment** | Repeated alerts within 60s + `POST /api/alerts/{id}/ack` | Duplicate same-tier alerts suppressed; higher severity escalates immediately; Ack persists in SQLite. |
| **T8: End-to-End Alert Latency** | Measure time from `POST /api/telemetry` to WebSocket dashboard update | < 1.0 second on local network. |

### B. Requires Real-World Field Validation (Explicitly Out-of-Scope)
- Multi-monsoon correlation between surface capacitive soil moisture and deep pore-water pressure in NER shale/sandstone slopes.
- Long-term IP67 enclosure durability, solar-battery autonomy under 10+ consecutive overcast monsoon days, and LoRa 865 MHz propagation through dense bamboo/mountain valleys.

---

## 2. Cost, Feasibility & Risk Analysis (INR)

### A. Current Working Prototype (Python Virtual-Sensor Simulator Edition)
- **Software & Runtime Cost:** **₹0 INR** (100% open-source: Python, FastAPI, SQLite, scikit-learn, React, Vite, Tailwind CSS, Leaflet, Recharts, Telegram Bot API).

### B. Proposed Future Physical Hardware Blueprint (Student Lab Prototype — Reference Only)

| Component | Purpose | Alternatives | Est. Cost (INR) | Key Limitation |
| :--- | :--- | :--- | :---: | :--- |
| ESP32 DevKit V1 | MCU + Wi-Fi + Deep Sleep | Raspberry Pi Pico W, STM32 | ₹450 – ₹550 | 12-bit ADC non-linearity requires calibration |
| Capacitive Soil Moisture v2.0 | Corrosion-resistant soil moisture | Resistive probe (corrodes fast), TDR sensor (costly) | ₹150 – ₹220 | Measures shallow surface moisture only (~5–10 cm) |
| MPU6050 6-Axis IMU | Slope inclination ($\Delta\theta$) & vibration | BNO055 (higher accuracy, ₹1,800+) | ₹150 – ₹200 | Thermal drift over long durations; needs zeroing |
| Tipping-Bucket Rain Gauge (or Resistive Rain Module) | Rainfall intensity (`mm/hr`) | Resistive rain board (₹120, wetness proxy only) | ₹120 – ₹1,200 | Resistive corrodes; tipping bucket needs debris screen |
| BME280 / DHT22 | Temp, humidity (+ pressure) | SHT31 (industrial I2C) | ₹250 – ₹350 | Needs breathable splash shield |
| Active Buzzer + Status LEDs | Local offline audible/visual warning | 12V Siren + Relay | ₹100 – ₹150 | Limited acoustic range in heavy rain |
| 18650 Li-ion + TP4056 + 5V Solar | Power backup & autonomy | LiFePO4 battery pack | ₹650 – ₹900 | Reduced charging during prolonged monsoon clouds |
| **Est. Single Physical Lab Node** | | | **₹2,500 – ₹4,500** | *Benchtop demonstration grade only* |

### C. Prototype vs. Real-World Regional Deployment Cost
- **Student Prototype (Software Simulator):** ₹0 INR (or ₹2,500–₹4,500 INR if adding a benchtop hardware node).
- **Operational Field Station in NER:** **₹1.5 Lakh – ₹5+ Lakh per site** (industrial borehole inclinometers, vibrating-wire piezometers, IP68 enclosures, lightning arrestors, structural anchoring, LoRa/satellite backhaul, and annual field maintenance).

---

## 3. Technical Risks, Security & Maintenance

| Risk Area | Mitigation in TerraGuard AI |
| :--- | :--- |
| **False Evacuation Alarms** | Dedicated `sensor_health.py` validator suppresses landslide scoring on hardware faults; cooldown prevents alert spam. |
| **Connectivity Loss During Storms** | Virtual edge failsafe alarm fires locally without cloud; offline ring buffer syncs missed telemetry on recovery. |
| **Data & API Security** | Future production deployment must add per-node API keys/TLS (HTTPS/MQTTS), rate limiting, and role-based access control (RBAC) for DDMA operators. |
| **Privacy** | System collects strictly environmental/geotechnical telemetry—zero personally identifiable resident data (PII) is stored. |

---

## 4. Suggested Academic Presentation Structure (10–12 Slides)

1. **Title & Team:** TerraGuard AI — NER India Landslide Early Warning Prototype.
2. **Problem Context (NER):** NRSC 2023 statistics (Mizoram, Tripura, Arunachal), monsoon + road-cut triggers, connectivity outages.
3. **Problem Statement & Objectives:** Bridging the macro-to-micro last-mile gap.
4. **Design Thinking Journey:** Empathize (stakeholders), Define (POV), Ideate (3 concepts + Pugh matrix).
5. **System Architecture:** End-to-end Mermaid architecture (Virtual Nodes → FastAPI → Hybrid AI → Dashboard).
6. **AI/ML & Explainability:** Susceptibility vs. Risk vs. Anomaly; Hybrid Rules + Random Forest + Isolation Forest + Reason Codes.
7. **False-Alarm & Offline Resilience:** Sensor Health Validator + Offline Ring-Buffer Sync.
8. **Live Dashboard Walkthrough:** NER Leaflet Map, Charts, Multilingual Safety Actions (EN/HI/AS/Mizo/Khasi).
9. **Testing & Validation Results:** Automated `pytest` suite & 5 scenario outcomes.
10. **Budget, Feasibility & Scalability:** ₹0 software prototype vs. ₹2.5k–₹4.5k lab hardware blueprint vs. operational deployment.
11. **Limitations & Future Scope:** Honest geotechnical boundaries + LoRa/IMD/GSI roadmap.
12. **Live Demo & Q&A.**

---

## 5. Step-by-Step Live Demonstration Script (5 Minutes)

1. **Baseline View (30s):** Open `http://localhost:5173`. Show the 3 NER corridors on the Leaflet map (Aizawl, Cherrapunji, Gangtok) in `Low` risk state with live WebSocket connected.
2. **Monsoon Escalation (60s):** Select **Aizawl (`NER-MZ-01`)** and click **Monsoon Ramp** (or run `python simulator/virtual_node.py --scenario monsoon_ramp --interval 1.5 --steps 8`). Show Rainfall, Soil Moisture, and Slope Tilt climbing on the Recharts graphs, Risk escalating to **Critical**, Explainable Reason Codes updating, and the Alert appearing in the dispatch log.
3. **Multilingual Community Guidance (30s):** Switch the header language selector from **English → Mizo → Assamese → Hindi → Khasi** to demonstrate accessible local-language safety instructions.
4. **False-Positive Fault Isolation (60s):** Select **Gangtok (`NER-SK-03`)** and click **Sensor Fault**. Point out that `soil_moisture_pct = 145%` is caught as a **SENSOR FAULT** (indigo badge) rather than triggering a false Critical evacuation alarm.
5. **Offline Resilience & Recovery (60s):** Run `python simulator/virtual_node.py --scenario offline_recovery --node NER-ML-02 --steps 6` in the terminal (or click **Offline Recovery**). Show packets buffering locally during simulated outage and syncing cleanly via `/api/telemetry/batch`, then click **Ack** on an alert in the table.
