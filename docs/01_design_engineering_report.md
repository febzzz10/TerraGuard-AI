# TerraGuard AI — Design Engineering Academic Report

**Project Title:** AI-Based Early Warning and Landslide Risk Monitoring System in the North Eastern Region (NER), India  
**System Name:** TerraGuard AI (Python Virtual-Sensor Simulator + Hybrid Explainable AI/ML Edition)

---

## 1. Project Abstract

Landslides represent one of the most frequent and devastating geological hazards in India's North Eastern Region (NER), driven by fragile young Himalayan and Tertiary rock formations, intense monsoon rainfall, high seismic activity, and rapid hill-slope modification for roads and settlements. While national agencies such as the Geological Survey of India (GSI), National Remote Sensing Centre (NRSC/ISRO), and India Meteorological Department (IMD) provide macro-scale susceptibility maps and regional weather advisories, vulnerable hill communities and highway corridors still face a critical last-mile gap: the lack of localized, real-time, explainable risk monitoring that functions reliably despite intermittent connectivity.

**TerraGuard AI** is an undergraduate Design Engineering prototype that demonstrates an end-to-end, offline-resilient, explainable landslide risk monitoring and early-warning system tailored to NER. Built as a reproducible software prototype using a **Python Virtual-Sensor Node Simulator**, a **FastAPI backend**, a **Hybrid Explainable AI/ML Risk Engine** (deterministic geotechnical safety guardrails fused with Random Forest classification and Isolation Forest anomaly detection), a **Sensor Health Validator**, and a **React + Leaflet + Recharts Monitoring Dashboard**, the system evaluates simulated site-specific hydro-mechanical triggers (rainfall intensity, soil moisture, slope inclination, and ground vibration), isolates hardware faults to minimize false alarms, and delivers tiered warnings (Low, Moderate, High, Critical) with actionable safety guidance in five regional languages (English, Hindi, Assamese, Mizo, and Khasi). TerraGuard AI serves as a decision-support and educational prototype—not a certified operational disaster-warning system—and establishes a clear architectural blueprint for future low-cost field sensor deployment.

---

## 2. Introduction and Background

India's North Eastern Region—comprising Arunachal Pradesh, Assam, Manipur, Meghalaya, Mizoram, Nagaland, Sikkim, and Tripura—sits at the convergence of the Eastern Himalayas and the Indo-Burman ranges. According to the **NRSC/ISRO Landslide Atlas of India (2023)**, which cataloged approximately **80,000 landslides between 1998 and 2022**, roughly **18.8% of all recorded landslides in India** originate in the North-Eastern Himalayas. State-level records show **Mizoram (12,385 landslides)**, **Tripura (8,070)**, and **Arunachal Pradesh (7,689)** among the most heavily affected states nationwide.

Key compounding factors in NER include:
- **Geological fragility:** Steep slopes composed of weathered Tertiary sandstone, shale, and fractured metamorphic rocks within Seismic Zone V.
- **Hydro-meteorological extremes:** Intense monsoon downpours, localized cloudbursts, and prolonged antecedent soil saturation (e.g., Shillong–Cherrapunji escarpment).
- **Anthropogenic pressures:** Unscientific vertical hill-cutting for highway widening (e.g., NH-54, NH-40, NH-10, NH-29), railway tunneling, deforestation, jhum (shifting) cultivation, and rapid urban expansion on marginal slopes.
- **Infrastructure vulnerability:** Steep valley radio shadows and frequent grid-power and cellular tower outages precisely during severe monsoon storms.

---

## 3. Problem Identification & Statement

### Limitations of Existing Systems
1. **Spatial Granularity Gap:** National susceptibility maps (GSI NLSM at 1:50,000 scale) and gridded rainfall forecasts (IMD $0.25^\circ \times 0.25^\circ$) identify regional hazard zones, not whether a specific village slope or highway cut is currently saturating or creeping.
2. **Connectivity Single Points of Failure:** Cloud-only monitoring systems fail when cellular networks drop during heavy storms.
3. **False Alarms & Alert Fatigue:** Simple threshold alarms without sensor-health checks trigger false evacuation alerts when a probe disconnects or drifts, eroding public trust.
4. **Black-Box Warnings & Language Barriers:** Generic English technical alerts fail to communicate clear, immediate actions to rural hill residents.

