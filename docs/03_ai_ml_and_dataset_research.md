# TerraGuard AI — AI/ML Research & Dataset Analysis

## 1. Conceptual Clarity: What AI Can and Cannot Do

In landslide engineering, conflating distinct analytical tasks leads to misleading claims. TerraGuard AI explicitly separates four stages:

| Task | Definition | Role in TerraGuard AI |
| :--- | :--- | :--- |
| **Static Susceptibility Assessment** | Spatial likelihood of slope failure based on geology, slope angle, and land cover. | Grounded in **GSI NLSM** (`static_susceptibility` attribute per NER corridor). |
| **Dynamic Risk Monitoring** | Continuous tracking of hydro-mechanical triggers (rainfall, soil moisture, tilt, vibration). | Core live telemetry loop via Python Virtual-Sensor Nodes & FastAPI. |
| **Anomaly Detection** | Identifying unusual multi-sensor combinations that deviate from baseline slope behavior. | **Isolation Forest** trained on normal/low-risk baseline readings. |
| **Tiered Early Warning** | Issuing actionable, explainable alerts when combined indicators cross safety thresholds. | **Hybrid Rule + ML Fusion** outputting Low / Moderate / High / Critical tiers. |

> **Important Limitation:** TerraGuard AI does **not** claim to predict the exact timestamp or exact coordinates of a landslide rupture. Exact failure-time prediction requires site-specific subsurface geotechnical instrumentation (piezometers, borehole inclinometers, triaxial shear-strength tests) calibrated over multiple monsoon cycles.

---

## 2. Publicly Available Datasets Relevant to Northeast India

| Dataset / Source | Provider | Format & Access | Relevance & Usage | Known Limitations |
| :--- | :--- | :--- | :--- | :--- |
| **National Landslide Susceptibility Mapping (NLSM)** | Geological Survey of India (GSI) — `https://bhukosh.gsi.gov.in/` | GIS Shapefiles / WMS layers (1:50,000 scale) | Baseline static susceptibility zoning (Low/Moderate/High) & 91,000+ historical inventory across NER. | Macro-scale (1:50,000); lacks real-time subsurface moisture or tilt time series. |
| **Landslide Atlas of India (2023)** | NRSC / ISRO — `https://www.nrsc.gov.in/` | Published geospatial atlas & district exposure statistics | Quantifies NER vulnerability (~80,000 events 1998–2022; Mizoram 12,385, Tripura 8,070, Arunachal 7,689). | Aggregated inventory & exposure rankings; not raw high-frequency sensor streams. |
| **IMD High-Resolution Gridded Rainfall** | India Meteorological Department — `https://www.imdpune.gov.in/` | NetCDF / `.grd` binary ($0.25^\circ \times 0.25^\circ$, daily since 1901) | Computing regional antecedent rainfall and Intensity-Duration (I-D) baselines. | Daily $0.25^\circ$ (~25 km) grid smooths out localized hill cloudbursts. |
| **NESDR Geospatial Repository** | North Eastern Space Applications Centre (NESAC) — `https://nesdr.gov.in/` | Web GIS / regional hazard layers | NER-specific slope, drainage, and experimental early-warning hazard overlays. | Primarily institutional/regional planning data; limited public real-time APIs. |
| **SRTM / ALOS DEM & NASA GPM** | USGS / NASA Earthdata | GeoTIFF (30m DEM) / HDF5 (IMERG 30-min precipitation) | Extracting slope steepness, aspect, curvature, and near-real-time satellite rainfall. | Satellite rainfall can under-estimate intense orographic rain in steep NER valleys. |

---

## 3. Machine Learning Model Comparison

| Model / Approach | Strengths | Weaknesses | Explainability | Suitability for TerraGuard AI |
| :--- | :--- | :--- | :--- | :--- |
| **Decision Tree** | Trivial to visualize and explain as if-then rules; very fast. | Prone to overfitting and abrupt step boundaries on noisy sensor data. | Very High | Good baseline; less smooth than Random Forest. |
| **Random Forest** | Handles non-linear multi-sensor interactions (rain × moisture × tilt); robust to noise; provides feature importances & class probabilities. | Slightly larger memory footprint than a single tree (still < 2 MB for 80 trees). | High (feature importance + reason codes) | **Selected (Primary Classifier)** |
| **XGBoost** | Strong tabular performance on large datasets. | Extra dependency overhead; risk of overfitting on small calibration sets; less intuitive for undergraduate viva without SHAP. | Moderate | Better suited when large multi-year field datasets exist. |
| **Logistic Regression** | Simple, fast, probabilistic baseline. | Linear decision boundaries struggle with compound non-linear triggers (e.g., high tilt even after rain stops). | High | Useful linear benchmark only. |
| **Isolation Forest** | Unsupervised; detects novel multi-sensor anomalies without needing labeled failure data. | Cannot alone assign severity tiers or distinguish benign anomalies from hazards. | Moderate | **Selected (Secondary Anomaly Detector)** |
| **Hybrid Rules + ML** | Deterministic guardrails guarantee safety on extreme readings; ML captures compound trends & anomalies; fully auditable. | Requires careful fusion design so rules and ML remain consistent. | **Very High** | **Selected Architecture for TerraGuard AI** |

---

## 4. Transparent Calibration Methodology (No Fabricated Metrics)

Because no public, open-access, high-frequency IoT ground-sensor dataset exists for active landslide failures in Northeast India, TerraGuard AI **does not fabricate field accuracy numbers**. Instead:

1. `backend/app/risk_engine.py` generates a **deterministic, reproducible, physics-informed geotechnical calibration dataset** (`seed=42`, 700 samples across 5 features: `rainfall_mm_hr`, `soil_moisture_pct`, `tilt_deg`, `vibration_g`, `moisture_trend_pct`) encoding four risk regimes plus post-rain dry-slope failure edge cases.
2. A **Random Forest Classifier** (80 trees, max depth 7) learns smooth probabilistic risk boundaries, while an **Isolation Forest** fitted exclusively on Low/Moderate baseline samples flags multi-sensor anomalies.
3. **Conservative Safety Fusion:** Final risk is the maximum of the deterministic geotechnical guardrail level and any ML prediction with $\ge 60\%$ confidence, ensuring that extreme physical tilt ($\ge 3.8^\circ$) or vibration ($\ge 0.65\text{ g}$) can never be downgraded by an ML model.
4. **Fault Isolation:** Before risk scoring, `sensor_health.py` validates physical sensor bounds so a disconnected probe triggers `SENSOR_FAULT` rather than a false `Critical` landslide alert.