### Problem Statement
> Vulnerable hill communities and road-corridor commuters in India's North Eastern Region lack an affordable, localized, real-time slope-monitoring and early-warning system capable of detecting site-specific pre-failure hydro-mechanical conditions (intense rainfall, rising soil saturation, and incipient slope tilt), distinguishing sensor faults from genuine slope hazards, and delivering explainable, local-language alerts even under intermittent connectivity.

---

## 4. Objectives

1. **Empathize & Define:** Analyze NER landslide vulnerability, stakeholder needs, and existing system gaps using structured Design Thinking.
2. **Simulate Realistic Field Sensing:** Develop a Python Virtual-Sensor Simulator modeling multi-parameter slope telemetry, virtual local edge failsafe alarms, offline ring-buffer queueing, and hardware fault injection across 3 NER corridors (Aizawl, Cherrapunji, Gangtok).
3. **Build an Explainable Hybrid Risk Engine:** Combine transparent geotechnical guardrails with machine learning classification and anomaly detection to output four risk tiers (**Low, Moderate, High, Critical**) accompanied by human-readable reason codes.
4. **Minimize False Alarms:** Implement a dedicated Sensor Health Validator that flags out-of-range, missing, or flatlined sensors as maintenance faults rather than false landslide evacuations.
5. **Deliver Accessible Early Warnings:** Build a real-time web monitoring dashboard featuring interactive NER mapping, historical trend graphs, device health tracking, alert acknowledgment, and multilingual safety action cards (**English, Hindi, Assamese, Mizo, Khasi**).
6. **Validate Rigorously:** Verify system behavior using automated tests and controlled virtual scenarios without conducting unsafe physical slope experiments.

---

## 5. Literature Review & Existing-System Analysis

| Existing Initiative / System | Agency / Type | Capabilities | Key Gaps Addressed by TerraGuard AI |
| :--- | :--- | :--- | :--- |
| **National Landslide Susceptibility Mapping (NLSM)** | GSI (Ministry of Mines) | 1:50,000 macro-scale susceptibility across ~4.3 lakh sq. km; 91,000+ historical inventory via Bhukosh & Bhusanket. | Static baseline zoning; does not provide real-time site-specific telemetry. |
| **Landslide Atlas of India (2023)** | NRSC / ISRO | ~80,000 mapped landslides (1998–2022) & district socioeconomic exposure rankings. | Historical & exposure inventory; not a real-time local slope alerting system. |
| **IMD Gridded Rainfall & Regional LEWS** | IMD / GSI / NESAC | $0.25^\circ \times 0.25^\circ$ rainfall data and regional Intensity-Duration (I-D) advisories. | District/grid resolution misses hyperlocal slope saturation & road-cut creep. |
| **Industrial Borehole Inclinometer LEWS** | Commercial / Research | High-precision subsurface displacement & pore-water pressure monitoring. | Prohibitive cost (₹1.5L–₹5L+ per site), complex maintenance, limited village reach. |

---

## 6. Design Thinking Methodology (Academic Documentation Guide)

For your Design Engineering report, document each stage with artifacts from this project:

1. **Empathize:** Include stakeholder interviews/personas (hill resident in Aizawl, Aapda Mitra volunteer, DDMA control-room officer, highway engineer), empathy maps (what they hear/see/fear during monsoon nights), and field-context maps of NER terrain and connectivity outages.
2. **Define:** Present the Point-of-View (POV) statement, "How Might We..." (HMW) questions, and prioritized requirements table.
3. **Ideate:** Document the 3 alternative concepts (Concept A: Pure GIS/Weather Web App; Concept B: Simple GSM Threshold Alarm; Concept C: **TerraGuard AI Hybrid Edge-IoT + Explainable ML**) and the weighted Pugh Decision Matrix justifying Concept C.
4. **Prototype:** Document the working software architecture (`simulator/`, `backend/`, `dashboard/`), API contracts, hybrid risk engine design, and screenshots of live dashboard states (Normal, Monsoon Ramp, Critical Tilt, Sensor Fault, Offline Recovery).
5. **Test:** Present automated `pytest` verification logs, scenario latency measurements, false-positive fault-injection results, and offline-sync recovery verification.

---

## 7. Stakeholder Analysis

| Stakeholder | Role | Key Needs | How TerraGuard AI Serves Them |
| :--- | :--- | :--- | :--- |
| **Hill Residents** | Primary beneficiaries | Clear, timely, trustworthy warnings in local languages | 4-tier alerts + 5-language safety action cards |
| **Village Councils / Aapda Mitra** | First responders | Works during internet outages; actionable checklists | Virtual edge buzzer failsafe + clear evacuation checklists |
| **DDMA / SDMA Operators** | Regional coordination | Multi-slope visibility, alert logs, explainable risk | Live NER Leaflet map, historical charts, reason codes, Ack workflow |
| **PWD / BRO Engineers** | Highway corridor safety | Early detection of slope creep along NH corridors | Tilt & vibration tracking + sensor-health diagnostics |

---

## 8. Requirements Specification (SRS)

### Functional Requirements
- **FR1:** Ingest multi-sensor telemetry (`rainfall_mm_hr`, `soil_moisture_pct`, `tilt_deg`, `vibration_g`, `temperature_c`, `humidity_pct`, `battery_v`, `rssi_dbm`) via single (`POST /api/telemetry`) and batch (`POST /api/telemetry/batch`) endpoints.
- **FR2:** Validate physical sensor bounds and detect disconnected/flatlined probes prior to risk scoring.
- **FR3:** Compute hybrid risk classification (`Low`, `Moderate`, `High`, `Critical`), numeric score (`0–100`), anomaly flag, and human-readable reason codes.
- **FR4:** Dispatch alerts with cooldown suppression, immediate severity escalation, acknowledgment tracking, and optional Telegram Bot delivery.
- **FR5:** Stream real-time updates via WebSocket (`/ws/live`) to the interactive dashboard with multilingual safety action cards.

### Non-Functional Requirements
- **NFR1 (Explainability):** Every alert must include explicit contributing reason codes.
- **NFR2 (Offline Resilience):** Nodes must buffer readings locally during connectivity outages and flush them upon reconnection without data loss.
- **NFR3 (Low False-Alarm Rate):** Critical sensor hardware faults must generate `SENSOR_FAULT` maintenance alerts and suppress false `LANDSLIDE_RISK` evacuations.
- **NFR4 (Accessibility & Cost):** 100% open-source software stack; proposed physical field blueprint targets under ₹5,000 INR per student MVP node.

---

## 9. Feasibility Study, Impact, Limitations & Future Scope

- **Technical & Economic Feasibility:** Fully demonstrated on standard student laptops using open-source Python and React tools (₹0 software cost). The documented physical hardware blueprint (ESP32 + capacitive moisture + MPU6050 + rain gauge + Li-ion) is feasible within ₹2,500–₹4,500 INR for an academic benchtop prototype.
- **Social & Environmental Impact:** Enhances community preparedness, reduces highway disruption casualties, and promotes low-power, non-invasive slope monitoring.
- **Limitations (Explicitly Acknowledged):**
  1. The current working prototype uses simulated virtual-sensor streams rather than live physical field sensors.
  2. The ML classifier is trained on a transparent, physics-informed geotechnical calibration dataset—not site-specific historical slope failure logs.
  3. Landslide initiation depends on deep subsurface pore-water pressure and local lithology that surface sensors alone cannot fully observe.
- **Future Scope:**
  1. Integrate physical solar-powered LoRa (865 MHz India ISM) field nodes with IP67 enclosures and calibrated tipping-bucket rain gauges.
  2. Fuse live IMD rainfall API forecasts and GSI Bhukosh WMS susceptibility layers directly into the Leaflet map.
  3. Partner with NER engineering colleges and DDMAs for multi-monsoon field calibration and community UX testing.

---

## 10. Verified References

1. National Remote Sensing Centre (NRSC), ISRO. *Landslide Atlas of India (2023)*. Indian Space Research Organisation. https://www.nrsc.gov.in/
2. Geological Survey of India (GSI). *National Landslide Susceptibility Mapping (NLSM) & Bhukosh Spatial Data Portal*. Ministry of Mines, Government of India. https://bhukosh.gsi.gov.in/
3. India Meteorological Department (IMD). *High Spatial Resolution ($0.25^\circ \times 0.25^\circ$) Gridded Rainfall Data*. IMD Pune. https://www.imdpune.gov.in/
4. National Disaster Management Authority (NDMA). *National Landslide Risk Management Strategy*. Government of India. https://ndma.gov.in/
5. North Eastern Space Applications Centre (NESAC). *North Eastern Spatial Data Repository (NESDR)*. https://nesdr.gov.in/
